// BASE URL CONFIGURATION
// Store the base URL of the backend running locally via file:// or Python server, uses localhost:8000 ;
const API_BASE = getApiBase(); //function call

// Endpoint URLs for fetching different data types from the backend
const DATA_URL = `${API_BASE}/api/gis-points`;        // Main GIS data with county metrics
const REPORT_URL = `${API_BASE}/api/validation-report`; // Data validation status
const MISSING_URL = `${API_BASE}/api/missing-data`;    // Missing data report


// LAYER CONFIGURATION - Various geographic datasets stacked on a map
// Defines the four visualization layers available in the dashboard.
// Each layer has a human-readable label, title, and a 3-color scale for mapping low/medium/high values.
const LAYERS = {
  disease: {
    label: "Disease occurrence",
    title: "Disease occurrence",
    colorScale: ["#d7eff4", "#6fbad1", "#03293a"], // Light blue to dark blue
  },
  hotspot: {
    label: "Disease hotspots",
    title: "Disease hotspot proxy",
    colorScale: ["#f6dccd", "#df8c5d", "#b74035"], // Light peach to dark red
  },
  population: {
    label: "Population affected",
    title: "Population affected",
    colorScale: ["#e4dff1", "#a88ccc", "#694a9f"], // Light purple to dark purple
  },
  environment: {
    label: "Environmental factors",
    title: "Environmental influence",
    colorScale: ["#dceee4", "#78b997", "#256b55"], // Light green to dark green
  },
};


// FIELD LABEL MAPPING
// Maps database field names to user-friendly display labels for consistent, readable metric names.

const FIELD_LABELS  = {
  malaria_incidence_per_1000_at_risk: "Malaria incidence per 1,000 at risk",
  tb_incidence_per_100k: "TB incidence per 100,000",
  hiv_prevalence_adults_15_49_percent: "HIV prevalence adults 15-49",
  t2m_mean: "Mean temperature",
  prectotcorr_mean: "Mean rainfall",
  rh2m_mean: "Mean humidity",
  population_density_per_sq_km: "Population density",
  population_total: "National population",
  urban_population_percent: "Urban population",
  basic_sanitation_percent: "Basic sanitation",
  basic_drinking_water_percent: "Basic drinking water",
  pm25_mean_annual_exposure: "PM2.5 exposure",
};


// KENYA GEOGRAPHIC OUTLINE
// Simplified polygon coordinates approximating Kenya's borders, draw the country outline on the map.
//Longitude, then latitude
const KENYA_OUTLINE = [
  [34.0, 4.5],
  [35.8, 4.9],
  [41.8, 3.9],
  [41.9, -1.1],
  [40.7, -2.1],
  [39.3, -4.7],
  [37.7, -3.3],
  [35.9, -2.7],
  [33.9, -1.0],
  [34.0, 1.0],
  [34.0, 4.5],
]; //11 by 2 array


// APPLICATION STATE AND EVENT HANDLING
// These variables track the current state of the dashboard
let features = [];                    // Array of county data features from GeoJSON.
let activeLayer = "disease";          // Currently active visualization layer
let activeDiseaseField = "malaria_incidence_per_1000_at_risk"; // Selected disease metric, type ie Malaria, TB, HIV
let selectedCounty = null;            // Currently selected county (for detail view)
let searchTerm = "";                 // Search filter for counties

// DOM element references for faster access
const mapSvg = document.querySelector("#kenyaMap"); // Find SVG whose ID is kenyaMap and store itt, used for drawing counties
const layerControls = document.querySelector("#layerControls");
const diseaseSelect = document.querySelector("#diseaseSelect");
const countySearch = document.querySelector("#countySearch");

// Initialize the application when DOM is ready
document.addEventListener("DOMContentLoaded", init); // When the event happens, run this code

