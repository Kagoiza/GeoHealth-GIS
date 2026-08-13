"""
GeoHealth KE – single entry-point server
Run with:  python app.py


GET  /                          → signin.html
GET  /api/gis-points            → gis_points_clean.geojson
GET  /api/indicators            → indicators_clean.csv
GET  /api/missing-data          → missing_or_denied_data.csv
GET  /api/validation-report     → validation_report.txt
GET  /api/users                 → list all users (id, name, email, role) – no passwords
POST /api/auth/signup           → create account  → database.db  users table
POST /api/auth/signin           → verify & return token → database.db  sessions table
POST /api/auth/verify           → check a token is still valid
GET  /api/auth/signout?token=…  → delete session token
GET  /…any other path…          → serve from frontend/
"""

# Allows type hints to reference classes before they're fully defined
from __future__ import annotations


""""
BaseHTTPRequestHandler: Process HTTP requests (GET, POST, OPTIONS)
ThreadingHTTPServer: Handle concurrent connections with threads
parse_qs: Parse query string parameters
unquote: Decode URL-encoded characters
urlparse: Split URL into components
"""
# Allows type hints to reference classes before they're fully defined

#Standard Library Imports
import re #Help check whether password requirements are met
import hashlib  # Password hashing (PBKDF2 for secure storage)
import json  # Parse JSON request bodies and serialize responses
import mimetypes  # Determine MIME types for file serving
import secrets  # Generate cryptographically secure tokens and salts
import sqlite3  # Connect to the sqlite database files
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer #build a customized, multi-threaded web server using Python's built-in http.server module
from pathlib import Path  # Cross-platform filesystem path operations
from urllib.parse import parse_qs, unquote, urlparse
from datetime import datetime, timedelta  # Token expiration timestamps

#Path & configuration setup
PROJECT_ROOT = Path(__file__).resolve().parents[1] #Navigate from backend/ to project root
FRONTEND_DIR = PROJECT_ROOT / "frontend" #Location of static frontend files (HTML, CSS, JS)
DATA_PROCESSED_DIR = PROJECT_ROOT / "backend" / "data" / "data_processed" #Cleaned data files
DATABASE_PATH = PROJECT_ROOT / "backend" / "database" / "database.db" #SQLite database
SCHEMA_PATH = PROJECT_ROOT / "backend" / "database" / "schema.sql" #SCHEMA_PATH

# Server configuration
HOST = "127.0.0.1"  # Localhost only (development)
PORT = 8000  # HTTP port

#  File routes: Maps API endpoints to their corresponding data files
# This dictionary is the single lookup table used by do_GET() to decide
# whether an incoming request path corresponds to one of the pre-generated
API_FILES = {
    "/api/gis-points": DATA_PROCESSED_DIR / "gis_points_clean.geojson",  # GIS point data
    "/api/indicators": DATA_PROCESSED_DIR / "indicators_clean.csv",  # Health indicators
    "/api/missing-data": DATA_PROCESSED_DIR / "missing_or_denied_data.csv",  # Data quality
    "/api/validation-report": DATA_PROCESSED_DIR / "validation_report.txt",  # Validation summary
}


