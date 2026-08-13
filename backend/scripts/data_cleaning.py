"""
Clean, validate, and organize collected Kenya GIS datasets.

Inputs:
- backend/data/data_collected/

Outputs:
- backend/data/data_processed/gis_points_clean.geojson
- backend/data/data_processed/gis_points_clean.csv
- backend/data/data_processed/indicators_clean.csv
- backend/data/data_processed/missing_or_denied_data.csv
- backend/data/data_processed/validation_report.txt
"""

# Allows type hints to reference themselves before full definition
# Useful for recursive types or forward references
from __future__ import annotations

#Standard Library Imports
import argparse  # Parse command-line arguments (--input-dir, --output-dir)
import csv  # Read and write CSV files (indicator data, point data)
import json  # Parse and serialize GeoJSON data
import re  # Regular expressions for text cleaning and pattern matching
from datetime import date  # Get current date for metadata timestamps
from pathlib import Path  # Object-oriented filesystem path manipulation
from typing import Any  # Type hint for dynamic/unknown types (JSON data)

#Path Configuration
PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_ROOT = PROJECT_ROOT / "backend" / "data" #Base directory for all data (collected, processed, manual)
DEFAULT_OUTPUT_DIR = DATA_ROOT / "data_processed" #Where processed/cleaned files will be saved
EXPECTED_INPUT_DIRS = [
    DATA_ROOT / "data_collected",
]  #Locations to check for collected data files

# Map original API indicator codes to human-readable, consistent names
# Standardize naming across different data sources (WHO, World Bank)
INDICATOR_NAME_MAP = {
    # WHO Global Health Observatory indicators
    "who_gho:MDG_0000000029": "tb_incidence_per_100k",  # Tuberculosis incidence rate
    "who_gho:MALARIA_EST_INCIDENCE": "malaria_incidence_per_1000_at_risk",  # Malaria cases
    "who_gho:WHS3_49": "hiv_prevalence_adults_15_49_percent",  # HIV prevalence among adults
    
    # World Bank indicators (development and health metrics)
    "world_bank:SP.POP.TOTL": "population_total",  # Total population
    "world_bank:EN.POP.DNST": "population_density_per_sq_km",  # People per square km
    "world_bank:SP.URB.TOTL.IN.ZS": "urban_population_percent",  # Urban population percentage
    "world_bank:SH.STA.BASS.ZS": "basic_sanitation_percent",  # Access to basic sanitation
    "world_bank:SH.H2O.BASW.ZS": "basic_drinking_water_percent",  # Access to clean water
    "world_bank:EN.ATM.PM25.MC.M3": "pm25_mean_annual_exposure",  # Air pollution (PM2.5)
}

#Numeric Range Validation
# Defines acceptable minimum/maximum values for each numeric field, detect data entry errors or outliers
NUMERIC_RANGES = {
    # Geographic coordinates (Kenya's bounding box with buffer)
    "longitude": (33.0, 42.5),  # Kenya extends from ~34°E to ~42°E
    "latitude": (-5.0, 5.5),  # Kenya extends from ~5°S to ~5°N
    # Climate data (temperature, precipitation, humidity)
    "t2m_mean": (-10.0, 45.0),  # Temperature in Celsius (realistic for Kenya)
    "prectotcorr_mean": (0.0, 300.0),  # Precipitation in mm (monthly/annual)
    "rh2m_mean": (0.0, 100.0),  # Relative humidity percentage
    
    # Health indicators (rates, incidences, prevalences)
    "tb_incidence_per_100k": (0.0, 2000.0),  # TB cases per 100,000 population
    "malaria_incidence_per_1000_at_risk": (0.0, 1000.0),  # Malaria cases per 1,000 at-risk
    "hiv_prevalence_adults_15_49_percent": (0.0, 100.0),  # HIV prevalence as percentage
    
    # Population and demographic indicators
    "population_total": (1.0, 1000000000.0),  # Total population (minimum 1 person)
    "population_density_per_sq_km": (0.0, 100000.0),  # People per square km
    "urban_population_percent": (0.0, 100.0),  # Urban population as percentage
    
    # Development and infrastructure indicators
    "basic_sanitation_percent": (0.0, 100.0),  # Sanitation access percentage
    "basic_drinking_water_percent": (0.0, 100.0),  # Water access percentage
    
    # Environmental indicators
    "pm25_mean_annual_exposure": (0.0, 500.0),  # PM2.5 in micrograms per cubic meter
}


