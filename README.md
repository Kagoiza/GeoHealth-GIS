# GeoHealth Kenya

A GIS-based public health surveillance web application for tracking Malaria, TB, and HIV across Kenya's 47 counties, built for three distinct user roles: **Public Health Official**, **Epidemiologist**, and **Policy Maker**.

The system combines interactive county-level mapping, disease case reporting, hotspot risk analysis, and exportable policy briefs — all served from a dependency-free Python backend.

## Features

- **Role-based dashboards** — separate interfaces for reporting cases, analyzing epidemiological risk, and generating policy recommendations
- **Interactive GIS mapping** — Leaflet-based choropleth maps of Kenya's county boundaries, colored by disease intensity, risk score, or hotspot severity
- **Disease case reporting & auto-alerting** — officials log suspected/confirmed cases, which feed automatic alert generation
- **Risk scoring** — the epidemiologist dashboard blends environmental/climate signals with reported case data to compute county risk scores
- **Data visualization** — trend and comparison charts rendered natively with the Canvas 2D API
- **PDF/PNG export** — policy makers can export maps and briefs client-side via `html2canvas` and `jsPDF`
- **Authentication** — email/password signup and signin with hashed passwords and token-based sessions

## Tech Stack

| Layer      | Technology |
|------------|------------|
| Frontend   | Vanilla JavaScript, HTML, CSS, [Leaflet](https://leafletjs.com/) for maps, Canvas 2D API for charts |
| Backend    | Python standard library only — `http.server` (`BaseHTTPRequestHandler` + `ThreadingHTTPServer`), no framework |
| Database   | SQLite |
| Data pipeline | Python scripts pulling from NASA POWER, WHO GHO, and World Bank APIs |
| Export     | `html2canvas` + `jsPDF` (client-side) |

No `npm`, no `pip install` — the entire backend runs on Python's standard library.

## Project Structure

```
GIS Project/
├── backend/
│   ├── app.py                  # Single entry point — HTTP server, routing, auth, API
│   ├── database/
│   │   ├── database.db         # SQLite database
│   │   └── schema.sql          # Table definitions
│   ├── scripts/
│   │   ├── data_collection.py  # Pulls data from NASA POWER, WHO GHO, World Bank
│   │   └── data_cleaning.py    # Cleans/validates collected data
│   └── data/                   # Raw, processed, and manually-sourced datasets
├── frontend/
│   ├── signin.html / signup.html
│   ├── public_health_off.html  # Public Health Official dashboard
│   ├── epidemiologist.html     # Epidemiologist dashboard
│   ├── decision_maker.html     # Policy Maker dashboard
│   ├── js/
│   │   ├── dashboard.js        # Public Health Official logic
│   │   ├── epidemiologist.js   # Risk scoring & hotspot analysis
│   │   ├── decision__maker.js  # Policy briefs, choropleths, PDF/PNG export
│   │   ├── signin.js / signup.js
│   │   └── app.js              # Not linked to any HTML page (legacy/orphaned)
│   ├── css/
│   └── data/kenya_counties.geojson  # Kenya county boundary polygons
└── CHANGES.md
```

## Getting Started

**Requirements:** Python 3.9+. No other dependencies.

```bash
git clone <your-repo-url>
cd "GIS Project"
python backend/app.py
```

The server starts at `http://127.0.0.1:8000` and serves the frontend directly — visit that URL to reach the sign-in page.

## API Overview

| Endpoint | Method | Description |
|---|---|---|
| `/api/gis-points` | GET | Cleaned GIS point data (GeoJSON) |
| `/api/indicators` | GET | Health indicators (CSV) |
| `/api/missing-data` | GET | Data quality report (CSV) |
| `/api/validation-report` | GET | Validation summary (text) |
| `/api/users` | GET | List users (no passwords) |
| `/api/auth/signup` | POST | Create account |
| `/api/auth/signin` | POST | Authenticate, returns session token |
| `/api/auth/verify` | POST | Validate a session token |
| `/api/auth/signout` | GET | Invalidate a session token |

## Database Schema

Core tables: `users`, `disease_case`, `disease`, `alert`, `hotspot_report`, `health_facilities`, `gis_location`, `sessions`. Disease names are stored as plain text on `disease_case` and `hotspot_report` rather than as foreign keys to `disease`.

## Data Pipeline

`data_collection.py` pulls climate, health, and socioeconomic indicators from NASA POWER, WHO GHO, and World Bank APIs → `data_cleaning.py` validates and normalizes the data → cleaned outputs are served through `app.py`'s static data endpoints and consumed by the frontend dashboards.

## Notes

- `frontend/js/app.js` is not referenced by any current HTML page.
- All charts are drawn with the raw Canvas 2D API — no charting library is used.
- See `CHANGES.md` for a log of recent fixes and feature additions.