// Function to determine the API base URL dynamically based on where the app is running.
// Returns localhost URL for file:// or local Python server, empty string otherwise.
// This ensures the app works both locally and when deployed.
function getApiBase() {
  const isFile = window.location.protocol === "file:";
  const isPythonServer = window.location.hostname === "127.0.0.1" && window.location.port === "8000";

  //Are we opening from a file or running from the python server?
  if (isFile || !isPythonServer) {
    return "http://127.0.0.1:8000";
  }
  return "";
}

// Main initialization function - called when the page loads.
// Sets up the UI controls, fetches data from the backend, processes the data, and renders the initial map view.
async function init() {
  // Build the layer selection buttons in the UI
  renderLayerControls();
  // Set up event listeners for user interactions
  attachEvents();

  //Load data from backend, process, update dashboard, display on the map, catch an error in case,
  try {
    // Fetch all required data from files in backend concurrently:
    //Promise.all executes multiple operations concurrently, waits for all of them to complete
    const [geojson, reportText, missingText] = await Promise.all([ //Promise reps a value that'll become available later
      fetchText(DATA_URL).then(JSON.parse),   // COUNTY DATA, Call a function that retrieves text from backend; Main county data as GeoJSON
      fetchText(REPORT_URL),                  // Validation report
      fetchText(MISSING_URL),                 // Missing data report
    ]);

    // Process the GeoJSON data: add computed scores to each feature
    //map() goes through arrayy of every feature(county) to create a new 'features array'
    features = geojson.features.map((feature) => ({ // Spread operator
      ...feature, //safely copy exising properties egg coordinates, geometry
      properties: {
        ...feature.properties,
        hotspot_score: calculateHotspotScore(feature.properties),
        environmental_score: calculateEnvironmentalScore(feature.properties),
      },
    }));

    // Update the dashboard status indicators
    document.querySelector("#dataStatus").textContent = "Data loaded";
    document.querySelector("#featureCount").textContent = String(features.length);
    document.querySelector("#validationStatus").textContent = parseValidationStatus(reportText);
    document.querySelector("#missingCount").textContent = countMissingRows(missingText);

    // Render the map with the loaded data
    updateMap();
  } catch (error) {
    // Handle errors gracefully - show error message on map
    document.querySelector("#dataStatus").textContent = "Data unavailable";
    showMapMessage(`Could not load processed data: ${error.message}. Start the server with: py backend/app.py`);
  }
}


// Sets up event listeners for all interactive UI elements.
// These handle user actions like changing layers, searching, and resetting.
function attachEvents() {
  // When user changes the disease metric dropdown, update the map
  //diseaseSelect - event source
  diseaseSelect.addEventListener("change", (event) => {
    activeDiseaseField = event.target.value;
    activeLayer = "disease";
    updateMap();
  });

  // When user types in the county search box, filter the map
  countySearch.addEventListener("input", (event) => {
    searchTerm = event.target.value.trim().toLowerCase();
    updateMap();
  });

  // Reset button clears selection and search
  document.querySelector("#resetSelection").addEventListener("click", () => {
    selectedCounty = null;
    countySearch.value = "";
    searchTerm = "";
    updateMap();
  });
}

// Create the layer selection buttons dynamically from the LAYERS config.
// Each button toggles the active visualization layer when clicked.
function renderLayerControls() {
  layerControls.innerHTML = "";
  Object.entries(LAYERS).forEach(([key, layer]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "layer-button";
    button.dataset.layer = key;
    button.innerHTML = `<span>${layer.label}</span>`;
    button.addEventListener("click", () => {
      activeLayer = key;
      updateMap(); // Re-render with new layer
    });
    layerControls.appendChild(button);
  });
}

// The main rendering function - called whenever the state changes.
// Updates all visual elements: map, legend, statistics, details, and hotspot list.
//Orchestrates the entire UI refresh.
function updateMap() {
  // Update active state of layer buttons
  document.querySelectorAll(".layer-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.layer === activeLayer);
  });

  // Update the layer title in the UI
  document.querySelector("#activeLayerTitle").textContent = LAYERS[activeLayer].title;

  // Prepare data for visualization
  const values = features.map((feature) => getLayerValue(feature.properties)).filter(isFiniteNumber);
  const domain = getDomain(values); // Data range for color mapping
  const projection = createProjection(features); // Map projection function

  // Clear and rebuild the map
  mapSvg.innerHTML = "";
  drawBaseMap(projection);
  drawCountyPoints(projection, domain);
  
  // Update all supporting UI elements
  renderLegend(domain);
  renderStats(values);
  renderDetails();
  renderHotspotList();
}