def parse_args() -> argparse.Namespace:
    """
    Parse command-line arguments for the script.
    
    Returns:
        Namespace containing input_dir and output_dir Path objects
        
    Example:
        python clean_data.py --input-dir ./data --output-dir ./cleaned
    """
    parser = argparse.ArgumentParser(
        description="Clean and validate collected Kenya GIS datasets."
    )
    parser.add_argument(
        "--input-dir", 
        type=Path, 
        default=None, 
        help="Folder containing collected CSV/GeoJSON files."
    )
    parser.add_argument(
        "--output-dir", 
        type=Path, 
        default=DEFAULT_OUTPUT_DIR, 
        help="Folder for processed outputs."
    )
    return parser.parse_args()


def main() -> None:
    """
    Main orchestration function for the data cleaning pipeline.
    
    Pipeline steps:
    1. Parse command-line arguments
    2. Locate input directory with collected data
    3. Read health indicators (WHO data)
    4. Read World Bank indicators
    5. Read GIS GeoJSON data
    6. Clean indicator data (handle missing values, API errors)
    7. Clean GeoJSON features (validate geometry, coordinates)
    8. Validate required fields and numeric ranges
    9. Write all processed files
    10. Generate validation report
    """
    # Get command-line arguments
    args = parse_args()
    
    # Find input directory (either from args or auto-detect)
    input_dir = args.input_dir or find_input_dir()
    
    # Prepare output directory (create if it doesn't exist)
    output_dir = args.output_dir
    output_dir.mkdir(parents=True, exist_ok=True)

    # === Step 1: Read input data ===
    # Read health indicators from WHO data collection
    health_rows = read_csv(input_dir / "kenya_health_indicators.csv")
    
    # Read World Bank indicators from data collection
    world_bank_rows = read_csv(input_dir / "kenya_world_bank_indicators.csv")
    
    # Read GIS dataset with county boundaries and climate data
    raw_geojson = read_json(input_dir / "kenya_gis_dataset.geojson")

    # === Step 2: Clean and validate data ===
    # Clean indicators, track missing/denied data
    clean_indicators, denied_rows, indicator_issues = clean_indicator_rows(
        health_rows + world_bank_rows  # Combine both indicator sources
    )
    
    # Clean GeoJSON features, validate geometry, extract point data
    clean_features, point_rows, spatial_issues = clean_geojson_features(raw_geojson)
    
    # Validate that all required fields are present
    completeness_issues = validate_required_fields(clean_features)

    # === Step 3: Write processed files ===
    # Write cleaned indicator data (CSV)
    write_csv(output_dir / "indicators_clean.csv", clean_indicators)
    
    # Write missing/denied data rows for review
    write_csv(output_dir / "missing_or_denied_data.csv", denied_rows)
    
    # Write GIS points as CSV (tabular format)
    write_csv(output_dir / "gis_points_clean.csv", point_rows)
    
    # Write GIS points as GeoJSON (spatial format with metadata)
    write_json(
        output_dir / "gis_points_clean.geojson",
        {
            "type": "FeatureCollection",  # GeoJSON FeatureCollection type
            "name": "kenya_gis_points_clean",  # Dataset name
            "metadata": {
                "processed_on": date.today().isoformat(),  # Processing date
                "source_folder": str(input_dir),  # Source location
                "record_count": len(clean_features),  # Number of features
            },
            "features": clean_features,  # The actual GIS features
        },
    )
    
    # Generate comprehensive validation report
    write_report(
        output_dir / "validation_report.txt",
        input_dir=input_dir,
        output_dir=output_dir,
        feature_count=len(clean_features),
        indicator_count=len(clean_indicators),
        denied_count=len(denied_rows),
        issues=indicator_issues + spatial_issues + completeness_issues,
    )

    # Print summary to console
    print(f"Processed {len(clean_features)} GIS feature(s).")
    print(f"Cleaned {len(clean_indicators)} indicator row(s).")
    print(f"Flagged {len(denied_rows)} missing/denied data row(s).")
    print(f"Outputs written to: {output_dir}")


