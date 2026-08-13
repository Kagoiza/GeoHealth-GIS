"""
db.py – GeoHealth KE data loader
=================================
Connects the processed GIS data files to the SQLite database.

What it does
------------
1. Applies schema.sql to create any missing tables (safe to re-run).
2. Loads gis_points_clean.geojson  → gis_location table
3. Loads indicators_clean.csv      → disease table  (unique diseases)
4. Loads gis_points_clean.geojson  → disease_case table
   (one row per county per disease, using county GIS point coordinates)

Usage
-----
  # from the project root:
  python backend/database/db.py

  # or from backend/database/:
  python db.py

  # dry-run (shows counts without writing):
  python backend/database/db.py --dry-run
"""

from __future__ import annotations

import argparse
import csv
import json
import sqlite3
from pathlib import Path
from datetime import date

# ── Paths ────────────────────────────────────────────────────────────────────
HERE          = Path(__file__).resolve().parent
PROJECT_ROOT  = HERE.parents[1]
SCHEMA_FILE   = HERE / "schema.sql"
DATABASE_PATH = HERE / "database.db"
DATA_DIR      = PROJECT_ROOT / "backend" / "data" / "data_processed"
GIS_GEOJSON   = DATA_DIR / "gis_points_clean.geojson"
INDICATORS_CSV = DATA_DIR / "indicators_clean.csv"

# Disease fields present in each GIS feature and their human-readable names
DISEASE_FIELDS = {
    "malaria_incidence_per_1000_at_risk":  "Malaria",
    "tb_incidence_per_100k":               "Tuberculosis",
    "hiv_prevalence_adults_15_49_percent": "HIV",
}


# ── Helpers ──────────────────────────────────────────────────────────────────

def connect(db_path: Path = DATABASE_PATH) -> sqlite3.Connection:
    """Return a connection with foreign-key enforcement on."""
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.row_factory = sqlite3.Row
    return conn


def apply_schema(conn: sqlite3.Connection) -> None:
    """Create tables defined in schema.sql if they don't already exist."""
    sql = SCHEMA_FILE.read_text(encoding="utf-8")
    conn.executescript(sql)
    conn.commit()
    print("Schema applied (tables created if missing).")


# ── Loaders ──────────────────────────────────────────────────────────────────

def load_gis_locations(conn: sqlite3.Connection, features: list[dict]) -> int:
    """
    Insert each GIS point into gis_location.
    Uses INSERT OR IGNORE so re-runs are safe (skips existing county rows).
    """
    rows = [
        (
            f["properties"].get("county"),
            None,   # sub_county – not present in current dataset
            None,   # ward       – not present in current dataset
            f["properties"].get("latitude"),
            f["properties"].get("longitude"),
        )
        for f in features
        if f["properties"].get("county") and f["properties"].get("latitude")
    ]

    conn.executemany(
        """
        INSERT INTO gis_location (county, sub_county, ward, latitude, longitude)
        SELECT ?, ?, ?, ?, ?
        WHERE NOT EXISTS (
            SELECT 1
            FROM gis_location
            WHERE county = ? AND latitude = ? AND longitude = ?
        )
        """,
        [(county, sub_county, ward, lat, lon, county, lat, lon)
         for county, sub_county, ward, lat, lon in rows],
    )
    conn.commit()
    inserted = conn.execute("SELECT changes()").fetchone()[0]
    print(f"gis_location  : {len(rows)} processed, {inserted} newly inserted.")
    return len(rows)


def load_diseases(conn: sqlite3.Connection, indicators: list[dict]) -> dict[str, int]:
    """
    Populate the disease table with unique disease names derived from
    the indicators CSV plus descriptions built from the indicator names.
    Returns a mapping of disease_name -> disease_id.
    """
    static_diseases = {
        "Malaria":       "Malaria incidence per 1,000 population at risk.",
        "Tuberculosis":  "Tuberculosis (TB) incidence per 100,000 population.",
        "HIV":           "HIV prevalence among adults aged 15-49 (%).",
    }

    # Also pick up any extra diseases found in the indicators CSV
    for row in indicators:
        name = row.get("indicator_name", "").strip()
        if name and name not in static_diseases:
            static_diseases[name] = ""

    for disease_name, description in static_diseases.items():
        conn.execute(
            "INSERT OR IGNORE INTO disease (disease_name, description) VALUES (?, ?)",
            (disease_name, description),
        )

    conn.commit()

    rows = conn.execute("SELECT disease_id, disease_name FROM disease").fetchall()
    mapping = {r["disease_name"]: r["disease_id"] for r in rows}
    print(f"disease       : {len(mapping)} unique diseases in table.")
    return mapping