// FUNCTION: drawBaseMap
// Draws the static base map elements:
// - Grid lines (longitude/latitude reference)
// - Kenya outline polygon
// These elements provide geographic context for the data points.

function drawBaseMap(projection) {
  // Draw vertical grid lines (longitude)
  for (let lon = 34; lon <= 42; lon += 2) {
    const top = projection([lon, 4.8]);
    const bottom = projection([lon, -4.8]);
    mapSvg.appendChild(svgEl("line", {
      x1: top.x,
      y1: top.y,
      x2: bottom.x,
      y2: bottom.y,
      class: "grid-line",
    }));
  }

  // Draw horizontal grid lines (latitude)
  for (let lat = -4; lat <= 4; lat += 2) {
    const left = projection([33.8, lat]);
    const right = projection([42.0, lat]);
    mapSvg.appendChild(svgEl("line", {
      x1: left.x,
      y1: left.y,
      x2: right.x,
      y2: right.y,
      class: "grid-line",
    }));
  }

  // Draw Kenya's border outline
  const outlinePoints = KENYA_OUTLINE.map((point) => {
    const projected = projection(point);
    return `${projected.x},${projected.y}`;
  }).join(" ");
  mapSvg.appendChild(svgEl("polygon", {
    points: outlinePoints,
    class: "kenya-outline",
  }));
}

// Renders each county as a circle on the map.
// Features include:
// - Color based on data value (using the layer's color scale)
// - Size based on data value (larger = higher value)
// - Highlighting for selected counties and search matches
// - Interactive click/keyboard events for selection
function drawCountyPoints(projection, domain) {
  features.forEach((feature) => {
    const props = feature.properties;
    const projected = projection(feature.geometry.coordinates);
    const value = getLayerValue(props);
    const isMatch = !searchTerm || props.county.toLowerCase().includes(searchTerm);
    const isSelected = selectedCounty === props.county;
    const radius = getRadius(props, value);

    // Create the circle marker
    const circle = svgEl("circle", {
      cx: projected.x,
      cy: projected.y,
      r: isSelected ? radius + 4 : radius, // Enlarge selected county
      fill: getColor(value, domain, LAYERS[activeLayer].colorScale),
      class: `county-point${isMatch ? "" : " dimmed"}${isSelected ? " selected" : ""}`,
      tabindex: "0", // Make keyboard accessible
    });

    // Click handler - select a county
    circle.addEventListener("click", () => {
      selectedCounty = props.county;
      updateMap();
    });
    
    // Keyboard handler for accessibility
    circle.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        selectedCounty = props.county;
        updateMap();
      }
    });

    // Tooltip with county name and value
    circle.appendChild(svgEl("title", {}, `${props.county}: ${formatLayerValue(value)}`));
    mapSvg.appendChild(circle);

    // Add county labels for selected counties or when there are few counties
    if (isSelected || (isMatch && features.length <= 50 && radius > 9)) {
      mapSvg.appendChild(svgEl("text", {
        x: projected.x + radius + 5,
        y: projected.y + 4,
        class: "county-label",
      }, props.county));
    }
  });
}


// Create a color legend showing the low, medium, and high ranges
// for the currently active layer's color scale.
function renderLegend(domain) {
  const [low, high] = domain;
  const scale = LAYERS[activeLayer].colorScale;
  document.querySelector("#legend").innerHTML = [
    legendItem(scale[0], `Low ${formatLayerValue(low)}`),
    legendItem(scale[1], "Medium"),
    legendItem(scale[2], `High ${formatLayerValue(high)}`),
  ].join("");
}

// Helper function to create a single legend item
function legendItem(color, label) {
  return `<span class="legend-item"><span class="legend-swatch" style="background:${color}"></span>${label}</span>`;
}