def find_input_dir() -> Path:
    """
    Automatically locate the directory containing collected data.
    
    Searches EXPECTED_INPUT_DIRS for the GeoJSON file.
    
    Returns:
        Path to directory containing the GeoJSON file
        
    Raises:
        FileNotFoundError: If no GeoJSON file found in expected locations
    """
    for path in EXPECTED_INPUT_DIRS:
        # Check if the key GeoJSON file exists in this directory
        if (path / "kenya_gis_dataset.geojson").exists():
            return path  # Return first directory that has the file
    
    # If no directory found, raise descriptive error
    expected = ", ".join(str(path) for path in EXPECTED_INPUT_DIRS)
    raise FileNotFoundError(f"No collected GIS dataset found. Checked: {expected}")


def read_csv(path: Path) -> list[dict[str, str]]:
    """
    Read a CSV file and return as list of dictionaries.
    
    Args:
        path: Path to CSV file
        
    Returns:
        List of dictionaries, each representing a row
        Empty list if file doesn't exist (graceful handling)
    """
    if not path.exists():
        return []  # Return empty list if file is missing
    
    # Open with utf-8-sig to handle BOM (Byte Order Mark) from Excel
    with path.open("r", newline="", encoding="utf-8-sig") as file:
        # csv.DictReader maps first row (headers) to dictionary keys
        return list(csv.DictReader(file))