def load_disease_cases(
    conn: sqlite3.Connection,
    features: list[dict],
    disease_id_map: dict[str, int],
) -> int:
    """
    Insert one disease_case row per (county x disease) from the GIS points.
    Uses INSERT OR IGNORE to avoid duplicates on re-runs.

    status = 'confirmed' because these are official aggregate incidence figures.
    patient_age / patient_gender are NULL (aggregate data, not individual records).
    """
    today = date.today().isoformat()
    rows = []

    for f in features:
        props  = f["properties"]
        county = props.get("county")
        lat    = props.get("latitude")
        lon    = props.get("longitude")
        if not county:
            continue

        for field, label in DISEASE_FIELDS.items():
            if disease_id_map.get(label) is None:
                continue
            if props.get(field) is None:
                continue

            rows.append((
                label,      # disease_name
                None,       # patient_age
                None,       # patient_gender
                county,
                None,       # sub_county
                lat,
                lon,
                today,
                "confirmed",
                None,       # reported_by
            ))

    conn.executemany(
        """
        INSERT INTO disease_case
          (disease_name, patient_age, patient_gender,
           county, sub_county, latitude, longitude,
           date_reported, status, reported_by)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE NOT EXISTS (
            SELECT 1
            FROM disease_case
            WHERE disease_name = ? AND county = ? AND date_reported = ?
        )
        """,
        [
            (
                disease_name, patient_age, patient_gender, county, sub_county,
                latitude, longitude, date_reported, status, reported_by,
                disease_name, county, date_reported,
            )
            for (
                disease_name, patient_age, patient_gender, county, sub_county,
                latitude, longitude, date_reported, status, reported_by,
            ) in rows
        ],
    )
    conn.commit()
    inserted = conn.execute("SELECT changes()").fetchone()[0]
    print(f"disease_case  : {len(rows)} processed, {inserted} newly inserted.")
    return len(rows)


# ── Summary ──────────────────────────────────────────────────────────────────

def print_summary(conn: sqlite3.Connection) -> None:
    tables = ["gis_location", "disease", "disease_case",
              "health_facilities", "alert", "users"]
    print("\n-- Database summary ------------------------------")
    for table in tables:
        try:
            count = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            print(f"  {table:<22} {count:>5} rows")
        except sqlite3.OperationalError:
            print(f"  {table:<22}   (table not found)")
    print("--------------------------------------------------")


# ── Main ─────────────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(
        description="Load processed GIS data into the SQLite database."
    )
    parser.add_argument(
        "--db", type=Path, default=DATABASE_PATH,
        help=f"Path to database file (default: {DATABASE_PATH})"
    )
    parser.add_argument(
        "--dry-run", action="store_true",
        help="Parse and count records without writing to the database."
    )
    args = parser.parse_args()

    for path in (GIS_GEOJSON, INDICATORS_CSV, SCHEMA_FILE):
        if not path.exists():
            raise FileNotFoundError(f"Required file not found: {path}")

    print(f"Database  : {args.db}")
    print(f"GIS data  : {GIS_GEOJSON}")
    print(f"Indicators: {INDICATORS_CSV}\n")

    geojson    = json.loads(GIS_GEOJSON.read_text(encoding="utf-8"))
    features   = geojson.get("features", [])
    indicators = list(csv.DictReader(INDICATORS_CSV.open(encoding="utf-8-sig")))

    print(f"Found {len(features)} GIS features and {len(indicators)} indicator rows.\n")

    if args.dry_run:
        print("Dry-run mode — no changes written.")
        return

    conn = connect(args.db)
    try:
        apply_schema(conn)
        load_gis_locations(conn, features)
        disease_id_map = load_diseases(conn, indicators)
        load_disease_cases(conn, features, disease_id_map)
        print_summary(conn)
    finally:
        conn.close()

    print("\nDone. Your GIS data is now stored in the database.")


if __name__ == "__main__":
    main()