// Updates the statistics panel with:
// - Highest county (for the active layer)
// - Average value across all counties
// - Climate period from the data

function renderStats(values) {
  const ranked = [...features].sort((a, b) => getLayerValue(b.properties) - getLayerValue(a.properties));
  const top = ranked[0]?.properties;
  const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const first = features[0]?.properties;

  document.querySelector("#highestCounty").textContent = top ? top.county : "-";
  document.querySelector("#averageValue").textContent = formatLayerValue(average);
  document.querySelector("#climatePeriod").textContent = first ? `${first.climate_start_date} to ${first.climate_end_date}` : "-";
}


// Displays detailed metrics for the selected county (or the top county if none selected).
// Shows key health, environmental, and demographic indicators
// in a card-based layout.
function renderDetails() {
  // Find selected county or fall back to highest-ranked county
  const selected = features.find((feature) => feature.properties.county === selectedCounty)?.properties;
  const props = selected || [...features].sort((a, b) => getLayerValue(b.properties) - getLayerValue(a.properties))[0]?.properties;

  if (!props) {
    return;
  }

  // Update county name and context text
  document.querySelector("#selectedCounty").textContent = props.county;
  document.querySelector("#selectedSummary").textContent = selected
    ? `Selected county for ${LAYERS[activeLayer].label.toLowerCase()}.`
    : `Showing the highest county for the active layer.`;

  // Define which metrics to display in the detail cards
  const metrics = [
    [FIELD_LABELS[activeDiseaseField], props[activeDiseaseField]],
    ["Hotspot score", props.hotspot_score],
    [FIELD_LABELS.population_density_per_sq_km, props.population_density_per_sq_km],
    [FIELD_LABELS.t2m_mean, `${props.t2m_mean} C`],
    [FIELD_LABELS.prectotcorr_mean, `${props.prectotcorr_mean} mm/day`],
    [FIELD_LABELS.rh2m_mean, `${props.rh2m_mean}%`],
    [FIELD_LABELS.basic_sanitation_percent, `${props.basic_sanitation_percent}%`],
    [FIELD_LABELS.basic_drinking_water_percent, `${props.basic_drinking_water_percent}%`],
  ];

  // Render metrics as cards
  document.querySelector("#detailMetrics").innerHTML = metrics.map(([label, value]) => `
    <div class="detail-card">
      <strong>${formatValue(value)}</strong>
      <small>${label}</small>
    </div>
  `).join("");
}

// Displays the top 10 counties ranked by hotspot score.
// Each row shows the rank, county name, environmental indicators,
// and hotspot score. Clicking a row selects that county.
function renderHotspotList() {
  const rows = [...features]
    .sort((a, b) => b.properties.hotspot_score - a.properties.hotspot_score)
    .slice(0, 10);

  document.querySelector("#hotspotList").innerHTML = rows.map((feature, index) => {
    const props = feature.properties;
    const activeClass = props.county === selectedCounty ? " active" : "";
    return `
      <button type="button" class="hotspot-row${activeClass}" data-county="${props.county}">
        <span>${index + 1}</span>
        <span><strong>${props.county}</strong><small>Rain ${props.prectotcorr_mean} mm/day, humidity ${props.rh2m_mean}%</small></span>
        <strong>${Math.round(props.hotspot_score)}</strong>
      </button>
    `;
  }).join("");

  // Add click handlers to each hotspot row
  document.querySelectorAll(".hotspot-row").forEach((button) => {
    button.addEventListener("click", () => {
      selectedCounty = button.dataset.county;
      updateMap();
    });
  });
}


// Extracts the appropriate value from county properties based on
// the currently active layer. This abstracts the logic of which
// data field to use for each visualization mode.
function getLayerValue(props) {
  if (activeLayer === "disease") {
    return props[activeDiseaseField];
  }
  if (activeLayer === "hotspot") {
    return props.hotspot_score;
  }
  if (activeLayer === "population") {
    return props.population_density_per_sq_km;
  }
  return props.environmental_score;
}