#  Handle http requests
class GISRequestHandler(BaseHTTPRequestHandler):
    # (Cross origin resource sharing) CORS preflight - Security feature
    # type hint-no value returned(none)

    #Handle OPTIONS requests
    def do_OPTIONS(self) -> None:
        self.send_response(204)  # successful, no data to return
        self._cors()  # Add CORS headers
        self.end_headers() #end of http response headers

    #GET - browser is requesting info
    def do_GET(self) -> None:
        parsed = urlparse(self.path)  # Split url into different components
        path = parsed.path.rstrip("/") or "/"  # Remove trailing slash, default to root
        qs = parse_qs(parsed.query)  # Read query parameters

        # Static GIS data files (processed datasets)
        if path in API_FILES:
            self._serve_file(API_FILES[path])
            return

        # List users (admin/debugging - no passwords returned)
        if path == "/api/users":
            self._handle_list_users()
            return

        # Database-backed surveillance summary for dashboard reporting
        if path == "/api/database-summary":
            self._handle_database_summary()
            return

        if path == "/api/surveillance-feed":
            self._handle_surveillance_feed()
            return

        if path == "/api/hotspots":
            self._handle_list_hotspots()
            return

        # Sign-out via GET (token passed as query param for convenience)
        if path == "/api/auth/signout":
            token = qs.get("token", [None])[0]
            self._handle_signout(token)
            return

        # Root → signin page (landing page)
        if path == "/":
            self._serve_file(FRONTEND_DIR / "signin.html")  #Sends a file back to the browser.
            return

        # Everything else → serve static files from frontend/
        candidate = FRONTEND_DIR / unquote(path.lstrip("/"))

        # Security: Prevent directory traversal (../../../etc/passwd)
        # By resolving the candidate path and checking that it is still
        # located inside FRONTEND_DIR, we stop requests like
        # "/../../etc/passwd" from escaping the intended static folder.
        # relative_to() raises ValueError if candidate is NOT inside
        # FRONTEND_DIR, which we treat as a forbidden request below.
        try:
            candidate.resolve().relative_to(FRONTEND_DIR.resolve())
        except ValueError:
            self.send_error(403, "Forbidden")
            return

        # Serve file if exists, otherwise 404
        if candidate.is_file():
            self._serve_file(candidate)
        else:
            self.send_error(404, "Not found")

    # POST
    def do_POST(self) -> None:

        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")  # Remove trailing slash

        # Route table for POST endpoints
        # Maps each supported path to the bound method that should handle
        # it. Using a dict here keeps the routing declarative and easy to
        # extend (just add a new "path": self._handler entry).
        routes = {
            "/api/auth/signup": self._handle_signup,  # Create account
            "/api/auth/signin": self._handle_signin,  # Login
            "/api/auth/verify": self._handle_verify_token,  # Check session
            "/api/disease-cases": self._handle_create_disease_case,  # Public officer disease report
            "/api/outbreak-alerts": self._handle_create_outbreak_alert,  # Public officer outbreak report
            "/api/hotspots": self._handle_create_hotspot_report,  # Epidemiologist hotspot analysis
            "/api/refresh-health-data": self._handle_refresh_health_data,  # Latest health data bundle
        }

        handler = routes.get(path)
        if handler:
            handler()  # Call the appropriate handler
        else:
            self.send_error(404, "API endpoint not found")

    """Create a new user account with hashed password.

           Reads a JSON body from the request containing the new user's
           details (full name, email, phone, registration number,
           institution, county, role, and password), validates every
           required field, hashes the password, and inserts a new row into
           the ``users`` table.

           Expected JSON body fields:
               fullName (str): The applicant's full name.
               email (str): Email address; will be lower-cased and used as a
                   unique login identifier.
               phone (str): Contact phone number.
               registrationNumber (str): Professional/registration ID; must
                   be unique across all users.
               institution (str): Name of the institution the user belongs
                   to.
               county (str): County of operation/residence.
               role (str): Must be one of "public_health_official",
                   "epidemiologist", or "policy_maker".
               password (str): Plaintext password; must be at least 8
                   characters. Never stored as-is — it is hashed via
                   ``_hash_password`` before being written to the database.

           Responses:
               201: Account created successfully; returns the assigned role.
               400: One or more required fields are missing/invalid.
               409: An account with the same email or registration number
                   already exists (SQLite UNIQUE constraint violation).
           """
    #  Auth handlers
    def _handle_signup(self) -> None:

        body = self._read_json()
        full_name = str(body.get("fullName", "")).strip()
        email = str(body.get("email", "")).strip().lower()
        phone = str(body.get("phone", "")).strip()
        registration_number = str(body.get("registrationNumber", "")).strip()
        institution = str(body.get("institution", "")).strip()
        county = str(body.get("county", "")).strip()
        role = str(body.get("role", "")).strip()
        password = str(body.get("password", ""))

        # Valid roles for the system
        valid_roles = {"public_health_official", "epidemiologist", "policy_maker"}

        # Input validation (mirrors the NOT NULL columns in schema.sql)
        if not full_name or not email or not phone:
            self._send_json(400, {"error": "Full name, email and phone are required."})
            return
        if not registration_number or not institution or not county:
            self._send_json(400, {"error": "Registration number, institution and county are required."})
            return
        if role not in valid_roles:
            self._send_json(400, {"error": f"Role must be one of: {', '.join(sorted(valid_roles))}"})
            return
        if not re.fullmatch(r"[A-Za-z\s'-]+", full_name):
            self._send_json(400, {
                "error": "Invalid. "
            })
            return
        if not re.fullmatch(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", email):
            self._send_json(400, {
                "error": "Please enter a valid email address."
            })
            return
        if not re.fullmatch(r"\d{10,15}", phone):
            self._send_json(400, {
                "error": "Phone number must contain only digits."
            })
            return
        if not re.fullmatch(r"[A-Za-z0-9/-]+", registration_number):
            self._send_json(400, {
                "error": "Registration number contains invalid characters."
            })
            return
        # Password validation: Eight characters minimum
        if len(password) < 8:
            self._send_json(400, {
                "error": "Password must be at least 8 characters long."
            })
            return

        #At least one uppercase letter
        if not re.search(r"[A-Z]", password):
            self._send_json(400, {
                "error": "Password must contain at least one uppercase letter."
            })
            return

        #At least one special character
        if not re.search(r"[^A-Za-z0-9]", password):
            self._send_json(400, {
                "error": "Password must contain at least one special character."
            })
            return

        #At least one digit
        if not re.search(r"\d", password):
            self._send_json(400, {
                "error": "Password must contain at least one number."
            })
            return
        # Hash password before storing (never store plaintext)
        pw_hash = _hash_password(password)

        # Attempt the insert; SQLite will raise IntegrityError automatically
        # if the UNIQUE constraint on "email" or "registration_number" is
        # violated, which we catch below and turn into a friendly 409.
        try:
            with sqlite3.connect(DATABASE_PATH) as conn:
                conn.execute(
                    """
                    INSERT INTO users
                        (full_name, email, phone, registration_number, institution, county, role, password_hash)
                    VALUES (?,?,?,?,?,?,?,?)
                    """,
                    (full_name, email, phone, registration_number, institution, county, role, pw_hash),
                )
        except sqlite3.IntegrityError as exc:
            # UNIQUE constraint on email or registration_number failed - account exists
            # Inspect the exception text to figure out which column caused
            # the conflict so we can give a more specific error message.
            field = "registration number" if "registration_number" in str(exc) else "email"
            self._send_json(409, {"error": f"An account with this {field} already exists."})
            return

        self._send_json(201, {"message": "Account created successfully.", "role": role})

    """Authenticate user and create session token.

           Reads ``email`` and ``password`` from the JSON request body, looks
           up the matching user record, verifies the password against the
           stored hash, and — if valid — creates a new session token that is
           stored in the ``sessions`` table with a 30-day expiry.

           Expected JSON body fields:
               email (str): The account's email address.
               password (str): The plaintext password to verify.

           Responses:
               200: Sign-in successful; returns a bearer ``token`` plus basic
                   non-sensitive user info (id, fullName, email, role).
               400: Email or password missing from the request.
               401: No matching user, or password verification failed.
           """

    def _handle_signin(self) -> None:

        body = self._read_json()
        email = str(body.get("email", "")).strip().lower()
        password = str(body.get("password", ""))

        if not email or not password:
            self._send_json(400, {"error": "Email and password are required."})
            return

        # Look up user by email
        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.row_factory = sqlite3.Row  # Access columns by name
            user = conn.execute(
                "SELECT id, full_name, email, role, password_hash FROM users WHERE email = ?",
                (email,),
            ).fetchone()

        # Verify password (handle old SHA256 or new PBKDF2)
        # If no user was found, "user" is None, so we short-circuit rather
        # than trying to read user["password_hash"] on a None object.
        if not user or not _verify_password(password, user["password_hash"]):
            self._send_json(401, {"error": "Invalid email or password."})
            return

        # Create session token (expires in 30 days)
        token = secrets.token_urlsafe(32)  # Cryptographically secure random string
        expires_at = (datetime.now() + timedelta(days=30)).isoformat()

        # Store session in database
        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.execute(
                "INSERT INTO sessions (user_id, token, expires_at) VALUES (?,?,?)",
                (user["id"], token, expires_at),
            )

        # Return token and user info (no sensitive data)
        # Note that the password hash is never included in the response —
        # only the fields the frontend actually needs to display/store.
        self._send_json(200, {
            "message": "Signed in successfully.",
            "token": token,
            "user": {
                "id": user["id"],
                "fullName": user["full_name"],
                "email": user["email"],
                "role": user["role"],
            },
        })

    """Verify a session token is still valid and not expired.

            Used by the frontend to check whether a previously-issued token
            (typically stored in local storage / cookies on the client) is
            still good, e.g. when the page reloads and needs to restore a
            logged-in session without asking the user to sign in again.

            Expected JSON body fields:
                token (str): The session token to check.

            Responses:
                200: ``{"valid": True, "user": {...}}`` if the token exists and
                    has not expired.
                400: Token missing from the request body.
                401: Token is invalid, unknown, or expired.
            """

    def _handle_verify_token(self) -> None:

        body = self._read_json()
        token = str(body.get("token", "")).strip()

        if not token:
            self._send_json(400, {"error": "token is required."})
            return

        result = _verify_session_token(token)
        if result:
            self._send_json(200, {"valid": True, "user": result})
        else:
            self._send_json(401, {"valid": False, "error": "Token is invalid or expired."})

    """Delete a session token (logout).

            Removes the given token from the ``sessions`` table so that it can
            no longer be used to authenticate requests. This is intentionally
            idempotent: deleting a token that doesn't exist (e.g. it already
            expired or was already signed out) is not treated as an error.

            Args:
                token: The session token to invalidate, typically passed as a
                    ``?token=...`` query parameter on the GET request (see
                    ``do_GET``). May be ``None`` if the caller forgot to
                    include it, in which case a 400 error is returned.

            Responses:
                200: Token deleted (or was already absent) — sign-out succeeded.
                400: No token was supplied in the request.
            """
    def _handle_signout(self, token: str | None) -> None:

        if not token:
            self._send_json(400, {"error": "token query parameter is required."})
            return

        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))

        self._send_json(200, {"message": "Signed out."})

    """List all users (admin function - no passwords returned).

            Returns every row in the ``users`` table, newest first, but
            explicitly selects only non-sensitive columns (id, full_name,
            email, role, created_at) — the ``password_hash`` column is never
            included in this query, so there's no risk of it leaking here even
            by accident.

            Responses:
                200: ``{"users": [ {id, full_name, email, role, created_at}, ... ]}``
            """
    def _handle_list_users(self) -> None:

        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                "SELECT id, full_name, email, role, created_at FROM users ORDER BY created_at DESC"
            ).fetchall()
        self._send_json(200, {"users": [dict(r) for r in rows]})

    #  Utilities

    def _handle_create_disease_case(self) -> None:
        """Validate and store a disease case using the disease_case schema."""
        body = self._read_json()
        disease_name = str(body.get("disease_name", "")).strip()
        county = str(body.get("county", "")).strip()
        sub_county = str(body.get("sub_county", "")).strip() or None
        patient_gender = str(body.get("patient_gender", "")).strip() or None
        status = str(body.get("status", "")).strip().lower()
        date_reported = str(body.get("date_reported", "")).strip()
        reported_by = body.get("reported_by")

        patient_age = _optional_int(body.get("patient_age"))
        latitude = _optional_float(body.get("latitude"))
        longitude = _optional_float(body.get("longitude"))

        valid_statuses = {"suspected", "confirmed", "recovered", "deceased"}
        valid_genders = {"", "female", "male", "other", "unknown"}

        if not disease_name or not county or not date_reported:
            self._send_json(400, {"error": "Disease name, county and report date are required."})
            return
        if status not in valid_statuses:
            self._send_json(400, {"error": f"Status must be one of: {', '.join(sorted(valid_statuses))}."})
            return
        if patient_gender and patient_gender.lower() not in valid_genders:
            self._send_json(400, {"error": "Patient gender must be female, male, other or unknown."})
            return
        if patient_age is not None and (patient_age < 0 or patient_age > 120):
            self._send_json(400, {"error": "Patient age must be between 0 and 120."})
            return
        if not _is_iso_date(date_reported):
            self._send_json(400, {"error": "Report date must use YYYY-MM-DD format."})
            return
        if reported_by in ("", None):
            reported_by = None
        else:
            reported_by = _optional_int(reported_by)

        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.execute(
                "INSERT OR IGNORE INTO disease (disease_name) VALUES (?)",
                (disease_name,),
            )
            cursor = conn.execute(
                """
                INSERT INTO disease_case
                    (disease_name, patient_age, patient_gender, county, sub_county,
                     latitude, longitude, date_reported, status, reported_by)
                VALUES (?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    disease_name,
                    patient_age,
                    patient_gender,
                    county,
                    sub_county,
                    latitude,
                    longitude,
                    date_reported,
                    status,
                    reported_by,
                ),
            )
            case_id = cursor.lastrowid

        self._send_json(201, {"message": "Disease case report saved.", "case_id": case_id})

    def _handle_create_outbreak_alert(self) -> None:
        """Validate and store an outbreak alert using the alert schema."""
        body = self._read_json()
        disease_name = str(body.get("disease_name", "")).strip()
        county = str(body.get("county", "")).strip()
        alert_level = str(body.get("alert_level", "")).strip().lower()
        message = str(body.get("message", "")).strip()
        valid_levels = {"low", "medium", "high", "critical"}

        if not disease_name or not county or not message:
            self._send_json(400, {"error": "Disease name, county and alert message are required."})
            return
        if alert_level not in valid_levels:
            self._send_json(400, {"error": f"Alert level must be one of: {', '.join(sorted(valid_levels))}."})
            return

        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute(
                "INSERT OR IGNORE INTO disease (disease_name) VALUES (?)",
                (disease_name,),
            )
            disease = conn.execute(
                "SELECT disease_id FROM disease WHERE disease_name = ?",
                (disease_name,),
            ).fetchone()
            cursor = conn.execute(
                """
                INSERT INTO alert (disease_id, county, alert_level, message)
                VALUES (?,?,?,?)
                """,
                (disease["disease_id"], county, alert_level, message),
            )
            alert_id = cursor.lastrowid

        self._send_json(201, {"message": "Outbreak alert saved.", "alert_id": alert_id})

    def _handle_create_hotspot_report(self) -> None:
        """Validate and store epidemiologist hotspot analysis."""
        body = self._read_json()
        disease_name = str(body.get("disease_name", "")).strip()
        county = str(body.get("county", "")).strip()
        trend_signal = str(body.get("trend_signal", "")).strip() or None
        analysis = str(body.get("analysis", "")).strip()
        risk_score = _optional_float(body.get("risk_score"))
        case_count = _optional_int(body.get("case_count")) or 0
        alert_count = _optional_int(body.get("alert_count")) or 0
        submitted_by = body.get("submitted_by")

        if not disease_name or not county or risk_score is None or not analysis:
            self._send_json(400, {"error": "Disease name, county, risk score and analysis are required."})
            return
        if risk_score < 0 or risk_score > 100:
            self._send_json(400, {"error": "Risk score must be between 0 and 100."})
            return
        if case_count < 0 or alert_count < 0:
            self._send_json(400, {"error": "Case and alert counts cannot be negative."})
            return
        if submitted_by in ("", None):
            submitted_by = None
        else:
            submitted_by = _optional_int(submitted_by)

        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.execute(
                "INSERT OR IGNORE INTO disease (disease_name) VALUES (?)",
                (disease_name,),
            )
            cursor = conn.execute(
                """
                INSERT INTO hotspot_report
                    (disease_name, county, risk_score, case_count, alert_count,
                     trend_signal, analysis, submitted_by)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                (
                    disease_name,
                    county,
                    risk_score,
                    case_count,
                    alert_count,
                    trend_signal,
                    analysis,
                    submitted_by,
                ),
            )
            hotspot_id = cursor.lastrowid

        self._send_json(201, {"message": "Hotspot report saved.", "hotspot_id": hotspot_id})

    def _handle_surveillance_feed(self) -> None:
        """Return public-health-officer reports and alerts for epidemiologist review."""
        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.row_factory = sqlite3.Row
            cases = conn.execute(
                """
                SELECT case_id, disease_name, patient_age, patient_gender, county,
                       sub_county, latitude, longitude, date_reported, status, reported_by
                FROM disease_case
                ORDER BY date_reported DESC, case_id DESC
                LIMIT 80
                """
            ).fetchall()
            alerts = conn.execute(
                """
                SELECT a.alert_id, d.disease_name, a.county, a.alert_level,
                       a.message, a.created_at
                FROM alert a
                JOIN disease d ON d.disease_id = a.disease_id
                ORDER BY a.created_at DESC, a.alert_id DESC
                LIMIT 80
                """
            ).fetchall()
            hotspots = _fetch_hotspot_rows(conn, 30)

        self._send_json(200, {
            "cases": [dict(row) for row in cases],
            "alerts": [dict(row) for row in alerts],
            "hotspots": [dict(row) for row in hotspots],
        })

    def _handle_list_hotspots(self) -> None:
        """Return submitted epidemiologist hotspot reports."""
        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.row_factory = sqlite3.Row
            hotspots = _fetch_hotspot_rows(conn, 50)
        self._send_json(200, {"hotspots": [dict(row) for row in hotspots]})

    def _handle_refresh_health_data(self) -> None:
        """Return a fresh bundle of API data used by health dashboards."""
        self._read_json()  # Consume optional POST body before responding.
        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.row_factory = sqlite3.Row
            cases = conn.execute(
                """
                SELECT case_id, disease_name, county, sub_county, latitude, longitude,
                       date_reported, status
                FROM disease_case
                ORDER BY date_reported DESC, case_id DESC
                LIMIT 80
                """
            ).fetchall()
            alerts = conn.execute(
                """
                SELECT a.alert_id, d.disease_name, a.county, a.alert_level,
                       a.message, a.created_at
                FROM alert a
                JOIN disease d ON d.disease_id = a.disease_id
                ORDER BY a.created_at DESC, a.alert_id DESC
                LIMIT 80
                """
            ).fetchall()
            hotspots = _fetch_hotspot_rows(conn, 50)

        self._send_json(200, {
            "message": "Health data refreshed.",
            "cases": [dict(row) for row in cases],
            "alerts": [dict(row) for row in alerts],
            "hotspots": [dict(row) for row in hotspots],
        })

    """Return a read-only summary of records currently stored in SQLite.

           This powers the dashboard's overview widgets. It gathers several
           independent pieces of information in a single database connection:

           1. ``table_counts`` — a simple row count for each core table, so the
              frontend can show "X users, Y disease cases" etc. at a glance.
           2. ``cases_by_disease`` — total case count grouped by disease name,
              sorted with the most common disease first (ties broken
              alphabetically).
           3. ``top_counties`` — the 8 counties with the most reported cases,
              along with how many distinct diseases have been reported in
              each county.
           4. ``recent_cases`` — the 6 most recently reported disease cases
              (by report date, then case id as a tiebreaker).
           5. ``alerts`` — the 6 most recent alerts, joined against the
              ``disease`` table so the human-readable disease name is
              included alongside each alert's county, severity level, and
              message.

           All of this is read-only — no data is modified by this handler.

           Responses:
               200: A JSON object with keys ``tableCounts``, ``casesByDisease``,
                   ``topCounties``, ``recentCases``, and ``alerts``.
           """
    def _handle_database_summary(self) -> None:

        table_names = [
            "users",
            "sessions",
            "gis_location",
            "disease",
            "disease_case",
            "alert",
            "hotspot_report",
            "health_facilities",
        ]

        with sqlite3.connect(DATABASE_PATH) as conn:
            conn.row_factory = sqlite3.Row
            # Build a simple {table_name: row_count} map by querying each
            # table in turn. This is intentionally straightforward rather
            # than a single fancy UNION query, since it keeps each count
            # trivially readable and easy to extend if a new table is added
            # to table_names above.
            table_counts = {}
            for table in table_names:
                table_counts[table] = conn.execute(
                    f"SELECT COUNT(*) AS total FROM {table}"
                ).fetchone()["total"]

            # How many cases have been reported per disease, most common first.
            cases_by_disease = conn.execute(
                """
                SELECT disease_name, COUNT(*) AS total_cases
                FROM disease_case
                GROUP BY disease_name
                ORDER BY total_cases DESC, disease_name ASC
                """
            ).fetchall()

            # The 8 counties reporting the most cases, plus a count of how
            # many distinct diseases have been seen in each one.
            top_counties = conn.execute(
                """
                SELECT county,
                       COUNT(*) AS total_cases,
                       COUNT(DISTINCT disease_name) AS disease_types
                FROM disease_case
                GROUP BY county
                ORDER BY total_cases DESC, county ASC
                LIMIT 8
                """
            ).fetchall()

            # The most recently reported individual cases, for a "latest
            # activity" style feed on the dashboard.
            recent_cases = conn.execute(
                """
                SELECT case_id, disease_name, county, status, date_reported
                FROM disease_case
                ORDER BY date_reported DESC, case_id DESC
                LIMIT 6
                """
            ).fetchall()

            # Most recent alerts, joined with the disease table so we can
            # show the disease's name rather than just its numeric id.
            alerts = conn.execute(
                """
                SELECT a.alert_id,
                       d.disease_name,
                       a.county,
                       a.alert_level,
                       a.message,
                       a.created_at
                FROM alert a
                JOIN disease d ON d.disease_id = a.disease_id
                ORDER BY a.created_at DESC, a.alert_id DESC
                LIMIT 6
                """
            ).fetchall()

            active_cases = conn.execute(
                """
                SELECT COUNT(*) AS total
                FROM disease_case
                WHERE status IN ('suspected', 'confirmed')
                """
            ).fetchone()["total"]

            recent_outbreaks = conn.execute(
                """
                SELECT COUNT(*) AS total
                FROM alert
                WHERE datetime(created_at) >= datetime('now', '-30 days')
                """
            ).fetchone()["total"]

            cases_by_status = conn.execute(
                """
                SELECT COALESCE(status, 'unknown') AS status, COUNT(*) AS total_cases
                FROM disease_case
                GROUP BY COALESCE(status, 'unknown')
                ORDER BY total_cases DESC
                """
            ).fetchall()

            recent_hotspots = _fetch_hotspot_rows(conn, 6)

        # sqlite3.Row objects aren't directly JSON-serialisable, so each
        # row is converted to a plain dict before being handed off to
        # _send_json (which calls json.dumps under the hood).
        self._send_json(200, {
            "tableCounts": table_counts,
            "casesByDisease": [dict(row) for row in cases_by_disease],
            "topCounties": [dict(row) for row in top_counties],
            "recentCases": [dict(row) for row in recent_cases],
            "alerts": [dict(row) for row in alerts],
            "activeCases": active_cases,
            "recentOutbreaks": recent_outbreaks,
            "casesByStatus": [dict(row) for row in cases_by_status],
            "recentHotspots": [dict(row) for row in recent_hotspots],
        })

    """Parse JSON from request body.

            Reads exactly ``Content-Length`` bytes from the request body (as
            declared by the client in the HTTP headers) and attempts to decode
            them as UTF-8 JSON. This is a defensive helper used by every POST
            handler above, so malformed or missing bodies never crash the
            server — they just look like an empty payload to the caller.

            Returns:
                dict: The parsed JSON object, or an empty dict ``{}`` if the
                body was empty, missing, not valid UTF-8, or not valid JSON.
            """
    def _read_json(self) -> dict:

        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            return json.loads(raw.decode("utf-8")) if raw else {}
        except (ValueError, json.JSONDecodeError):
            return {}  # Return empty dict on error

    def _send_json(self, status: int, payload: dict) -> None:
        """Send JSON response with CORS and cache-control headers.

        Central helper used by every API handler to send a well-formed
        JSON response back to the client, complete with the correct
        ``Content-Type``/``Content-Length`` headers, CORS headers (via
        ``_cors``), and a ``Cache-Control: no-store`` header so that
        sensitive responses (like auth tokens) are never cached by the
        browser or any intermediate proxy.

        Args:
            status: The HTTP status code to send (e.g. 200, 400, 401, 409).
            payload: A JSON-serialisable dict to send as the response body.
        """
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")  # Prevent caching of auth data
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    """Serve static files with correct MIME type.

            Reads the given file from disk in full and streams it back to the
            client with an appropriate ``Content-Type`` header. MIME type is
            guessed automatically from the file extension using the standard
            library's ``mimetypes`` module, with a few manual overrides for
            formats that Python doesn't recognise well out of the box (GeoJSON,
            CSV, plain text).

            Args:
                path: Filesystem path of the file to serve. If it doesn't
                    exist or isn't a regular file, a 404 is sent instead.
            """
    def _serve_file(self, path: Path) -> None:

        if not path.exists() or not path.is_file():
            self.send_error(404, f"File not found: {path.name}")
            return

        # Guess MIME type from file extension
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        # Override for specific GIS formats
        # mimetypes doesn't know about .geojson by default, and we want to
        # be explicit/consistent about how CSV and plain text files are
        # served (including a UTF-8 charset), so these three extensions are
        # special-cased after the generic guess above.
        if path.suffix == ".geojson":
            mime = "application/geo+json"
        if path.suffix == ".csv":
            mime = "text/csv; charset=utf-8"
        if path.suffix == ".txt":
            mime = "text/plain; charset=utf-8"

        data = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")  # Always get fresh data
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    """Add CORS headers to allow cross-origin requests.

            Sets the standard set of Cross-Origin Resource Sharing headers so
            that a frontend hosted on a different origin (e.g. a different
            port, or served via a bundler's dev server) can call this API
            without the browser blocking the response. ``*`` is used for the
            allowed origin, meaning any site can call these endpoints — fine
            for local development, but worth tightening before any real
            production deployment.
            """
    def _cors(self) -> None:

        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")


    def log_message(self, fmt: str, *args: object) -> None:
        print(f"[{self.log_date_time_string()}]  {fmt % args}")