def read_json(path: Path) -> dict[str, Any]:
    """
    Read and parse a JSON file.
    
    Args:
        path: Path to JSON file
        
    Returns:
        Parsed JSON data as Python dictionary
    """
    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def clean_indicator_rows(rows: list[dict[str, str]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    """
    Clean and validate health indicator rows from WHO and World Bank data.
    
    Processes each indicator row, standardizes field names, handles missing values,
    and tracks API errors.
    
    Args:
        rows: List of raw indicator rows as dictionaries
        
    Returns:
        Tuple of:
        - clean_rows: Validated and cleaned indicator rows
        - denied_rows: Rows with missing values or API errors
        - issues: Human-readable issue descriptions
    """
    clean_rows: list[dict[str, Any]] = []
    denied_rows: list[dict[str, Any]] = []
    issues: list[str] = []

    for row in rows:
        #Extract and clean fields
        indicator_code = clean_text(row.get("indicator_code", ""))
        source = clean_text(row.get("source", ""))
        indicator_name = clean_text(row.get("indicator_name", ""))
        value = to_number(row.get("value"))  # Convert to numeric if possible
        year = clean_text(row.get("year", ""))
        notes = clean_text(row.get("notes", ""))

        #Build cleaned row with standardized fields
        clean_row = {
            "source": source,
            "country": clean_text(row.get("country", "Kenya")),  # Default to Kenya
            "indicator_code": indicator_code,
            "indicator_key": make_indicator_key(source, indicator_code),  # Standardized key
            "indicator_name": indicator_name,
            "year": year,
            "value": value,
            "unit": clean_text(row.get("unit", "")),
            "notes": notes,
        }

        #Handle missing values
        if value is None:
            # Create a copy with problem description
            denied_row = dict(clean_row)
            denied_row["problem"] = "missing_value"
            denied_rows.append(denied_row)
            issues.append(f"Missing value for {source}:{indicator_code}. Notes: {notes or 'none'}")

        #Handle API errors
        # Check if notes indicate API connectivity issues
        if "HTTP " in notes or "Could not connect" in notes:
            denied_row = dict(clean_row)
            denied_row["problem"] = "api_denied_or_unavailable"
            denied_rows.append(denied_row)
            issues.append(f"API denied/unavailable for {source}:{indicator_code}. Notes: {notes}")

        # Always include the row (even if denied) for completeness
        clean_rows.append(clean_row)

    # Remove duplicate denied rows to avoid clutter
    return clean_rows, deduplicate_rows(denied_rows), issues


def clean_geojson_features(geojson: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    """
    Clean and validate GeoJSON features from the GIS dataset.
    
    Validates:
    - Geometry type is "Point"
    - Coordinates have valid latitude/longitude
    - County names are standardized
    - All numeric fields are within acceptable ranges
    
    Args:
        geojson: Raw GeoJSON dictionary
        
    Returns:
        Tuple of:
        - clean_features: Validated GeoJSON features
        - point_rows: Tabular version of features (for CSV)
        - issues: Validation issues found
    """
    clean_features: list[dict[str, Any]] = []
    point_rows: list[dict[str, Any]] = []
    issues: list[str] = []
    seen_counties: set[str] = set()  # Track duplicates

    # Iterate through features with index for error reporting
    for index, feature in enumerate(geojson.get("features", []), start=1):
        geometry = feature.get("geometry") or {}
        properties = feature.get("properties") or {}
        coordinates = geometry.get("coordinates") or []

        #Validate geometry
        # Must be a Point with at least longitude and latitude
        if geometry.get("type") != "Point" or len(coordinates) < 2:
            issues.append(f"Feature {index} is not a valid Point geometry.")
            continue  # Skip invalid features

        # Extract and validate coordinates
        longitude = to_number(coordinates[0])
        latitude = to_number(coordinates[1])
        
        # Clean and standardize county name
        # Try 'county' field first, fallback to 'name', then use index
        county = clean_county_name(
            properties.get("county") or 
            properties.get("name") or 
            f"unknown_{index}"
        )

        # Detect duplicate county names
        if county in seen_counties:
            issues.append(f"Duplicate county/location detected: {county}")
        seen_counties.add(county)

        # Clean properties
        clean_properties = clean_properties_for_gis(properties)
        clean_properties["county"] = county
        clean_properties["name"] = clean_text(properties.get("name") or county)
        clean_properties["longitude"] = longitude
        clean_properties["latitude"] = latitude

        #Validate numeric ranges
        feature_issues = validate_numeric_ranges(
            clean_properties, 
            f"Feature {index} ({county})"
        )
        issues.extend(feature_issues)

        #Build clean feature
        clean_feature = {
            "type": "Feature",  # GeoJSON Feature type
            "geometry": {
                "type": "Point",  # Geographic type
                "coordinates": [longitude, latitude]  # [lng, lat] order
            },
            "properties": clean_properties,
        }
        clean_features.append(clean_feature)
        
        # Also add to tabular format for CSV output
        point_rows.append(clean_properties)

    return clean_features, point_rows, issues


def clean_properties_for_gis(properties: dict[str, Any]) -> dict[str, Any]:
    """
    Clean and standardize GIS property fields.
    
    Maps indicator codes to readable names, standardizes text fields,
    and converts numeric fields.
    
    Args:
        properties: Raw properties dictionary from GeoJSON feature
        
    Returns:
        Cleaned properties with standardized keys and values
    """
    clean_properties: dict[str, Any] = {}
    
    for key, value in properties.items():
        # Map known indicator codes to standardized names
        clean_key = INDICATOR_NAME_MAP.get(key, normalize_key(key))
        
        # Handle specific field types
        if clean_key in {"county", "name"}:
            # Text fields: clean whitespace
            clean_properties[clean_key] = clean_text(value)
        elif clean_key.endswith("_date"):
            # Date fields: keep as text (will be validated later)
            clean_properties[clean_key] = clean_text(value)
        else:
            # Numeric or other fields: try to convert to number, keep as text if fails
            number = to_number(value)
            clean_properties[clean_key] = number if number is not None else clean_text(value)
    
    return clean_properties


def validate_required_fields(features: list[dict[str, Any]]) -> list[str]:
    """
    Check that all required fields exist in each feature.
    
    Required fields include:
    - Geographic: county, latitude, longitude
    - Climate: temperature, precipitation, humidity
    - Health: malaria incidence
    - Population: total population, population density
    
    Args:
        features: List of cleaned GeoJSON features
        
    Returns:
        List of issues found
    """
    issues: list[str] = []
    required = [
        "county",  # County name
        "latitude",  # Geographic coordinate
        "longitude",  # Geographic coordinate
        "t2m_mean",  # Mean temperature
        "prectotcorr_mean",  # Mean precipitation
        "rh2m_mean",  # Mean relative humidity
        "malaria_incidence_per_1000_at_risk",  # Health indicator
        "population_total",  # Total population
        "population_density_per_sq_km",  # Population density
    ]
    
    for feature in features:
        properties = feature["properties"]
        county = properties.get("county", "unknown")
        
        for field in required:
            # Check if field is missing or empty
            if properties.get(field) in ("", None):
                issues.append(f"{county} is missing required field: {field}")
    
    return issues


def validate_numeric_ranges(properties: dict[str, Any], label: str) -> list[str]:
    """
    Validate numeric fields against expected ranges.
    
    Checks each numeric field against the ranges defined in NUMERIC_RANGES.
    
    Args:
        properties: Feature properties to validate
        label: Human-readable label for error messages
        
    Returns:
        List of validation issues
    """
    issues: list[str] = []
    
    for field, limits in NUMERIC_RANGES.items():
        value = properties.get(field)
        
        # Skip missing or empty values (they're handled elsewhere)
        if value in ("", None):
            continue
        
        minimum, maximum = limits
        
        # Check value type
        if not isinstance(value, (int, float)):
            issues.append(f"{label}: {field} should be numeric but is {value!r}")
        # Check value range
        elif value < minimum or value > maximum:
            issues.append(
                f"{label}: {field}={value} is outside expected range {minimum} to {maximum}"
            )
    
    return issues


def write_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    """
    Write a list of dictionaries to a CSV file.
    
    Automatically determines fieldnames from the first row.
    Handles empty rows gracefully.
    
    Args:
        path: Output file path
        rows: List of dictionaries to write
    """
    # Ensure directory exists
    path.parent.mkdir(parents=True, exist_ok=True)
    
    # If no rows, write empty file
    if not rows:
        path.write_text("", encoding="utf-8")
        return

    # Collect all unique field names from all rows
    fieldnames: list[str] = []
    for row in rows:
        for key in row:
            if key not in fieldnames:
                fieldnames.append(key)

    # Write CSV with standard formatting
    with path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()  # Write column headers
        writer.writerows(rows)  # Write data rows


def write_json(path: Path, data: dict[str, Any]) -> None:
    """
    Write a dictionary to a JSON file with pretty formatting.
    
    Args:
        path: Output file path
        data: Dictionary to serialize to JSON
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    # Use indent=2 for human-readable formatting
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def write_report(
    path: Path,
    input_dir: Path,
    output_dir: Path,
    feature_count: int,
    indicator_count: int,
    denied_count: int,
    issues: list[str],
) -> None:
    """
    Generate a comprehensive validation report.
    
    Includes:
    - Processing metadata
    - Counts of features, indicators, denied rows
    - All validation issues found
    - Recommended next actions
    
    Args:
        path: Output report file path
        input_dir: Source directory
        output_dir: Output directory
        feature_count: Number of GIS features processed
        indicator_count: Number of indicator rows cleaned
        denied_count: Number of denied/missing rows
        issues: List of validation issues
    """
    # Determine overall status
    status = "PASS" if not issues else "REVIEW_NEEDED"
    
    # Build report lines
    lines = [
        "Kenya GIS Data Validation Report",
        "================================",
        f"Status: {status}",
        f"Processed on: {date.today().isoformat()}",
        f"Input folder: {input_dir}",
        f"Output folder: {output_dir}",
        "",
        f"GIS features: {feature_count}",
        f"Indicator rows: {indicator_count}",
        f"Missing/denied data rows: {denied_count}",
        "",
        "Issues",
        "------",
    ]
    
    # Add issues or success message
    if issues:
        lines.extend(f"- {issue}" for issue in issues)
    else:
        lines.append("- No validation issues found.")

    # Add recommended next actions
    lines.extend(
        [
            "",
            "Next actions",
            "------------",
            "- Fill missing World Bank values in backend/data/manual/world_bank_indicators.csv.",
            "- Re-run data collection if you need all 47 counties instead of a --max-locations test sample.",
            "- Add county-level disease cases before building choropleth or incidence maps.",
        ]
    )
    
    # Write report to file
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def clean_text(value: Any) -> str:
    """
    Clean text by removing extra whitespace.
    
    Args:
        value: Any value (will be converted to string)
        
    Returns:
        Cleaned string with normalized whitespace
    """
    if value is None:
        return ""
    # Replace multiple whitespace with single space, strip leading/trailing
    return re.sub(r"\s+", " ", str(value)).strip()


def clean_county_name(value: Any) -> str:
    """
    Standardize county names to consistent format.
    
    Args:
        value: Raw county name
        
    Returns:
        Standardized county name with proper capitalization
    """
    text = clean_text(value)
    # Convert to Title Case, except special case for Nairobi
    return text.title().replace("Nairobi City", "Nairobi")


def normalize_key(value: str) -> str:
    """
    Convert a string to a standardized variable name.
    
    Args:
        value: Raw string to normalize
        
    Returns:
        Lowercase string with non-alphanumeric characters replaced by underscores
    """
    # Replace non-alphanumeric with underscores, strip underscores, lowercase
    text = re.sub(r"[^0-9A-Za-z]+", "_", value).strip("_").lower()
    return text or "unknown_field"  # Fallback for empty strings


def make_indicator_key(source: str, indicator_code: str) -> str:
    """
    Create a standardized indicator key from source and code.
    
    Uses INDICATOR_NAME_MAP for known indicators, otherwise normalizes.
    
    Args:
        source: Data source (e.g., "who_gho", "world_bank")
        indicator_code: Original indicator code
        
    Returns:
        Standardized indicator key
    """
    raw_key = f"{source}:{indicator_code}"  # e.g., "who_gho:MDG_0000000029"
    
    # If we have a mapping, use the mapped name
    # Otherwise, normalize the raw key
    return INDICATOR_NAME_MAP.get(raw_key, normalize_key(raw_key))


def to_number(value: Any) -> int | float | None:
    """
    Convert a value to a number if possible.
    
    Handles:
    - Already numeric values
    - Strings with commas (e.g., "1,234.56")
    - Strings with whitespace
    
    Args:
        value: Value to convert
        
    Returns:
        int, float, or None if conversion fails
    """
    # Handle None or empty strings
    if value in ("", None):
        return None
    
    # Already numeric
    if isinstance(value, (int, float)):
        return value
    
    # Try to convert string to number
    text = str(value).strip().replace(",", "")  # Remove commas
    try:
        number = float(text)  # Convert to float first
    except ValueError:
        return None  # Not a number
    
    # Return int if whole number, otherwise float
    return int(number) if number.is_integer() else number


def deduplicate_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Remove duplicate rows based on source, indicator_code, and problem.
    
    Used to prevent duplicate entries in the denied data file.
    
    Args:
        rows: List of dictionaries to deduplicate
        
    Returns:
        List with duplicates removed
    """
    seen: set[tuple[Any, ...]] = set()  # Track seen keys
    unique_rows = []
    
    for row in rows:
        # Create unique key from source, indicator code, and problem
        key = (row.get("source"), row.get("indicator_code"), row.get("problem"))
        
        if key not in seen:
            seen.add(key)  # Mark as seen
            unique_rows.append(row)  # Keep this row
    
    return unique_rows


# Standard Python idiom: Run main only if this file is executed directly
# Prevents the script from running if imported as a module
if __name__ == "__main__":
    main()