// Determines the radius of the circle marker based on the data value.
// Different layers use different scaling strategies for better visualization.
function getRadius(props, value) {
  if (activeLayer === "population") {
    return scaleValue(props.population_density_per_sq_km, getDomain(features.map((f) => f.properties.population_density_per_sq_km)), 7, 23);
  }
  if (activeLayer === "hotspot") {
    return scaleValue(value, [0, 100], 8, 24);
  }
  return scaleValue(value, getDomain(features.map((f) => getLayerValue(f.properties))), 8, 20);
}


// SCORE CALCULATION FUNCTIONS
// Compute composite scores from raw indicators.
// Generate the "hotspot" and "environmental" layers.



// Computes a disease hotspot score (0-100) based on multiple risk factors:
// - Rainfall (24% weight): More rain = higher malaria risk
// - Humidity (20% weight): Higher humidity = better vector survival
// - Temperature suitability (18% weight): Optimal temperature for disease spread
// - Sanitation risk (14% weight): Poor sanitation = higher disease risk
// - Water risk (12% weight): Poor water access = higher disease risk
// - Malaria context (12% weight): Historical malaria burden
// Higher scores indicate higher hotspot potential.
function calculateHotspotScore(props) {
  const rainfall = normalize(props.prectotcorr_mean, 0, 12);
  const humidity = normalize(props.rh2m_mean, 45, 95);
  const tempSuitability = 1 - Math.min(Math.abs((props.t2m_mean || 0) - 24) / 14, 1);
  const sanitationRisk = 1 - normalize(props.basic_sanitation_percent, 0, 100);
  const waterRisk = 1 - normalize(props.basic_drinking_water_percent, 0, 100);
  const malariaContext = normalize(props.malaria_incidence_per_1000_at_risk, 0, 150);
  return round((rainfall * 0.24 + humidity * 0.2 + tempSuitability * 0.18 + sanitationRisk * 0.14 + waterRisk * 0.12 + malariaContext * 0.12) * 100, 1);
}


// Computes an environmental influence score (0-100) based on:
// - Rainfall (30% weight): Higher rainfall = more mosquito breeding sites
// - Humidity (30% weight): Higher humidity = longer mosquito survival
// - Temperature (25% weight): Warmer temperatures = faster disease transmission
// - PM2.5 (15% weight): Air pollution as an environmental stressor

function calculateEnvironmentalScore(props) {
  const rainfall = normalize(props.prectotcorr_mean, 0, 12);
  const humidity = normalize(props.rh2m_mean, 45, 95);
  const temp = normalize(props.t2m_mean, 14, 31);
  const pm25 = normalize(props.pm25_mean_annual_exposure, 0, 60);
  return round((rainfall * 0.3 + humidity * 0.3 + temp * 0.25 + pm25 * 0.15) * 100, 1);
}


// MAP PROJECTION FUNCTION
// Creates a projection function that converts geographic coordinates
// (longitude, latitude) to pixel coordinates on the SVG map.
// Uses a simple cylindrical projection with automatic bounds detection.
function createProjection(items) {
  // Find the geographic bounds of all data points and the Kenya outline
  const coords = items.map((feature) => feature.geometry.coordinates);
  const lons = coords.map((coord) => coord[0]).concat(KENYA_OUTLINE.map((coord) => coord[0]));
  const lats = coords.map((coord) => coord[1]).concat(KENYA_OUTLINE.map((coord) => coord[1]));
  const bounds = {
    minLon: Math.min(...lons) - 0.35,
    maxLon: Math.max(...lons) + 0.35,
    minLat: Math.min(...lats) - 0.35,
    maxLat: Math.max(...lats) + 0.35,
  };

  // Calculate scaling factors to fit the data within the SVG dimensions
  const width = 820;
  const height = 760;
  const padding = 58;
  const xScale = (width - padding * 2) / (bounds.maxLon - bounds.minLon);
  const yScale = (height - padding * 2) / (bounds.maxLat - bounds.minLat);
  const scale = Math.min(xScale, yScale);
  const xOffset = (width - (bounds.maxLon - bounds.minLon) * scale) / 2;
  const yOffset = (height - (bounds.maxLat - bounds.minLat) * scale) / 2;

  // Return the projection function (inverts y-axis because SVG y increases downward)
  return ([lon, lat]) => ({
    x: xOffset + (lon - bounds.minLon) * scale,
    y: height - (yOffset + (lat - bounds.minLat) * scale),
  });
}