#  Password helpers  (PBKDF2)
def _hash_password(password: str) -> str:

    salt = secrets.token_bytes(16)  # 128-bit salt
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 120_000)  # 120k iterations
    return f"pbkdf2${salt.hex()}${digest.hex()}"



def _verify_password(password: str, stored: str) -> bool:

    try:
        # Try to split PBKDF2 format: algorithm$salt$hash
        algo, salt_hex, digest_hex = stored.split("$", 2)
    except ValueError:
        # Fallback: Old SHA256 format (for accounts created by old auth.py)
        # A plain SHA256 hash has no "$" separators, so the split() above
        # raises ValueError (wrong number of parts) and we fall back to
        # simply re-hashing and comparing directly.
        import hashlib as _hl
        return _hl.sha256(password.encode()).hexdigest() == stored

    if algo != "pbkdf2":
        return False

    # Re-hash password with stored salt and compare
    salt = bytes.fromhex(salt_hex)
    expected = bytes.fromhex(digest_hex)
    actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 120_000)
    return secrets.compare_digest(actual, expected)  # Constant-time comparison


"""
    Check if session token is valid and not expired.
    Returns user info if valid, None otherwise.

    Joins the ``sessions`` table against ``users`` to fetch both the
    session's expiry and the associated user's public profile fields in a
    single query. The SQL ``WHERE`` clause does the expiry check directly
    in the database (comparing against SQLite's ``datetime('now')``) so
    that expired sessions simply don't match and are treated the same as
    a token that never existed.

    Args:
        token: The session token string to look up.

    Returns:
        dict | None: A dict with ``id``, ``fullName``, ``email``, and
        ``role`` for the session's owner if the token is valid and not
        expired; otherwise ``None``.
    """
