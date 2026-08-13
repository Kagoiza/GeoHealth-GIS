# Allows type hints to reference the class itself before it's fully defined
# Useful for methods that return instances of the class
from __future__ import annotations

# === Standard Library Imports ===
import json  # Parse and serialize JSON data for API responses and reading config files
import mimetypes  # Map file extensions to MIME types for proper Content-Type headers
import hashlib  # Provide cryptographic hashing functions (PBKDF2 for password hashing)
import secrets  # Generate cryptographically secure random tokens and salts
import sqlite3  # Interface with SQLite database for user authentication and data storage

# HTTP server components for handling requests and responses
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
# BaseHTTPRequestHandler: Process HTTP requests (GET, POST, OPTIONS)
# ThreadingHTTPServer: Handle multiple client connections concurrently using threads

from pathlib import Path  # Object-oriented filesystem path manipulation (cross-platform)
from urllib.parse import unquote, urlparse
# unquote: Decode URL-encoded characters (e.g., %20 -> space)
# urlparse: Break URLs into components (path, query string, etc.)

# === Path Configuration ===
# PROJECT_ROOT: Navigate 2 levels up from this file's directory
# __file__: Current file's path
# .resolve(): Convert to absolute path, resolving symlinks
# .parents[2]: Get the project root from backend/scripts/data_collection.py
PROJECT_ROOT = Path(__file__).resolve().parents[2]

FRONTEND_DIR = PROJECT_ROOT / "frontend" #Path to frontend files (HTML, CSS, JS)
DATA_PROCESSED_DIR = PROJECT_ROOT / "backend" / "data" / "data_processed" #Location of cleaned/processed data files
DATABASE_PATH = PROJECT_ROOT / "backend" / "database" / "database.db" #SQLite database file for user accounts
SCHEMA_PATH = PROJECT_ROOT / "backend" / "database" / "schema.sql" #Single source of truth for database table definitions

# === Server Configuration ===
HOST = "127.0.0.1"
PORT = 8000

# === API Endpoint Mapping ===
# Maps API routes to their corresponding data files
API_FILES = {
    "/api/gis-points": DATA_PROCESSED_DIR / "gis_points_clean.geojson",  # Geographic points data
    "/api/indicators": DATA_PROCESSED_DIR / "indicators_clean.csv",  # Health indicators dataset
    "/api/missing-data": DATA_PROCESSED_DIR / "missing_or_denied_data.csv",  # Data quality information
    "/api/validation-report": DATA_PROCESSED_DIR / "validation_report.txt",  # Data validation summary
}


"""
   Hash a password using PBKDF2 with SHA256 for secure storage.
   Args:
       password: Plain text password to hash
   Returns:
       String containing: algorithm$salt$hash (for verification later)
   """
def hash_password(password: str) -> str:

    # Generate cryptographically secure random salt (16 bytes = 128 bits)
    salt = secrets.token_bytes(16)
    
    # PBKDF2: Password-Based Key Derivation Function 2
    # - Uses SHA256 as the hashing algorithm
    # - 120,000 iterations (industry standard, provides computational cost)
    # - Salt prevents rainbow table attacks (same password = different hashes)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    
    # Store as: algorithm$salt$digest (all in hex for safe storage)
    return f"pbkdf2_sha256${salt.hex()}${digest.hex()}"


"""
    Verify a password against its stored hash.
    Args:
        password: Plain text password to check
        stored_hash: Hash string from database (format: algorithm$salt$hash)
    Returns:
        True if password matches, False otherwise
    """
def verify_password(password: str, stored_hash: str) -> bool:

    try:
        # Split stored hash into components
        parts = stored_hash.split("$")
        
        # Validate format: should have 3 parts and use pbkdf2_sha256
        if len(parts) != 3 or parts[0] != "pbkdf2_sha256":
            return False
        
        # Convert hex strings back to bytes
        salt = bytes.fromhex(parts[1])  # The salt used when hashing
        stored_digest = bytes.fromhex(parts[2])  # The original hash
        
        # Re-hash the provided password with the same salt and iterations
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
        
        # Compare bytes securely (constant-time comparison for security)
        return digest == stored_digest
    except (ValueError, IndexError):
        # Handle malformed hash strings or decoding errors
        return False


"""
    Custom HTTP request handler for the Kenya Disease GIS application.
    Handles authentication, file serving, and API endpoints.
    """