// COLOR AND SCALING UTILITIES
// Maps a data value to one of three colors based on its position
// within the data range (low, medium, high).

function getColor(value, domain, scale) {
  const ratio = normalize(value, domain[0], domain[1]);
  if (ratio < 0.34) return scale[0];
  if (ratio < 0.67) return scale[1];
  return scale[2];
}


// FUNCTION: scaleValue
// Maps a data value to a numeric range [min, max] based on the data domain.
// Used to scale marker sizes proportionally.
function scaleValue(value, domain, min, max) {
  return min + normalize(value, domain[0], domain[1]) * (max - min);
}

// FUNCTION: getDomain
// Determines the minimum and maximum values from an array of numbers.
// Handles edge cases where all values are equal.

function getDomain(values) {
  if (!values.length) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? [min - 1, max + 1] : [min, max];
}

// FUNCTION: normalize
// Normalizes a value to a 0-1 range based on a specified min-max.
// Clamps values outside the range to 0 or 1.

function normalize(value, min, max) {
  if (!isFiniteNumber(value) || max === min) return 0;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}


// DATA PARSING UTILITIES
// FUNCTION: parseValidationStatus
// Extracts the status from a validation report text.
// Example: "Status: VALID" → "VALID"
function parseValidationStatus(text) {
  const match = text.match(/Status:\s*([A-Z_]+)/);
  return match ? match[1].replace("_", " ") : "UNKNOWN";
}


// FUNCTION: countMissingRows
// Counts the number of rows in a CSV text (excluding header).
// Used to determine how many counties have missing data.

function countMissingRows(csvText) {
  const lines = csvText.trim().split(/\r?\n/).filter(Boolean);
  return Math.max(0, lines.length - 1);
}


// HTTP HELPER



// FUNCTION: fetchText
// Fetches data from a URL and returns it as text.
// Includes error handling and no-cache directive to ensure fresh data.
async function fetchText(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return response.text();
}

// FUNCTION: svgEl
// Creates an SVG element with specified attributes and optional text content.
// Uses the correct SVG namespace for proper rendering.
function svgEl(name, attrs = {}, text = "") {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  Object.entries(attrs).forEach(([key, value]) => {
    element.setAttribute(key, value);
  });
  if (text) {
    element.textContent = text;
  }
  return element;
}


// UI HELPER FUNCTIONS



// Displays an error or informational message on the map SVG.
// Used when data fails to load.
function showMapMessage(message) {
  mapSvg.innerHTML = "";
  mapSvg.appendChild(svgEl("text", {
    x: 60,
    y: 90,
    fill: "#18211d",
    "font-size": "18",
  }, message));
}

// FORMATTING UTILITIES


// Formats a value based on the active layer type.
// Hotspot and environment scores are shown as whole numbers.
// Other values use the generic formatValue function.
function formatLayerValue(value) {
  if (!isFiniteNumber(value)) return "-";
  if (activeLayer === "hotspot" || activeLayer === "environment") return `${Math.round(value)}`;
  return formatValue(value);
}

// FUNCTION: formatValue
// Generic value formatter that handles:
// - Null/undefined/empty values → "-"
// - Large numbers → locale string with commas
// - Integers → as-is
// - Decimals → one decimal place

function formatValue(value) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "number") {
    if (Math.abs(value) >= 1000000) return value.toLocaleString();
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }
  return String(value);
}



// VALIDATION UTILITIES



// Checks if a value is a valid finite number.
// Used to filter out invalid data points.
function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}


// Rounds a number to a specified number of decimal places.
function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}