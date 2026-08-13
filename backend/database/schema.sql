CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    registration_number TEXT NOT NULL UNIQUE,
    institution TEXT NOT NULL,
    county TEXT NOT NULL,
    role TEXT NOT NULL CHECK (
        role IN (
            'public_health_official',
            'epidemiologist',
            'policy_maker'
        )
    ),
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    last_login TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS disease_case (
    case_id INTEGER PRIMARY KEY AUTOINCREMENT,
    disease_name TEXT NOT NULL,
    patient_age INTEGER,
    patient_gender TEXT,
    county TEXT NOT NULL,
    sub_county TEXT,
    latitude REAL,
    longitude REAL,
    date_reported TEXT NOT NULL,
    status TEXT CHECK (
        status IN ('suspected', 'confirmed', 'recovered', 'deceased')
    ),
    reported_by INTEGER,
    FOREIGN KEY (reported_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS health_facilities (
    facility_id INTEGER PRIMARY KEY AUTOINCREMENT,
    facility_name TEXT NOT NULL,
    facility_type TEXT,
    county TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    contact_phone TEXT
);

CREATE TABLE IF NOT EXISTS disease (
    disease_id INTEGER PRIMARY KEY AUTOINCREMENT,
    disease_name TEXT NOT NULL UNIQUE,
    description TEXT,
    symptoms TEXT
);

CREATE TABLE IF NOT EXISTS alert (
    alert_id INTEGER PRIMARY KEY AUTOINCREMENT,
    disease_id INTEGER NOT NULL,
    county TEXT NOT NULL,
    alert_level TEXT CHECK (
        alert_level IN ('low', 'medium', 'high', 'critical')
    ),
    message TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (disease_id) REFERENCES disease(disease_id)
);

CREATE TABLE IF NOT EXISTS hotspot_report (
    hotspot_id INTEGER PRIMARY KEY AUTOINCREMENT,
    disease_name TEXT NOT NULL,
    county TEXT NOT NULL,
    risk_score REAL NOT NULL,
    case_count INTEGER NOT NULL DEFAULT 0,
    alert_count INTEGER NOT NULL DEFAULT 0,
    trend_signal TEXT,
    analysis TEXT NOT NULL,
    submitted_by INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (submitted_by) REFERENCES users(id)
);


CREATE TABLE IF NOT EXISTS gis_location (
    location_id INTEGER PRIMARY KEY AUTOINCREMENT,
    county TEXT NOT NULL,
    sub_county TEXT,
    ward TEXT,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
);