def _verify_session_token(token: str) -> dict | None:

    with sqlite3.connect(DATABASE_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            """
            SELECT u.id, u.full_name, u.email, u.role
            FROM   sessions s
            JOIN   users    u ON s.user_id = u.id
            WHERE  s.token = ? AND s.expires_at > datetime('now')
            """,
            (token,),
        ).fetchone()

    if row:
        return {
            "id": row["id"],
            "fullName": row["full_name"],
            "email": row["email"],
            "role": row["role"]
        }
    return None


def _optional_int(value: object) -> int | None:
    """Convert optional JSON values to int without treating blanks as zero."""
    if value in (None, ""):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _optional_float(value: object) -> float | None:
    """Convert optional JSON values to float without treating blanks as zero."""
    if value in (None, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _is_iso_date(value: str) -> bool:
    """Return True when value is a calendar date in YYYY-MM-DD format."""
    try:
        datetime.strptime(value, "%Y-%m-%d")
    except ValueError:
        return False
    return True


def _fetch_hotspot_rows(conn: sqlite3.Connection, limit: int) -> list[sqlite3.Row]:
    """Fetch the latest epidemiologist hotspot reports."""
    return conn.execute(
        """
        SELECT hotspot_id, disease_name, county, risk_score, case_count,
               alert_count, trend_signal, analysis, submitted_by, created_at
        FROM hotspot_report
        ORDER BY created_at DESC, hotspot_id DESC
        LIMIT ?
        """,
        (limit,),
    ).fetchall()

#  Database bootstrap  (runs once on startup, safe to re-run)



def _init_database() -> None:

    # Create database directory if it doesn't exist
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)

    if not SCHEMA_PATH.exists():
        raise FileNotFoundError(f"Schema file not found: {SCHEMA_PATH}")

    with sqlite3.connect(DATABASE_PATH) as conn:
        conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
    print(f"  [ok] Database ready:  {DATABASE_PATH}  (schema: {SCHEMA_PATH.name})")