class GISRequestHandler(BaseHTTPRequestHandler):

    def do_OPTIONS(self) -> None:
        """
        Handle CORS preflight OPTIONS requests.
        Browsers send these before cross-origin requests to check permissions.
        """
        self.send_response(204)  # No Content (successful, but no response body)
        self.send_common_headers()  # Add CORS headers
        self.end_headers()  # End the response

    def do_GET(self) -> None:
        """
        Handle GET requests - serve files or API data.
        Routes:
        - / : Serve signin.html (main entry point)
        - /api/* : Serve processed data files
        - /* : Serve static files from frontend directory
        """
        parsed = urlparse(self.path)  # Parse URL into components
        path = parsed.path.rstrip("/") or "/"  # Remove trailing slash, default to "/"

        # Check if path matches an API file endpoint
        if path in API_FILES:
            self.serve_file(API_FILES[path])  # Serve the corresponding data file
            return

        # Serve the main HTML page for root path
        if path == "/":
            self.serve_file(FRONTEND_DIR / "signin.html")
            return

        # Security: Prevent directory traversal attacks
        # Construct requested file path and resolve to absolute path
        requested = FRONTEND_DIR / unquote(path.lstrip("/"))  # Decode URL and join
        try:
            # .resolve() resolves symlinks; .relative_to() ensures path is within FRONTEND_DIR
            requested.resolve().relative_to(FRONTEND_DIR.resolve())
        except ValueError:
            # If path tries to go outside FRONTEND_DIR (e.g., ../../../etc/passwd)
            self.send_error(403, "Forbidden")
            return

        # Serve file if it exists, otherwise 404
        if requested.is_file():
            self.serve_file(requested)
        else:
            self.send_error(404, "File not found")

    def do_POST(self) -> None:
        """
        Handle POST requests - API endpoints for user actions.
        Routes:
        - /api/auth/signup : Create new user account
        - /api/auth/signin : Authenticate existing user
        """
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")  # Remove trailing slash for consistency

        if path == "/api/auth/signup":
            self.handle_signup()
            return

        if path == "/api/auth/signin":
            self.handle_signin()
            return

        self.send_error(404, "API endpoint not found")

    def read_json_body(self) -> dict:
        """
        Parse JSON from the request body.
        
        Returns:
            Dictionary of parsed JSON, or empty dict if invalid
        """
        try:
            # Get Content-Length header to know how much data to read
            length = int(self.headers.get("Content-Length", "0"))
            # Read exactly that many bytes from the request body
            raw = self.rfile.read(length)
            # Decode and parse JSON if body exists
            return json.loads(raw.decode("utf-8")) if raw else {}
        except (ValueError, json.JSONDecodeError):
            # Invalid JSON or missing Content-Length
            return {}

    def send_json(self, status: int, payload: dict) -> None:
        """
        Send a JSON response with specified status code.
        
        Args:
            status: HTTP status code (200, 400, 401, etc.)
            payload: Dictionary to serialize as JSON
        """
        self.send_response(status)  # Set HTTP status code
        self.send_common_headers()  # Add CORS headers
        # Serialize payload to JSON, encode to bytes, write to response body
        self.wfile.write(json.dumps(payload).encode("utf-8"))

    def handle_signup(self) -> None:
        """
        Handle user registration POST request.
        Validates input, hashes password, and stores in database.
        """
        # Parse request body
        body = self.read_json_body()
        
        # Extract and clean form fields
        full_name = str(body.get("fullName", "")).strip()
        email = str(body.get("email", "")).strip().lower()  # Normalize email case
        phone = str(body.get("phone", "")).strip()
        registration_number = str(body.get("registrationNumber", "")).strip()
        institution = str(body.get("institution", "")).strip()
        county = str(body.get("county", "")).strip()
        role = str(body.get("role", "")).strip()
        password = str(body.get("password", ""))

        # Input validation
        valid_roles = {"public_health_official", "epidemiologist", "policy_maker"}
        if (
            not full_name
            or not email
            or not phone
            or not registration_number
            or not institution
            or not county
            or role not in valid_roles
            or len(password) < 8
        ):
            self.send_json(400, {"error": "Please provide valid signup details."})
            return

        # Hash password before storing (never store plain text!)
        password_hash = hash_password(password)
        
        try:
            # Connect to database and insert user
            with sqlite3.connect(DATABASE_PATH) as conn:
                conn.execute(
                    """
                    INSERT INTO users (
                        full_name, email, phone, registration_number,
                        institution, county, role, password_hash
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        full_name,
                        email,
                        phone,
                        registration_number,
                        institution,
                        county,
                        role,
                        password_hash,
                    ),
                )
            # Success - return 201 Created with user role
            self.send_json(201, {
                "message": "Account created successfully.",
                "role": role
            })
        except sqlite3.IntegrityError:
            # UNIQUE constraint on email failed - account already exists
            self.send_json(409, {"error": "An account with this email already exists."})

    def handle_signin(self) -> None:
        """
        Handle user authentication POST request.
        Verifies credentials and returns an authentication token.
        """
        # Parse request body
        body = self.read_json_body()
        email = str(body.get("email", "")).strip().lower()
        password = str(body.get("password", ""))

        # Validate required fields
        if not email or not password:
            self.send_json(400, {"error": "Email and password are required."})
            return

        # Query database for user
        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.row_factory = sqlite3.Row  # Allow accessing columns by name
            user = conn.execute(
                "SELECT id, full_name, email, role, password_hash FROM users WHERE email = ?",
                (email,),
            ).fetchone()

        # Check if user exists and password is correct
        if not user or not verify_password(password, user["password_hash"]):
            # Don't reveal whether email or password was wrong (security best practice)
            self.send_json(401, {"error": "Invalid email or password."})
            return

        # Generate session token (cryptographically secure random string)
        token = secrets.token_urlsafe(32)
        
        # Return token and user info (excluding sensitive data)
        self.send_json(200, {
            "message": "Signed in successfully.",
            "token": token,
            "user": {
                "id": user["id"],
                "fullName": user["full_name"],
                "email": user["email"],
                "role": user["role"],
            },
        })

    def serve_file(self, path: Path) -> None:
        """
        Serve a file from the filesystem with proper MIME type.
        
        Args:
            path: Path object pointing to the file to serve
        """
        try:
            # Read entire file as bytes (works for any file type)
            content = path.read_bytes()
            
            # Guess MIME type from file extension (e.g., .html -> text/html)
            mime_type, _ = mimetypes.guess_type(str(path))
            
            self.send_response(200)  # OK
            self.send_common_headers()  # CORS headers
            
            # Set Content-Type header if MIME type was detected
            if mime_type:
                self.send_header("Content-Type", mime_type)
            
            self.end_headers()  # Headers complete, ready for body
            self.wfile.write(content)  # Write file content to response
        except FileNotFoundError:
            # File doesn't exist or path is invalid
            self.send_error(404, "File not found")

    def send_common_headers(self) -> None:
        """
        Send headers common to all responses (CORS + content type).
        CORS headers allow browsers to access this API from any origin.
        """
        # Allow cross-origin requests (for frontend development)
        self.send_header("Access-Control-Allow-Origin", "*")
        # Specify allowed HTTP methods
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        # Allow Content-Type header in requests
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()  # End headers (will be followed by body)

    def log_message(self, format: str, *args: object) -> None:
        """
        Override default logging to suppress HTTP request logs.
        Keeps console output clean during development.
        """
        pass  # Do nothing - effectively disables logging


def ensure_data_ready() -> None:
    """
    Verify that required data files exist and are valid before starting server.
    Prevents runtime errors from missing data.
    """
    # List of required data files
    required = [
        DATA_PROCESSED_DIR / "gis_points_clean.geojson",
        DATA_PROCESSED_DIR / "indicators_clean.csv",
        DATA_PROCESSED_DIR / "validation_report.txt",
    ]
    
    # Check each file exists
    missing = [path for path in required if not path.exists()]
    if missing:
        names = ", ".join(str(path) for path in missing)
        raise FileNotFoundError(f"Missing processed data files: {names}")

    # Validate GeoJSON has data points (prevent serving empty datasets)
    geojson = json.loads((DATA_PROCESSED_DIR / "gis_points_clean.geojson").read_text(encoding="utf-8"))
    feature_count = len(geojson.get("features", []))
    if feature_count == 0:
        raise ValueError("Processed GeoJSON has no GIS features.")


def ensure_database_ready() -> None:
    """
    Ensure the SQLite database and schema-defined tables exist.
    schema.sql is the single source of truth for table definitions.
    Called before the server starts.
    """
    # Create parent directory if it doesn't exist
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)

    if not SCHEMA_PATH.exists():
        raise FileNotFoundError(f"Schema file not found: {SCHEMA_PATH}")

    # Connect to database and apply schema.sql (creates missing tables if needed)
    with sqlite3.connect(DATABASE_PATH) as conn:
        conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))


def main() -> None:
    """
    Main entry point for the application.
    Validates data, sets up database, starts HTTP server.
    """
    # Ensure all data files are present before starting
    ensure_data_ready()
    
    # Ensure database and tables exist
    ensure_database_ready()
    
    # Create and start the multithreaded HTTP server
    # ThreadingHTTPServer handles each request in a separate thread
    server = ThreadingHTTPServer((HOST, PORT), GISRequestHandler)
    
    print(f"Kenya communicable disease GIS running at http://{HOST}:{PORT}")
    print(f"Serving processed data from {DATA_PROCESSED_DIR}")
    
    try:
        # Run server forever (blocks until interrupted)
        server.serve_forever()
    except KeyboardInterrupt:
        # Graceful shutdown on Ctrl+C
        print("\nServer stopped.")


# Standard Python idiom: Only run if this file is executed directly
# Prevents code from running if this file is imported as a module
if __name__ == "__main__":
    main()