"""Check if required GIS data files exist and warn if missing.

    Loops over every path referenced in ``API_FILES`` and reports (via
    stdout) whether all of them are present. This is purely informational
    — it doesn't prevent the server from starting even if files are
    missing, it just gives the developer a heads-up (and a pointer to the
    script that generates them) so that any resulting 404s from
    ``/api/gis-points`` etc. aren't a mystery.
    """
def _check_data_files() -> None:

    missing = [p for p in API_FILES.values() if not p.exists()]
    if missing:
        print("  [warn] Missing GIS data files:")
        for p in missing:
            print(f"     - {p}")
        print("     Run backend/scripts/data_collection.py to generate them.")
    else:
        print(f"  [ok] GIS data files:  {len(API_FILES)} endpoints ready")


#  Entry point
def main() -> None:

    print("\n-- GeoHealth Kenya ----------------------------------")
    _init_database()  # Ensure database and tables exist
    _check_data_files()  # Verify data files exist

    # Create multithreaded HTTP server
    # ThreadingHTTPServer spins up a new thread per connection, so
    # multiple browser tabs / API clients can be served concurrently
    # instead of one request blocking all others.
    server = ThreadingHTTPServer((HOST, PORT), GISRequestHandler)
    print(f"  [ok] Server running:  http://{HOST}:{PORT}")
    print(f"    Sign in page  ->  http://{HOST}:{PORT}/")
    print(f"    Sign up page  ->  http://{HOST}:{PORT}/signup.html")
    print("    Press CTRL+C to stop\n")

    try:
        server.serve_forever()  # Run until interrupted
    except KeyboardInterrupt:
        print("\nServer stopped.")


# Standard Python idiom: Run only if executed directly (not imported)
if __name__ == "__main__":
    main()
