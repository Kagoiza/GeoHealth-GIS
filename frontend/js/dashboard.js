// API ENDPOINTS - Backend communication URLs
// ============================================================
const API_BASE = getApiBase();  // Dynamically resolves to localhost:8000 or relative path
const DATA_URL = `${API_BASE}/api/gis-points`;  // County GIS data with health/environmental metrics
const REPORT_URL = `${API_BASE}/api/validation-report`;  // Data validation status
const INDICATORS_URL = `${API_BASE}/api/indicators`;  // CSV of health indicators
const DATABASE_SUMMARY_URL = `${API_BASE}/api/database-summary`;  // SQLite summary stats
const CASE_REPORT_URL = `${API_BASE}/api/disease-cases`;
const OUTBREAK_REPORT_URL = `${API_BASE}/api/outbreak-alerts`;
const COUNTY_BOUNDARIES_URL = "data/kenya_counties.geojson";  // Real county polygon boundaries (47 counties)

// DISEASE CONFIGURATION - Defines the three diseases tracked

const DISEASES = {
  malaria_incidence_per_1000_at_risk: {
    label: "Malaria",
    unit: "per 1,000 at risk",
    color: "#246b91",  // Dark blue - primary color for malaria
    context: "Rainfall, humidity, temperature suitability and water access are weighted into the county intensity estimate.",
  },
  tb_incidence_per_100k: {
    label: "Tuberculosis",
    unit: "per 100,000",
    color: "#b74035",  // Dark red - primary color for TB
    context: "Humidity, urban pressure and PM2.5 exposure are weighted into the county intensity estimate.",
  },
  hiv_prevalence_adults_15_49_percent: {
    label: "HIV",
    unit: "%",
    color: "#694a9f",  // Dark purple - primary color for HIV
    context: "Urban pressure, population exposure and water/sanitation access are weighted into the county intensity estimate.",
  },
};

const KENYA_OUTLINE = [
  [4.5, 34.0],
  [4.9, 35.8],
  [3.9, 41.8],
  [-1.1, 41.9],
  [-2.1, 40.7],
  [-4.7, 39.3],
  [-3.3, 37.7],
  [-2.7, 35.9],
  [-1.0, 33.9],
  [1.0, 34.0],
  [4.5, 34.0],
];


// APPLICATION STATE

let map;  // Leaflet map instance
let heatLayer;  // Heatmap layer (kernel density estimation)
let clusterLayer;  // Marker cluster layer for grouped county points
let intensityLayer;  // County choropleth (real polygon boundaries, filled by intensity)
let boundaryLayer;  // National boundary reference overlay
let countyBoundaries = null;  // Raw GeoJSON of the 47 county polygons, keyed by "county" property
let countyFeatures = [];  // GeoJSON features for all counties
let selectedCounty = null;  // Currently selected county name
let validationReportText = "";  // Raw validation report text
let indicatorsCsvText = "";  // Raw indicators CSV
let databaseSummary = null;  // Parsed database summary JSON

// Initialize when DOM is ready
document.addEventListener("DOMContentLoaded", initDashboard);


// FUNCTION: getApiBase - Determines backend URL based on environment

function getApiBase() {
  const isFile = window.location.protocol === "file:";
  const isPythonServer = window.location.hostname === "127.0.0.1" && window.location.port === "8000";
  return isFile || !isPythonServer ? "http://127.0.0.1:8000" : "";
}


// FUNCTION: initDashboard - Main initialization

async function initDashboard() {
  try {
    wireEvents();  // Set up UI event listeners
    ensureMapLibrary();  // Verify Leaflet loaded
    initializeMap();  // Create Leaflet map with OSM/terrain layers

    // Fetch all data concurrently for faster loading
    const [geojson, validationText, indicatorsText, databaseData, boundaries] = await Promise.all([
      fetchJson(DATA_URL),
      fetchText(REPORT_URL),
      fetchText(INDICATORS_URL),
      fetchJson(DATABASE_SUMMARY_URL),
      fetchJson(COUNTY_BOUNDARIES_URL).catch(() => null),  // Don't block the dashboard if boundaries fail to load
    ]);
    countyBoundaries = boundaries;

    // Store fetched data
    validationReportText = validationText;
    indicatorsCsvText = indicatorsText;
    databaseSummary = databaseData;

    // Add metadata to features
    countyFeatures = geojson.features.map((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        reportDate: geojson.metadata?.processed_on || "2026-06-01",
      },
    }));

    populateCountyFilter();  // Build county dropdown
    updateDashboard();  // Render everything
    renderReports();  // Render reports view
    renderDatabaseSummary();  // Render SQLite summary
    
    if (window.location.hash === "#reports") {
      activateView("reportView");  // Show reports if URL hash indicates
    }
    document.querySelector("#dataStatus").textContent = "Data loaded";
  } catch (error) {
    // Graceful error handling - show status messages but don't crash
    document.querySelector("#dataStatus").textContent = "Data unavailable";
    document.querySelector("#selectedCountySummary").textContent = `Could not load backend data: ${error.message}`;
    document.querySelector("#databaseStatus").textContent = "Database unavailable";
  }
}


// FUNCTION: ensureMapLibrary - Validates Leaflet availability

function ensureMapLibrary() {
  if (!window.L) {
    throw new Error("Leaflet did not load. Check your internet connection for the map CDN.");
  }
}


// FUNCTION: initializeMap - Sets up Leaflet map with controls

function initializeMap() {
  map = L.map("publicHealthMap", {
    center: [0.2, 37.9],  // Centered on Kenya
    zoom: 6,
    minZoom: 5,
    maxZoom: 12,
  });

  // Base layers: OpenStreetMap and Terrain
  const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map);

  const terrain = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
    maxZoom: 17,
    attribution: '&copy; OpenTopoMap contributors',
  });

  // Layer control and scale bar
  L.control.layers({ "OpenStreetMap": osm, "Terrain": terrain }, null, { collapsed: false }).addTo(map);
  L.control.scale({ metric: true, imperial: false }).addTo(map);

  // Layer groups for different visualizations
  heatLayer = L.layerGroup().addTo(map);  // Heatmap
  clusterLayer = L.markerClusterGroup
    ? L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 46 }).addTo(map)
    : L.layerGroup().addTo(map);  // Clustered markers
  intensityLayer = L.layerGroup().addTo(map);  // Intensity circles
  boundaryLayer = L.layerGroup().addTo(map);
  L.polyline(KENYA_OUTLINE, {
    color: "#18211d",
    weight: 2,
    opacity: 0.58,
    fill: false,
    interactive: false,
  }).addTo(boundaryLayer);
}


// FUNCTION: wireEvents - UI event listeners

function wireEvents() {
  // Disease filter changes trigger full update
  document.querySelector("#diseaseFilter").addEventListener("change", () => {
    selectedCounty = null;
    updateDashboard();
    renderReports();
  });

  // County filter selects specific county
  document.querySelector("#countyFilter").addEventListener("change", (event) => {
    selectedCounty = event.target.value === "all" ? null : event.target.value;
    updateDashboard();
  });

  // Toggle switches for map layers
  ["heatToggle", "clusterToggle", "intensityToggle"].forEach((id) => {
    document.querySelector(`#${id}`).addEventListener("change", updateDashboard);
  });

  // Tab navigation (Map vs Reports)
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.addEventListener("click", () => activateView(button.dataset.view));
  });

  // Sign out - clears auth and redirects
  document.querySelector("#signOutButton").addEventListener("click", () => {
    localStorage.removeItem("geohealthAuth");
    window.location.href = "signin.html";
  });

  document.querySelector("#printReportButton").addEventListener("click", () => window.print());
  document.querySelector("#caseReportForm").addEventListener("submit", handleCaseReportSubmit);
  document.querySelector("#outbreakReportForm").addEventListener("submit", handleOutbreakReportSubmit);
  document.querySelector("#caseReportDate").valueAsDate = new Date();
}


// FUNCTION: activateView - Switches between Map and Reports views

function activateView(viewId) {
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === viewId);
  });
  document.querySelectorAll(".view-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === viewId);
  });
  const titles = {
    mapView: "Interactive Disease Maps",
    surveillanceView: "Disease Surveillance",
    reportView: "Reports and Weekly Summaries",
  };
  document.querySelector("#viewTitle").textContent = titles[viewId] || titles.mapView;
  window.history.replaceState(null, "", viewId === "reportView" ? "#reports" : window.location.pathname);
  
  // Invalidate map size when switching to map view to fix rendering
  if (viewId === "mapView") {
    setTimeout(() => map.invalidateSize(), 50);
  } else {
    setTimeout(() => {
      renderReports();
      renderDatabaseSummary();
    }, 50);
  }
}


// FUNCTION: populateCountyFilter - Builds county dropdown from data

function populateCountyFilter() {
  const countyFilter = document.querySelector("#countyFilter");
  const caseCountySelect = document.querySelector("#caseCountySelect");
  const outbreakCountySelect = document.querySelector("#outbreakCountySelect");
  const counties = countyFeatures.map((feature) => feature.properties.county).sort();
  countyFilter.innerHTML = '<option value="all">All counties</option>';
  caseCountySelect.innerHTML = "";
  outbreakCountySelect.innerHTML = "";
  counties.forEach((county) => {
    countyFilter.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(county)}">${escapeHtml(county)}</option>`);
    caseCountySelect.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(county)}">${escapeHtml(county)}</option>`);
    outbreakCountySelect.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(county)}">${escapeHtml(county)}</option>`);
  });
}


// FUNCTION: updateDashboard - Main render function

function updateDashboard() {
  const diseaseKey = getDiseaseKey();
  const visibleFeatures = getVisibleFeatures();
  const ranked = rankFeatures(visibleFeatures, diseaseKey);  // Sort by intensity
  const top = ranked[0];
  const average = ranked.length ? ranked.reduce((sum, item) => sum + item.intensity, 0) / ranked.length : 0;

  // Render map layers
  renderMapLayers(visibleFeatures, ranked, diseaseKey);
  renderLegend(diseaseKey);
  renderCountyProfile(top?.feature || visibleFeatures[0], diseaseKey);
  renderPriorityList(ranked, diseaseKey);
  renderMonitoringCards(rankFeatures(countyFeatures, diseaseKey), diseaseKey);
  renderSurveillanceAlerts(rankFeatures(countyFeatures, diseaseKey), diseaseKey);

  // Update statistics panel
  document.querySelector("#countyCount").textContent = String(visibleFeatures.length);
  document.querySelector("#riskAverage").textContent = formatNumber(average);
  document.querySelector("#topCounty").textContent = top?.feature.properties.county || "-";

  // Fly to selected county or fit all counties
  if (selectedCounty) {
    const selected = countyFeatures.find((feature) => feature.properties.county === selectedCounty);
    if (selected) {
      const [lat, lon] = toLatLng(selected);
      map.flyTo([lat, lon], 8, { duration: 0.7 });
    }
  } else if (visibleFeatures.length) {
    map.fitBounds(visibleFeatures.map(toLatLng), { padding: [28, 28], maxZoom: 7 });
  }
}


// FUNCTION: renderMapLayers - Renders heatmap, clusters, and intensity circles
function renderMapLayers(features, ranked, diseaseKey) {
  // Clear existing layers
  heatLayer.clearLayers();
  clusterLayer.clearLayers();
  intensityLayer.clearLayers();

  // Build intensity map for quick lookup
  const intensityByCounty = new Map(ranked.map((item) => [item.feature.properties.county, item.intensity]));
  const values = ranked.map((item) => item.intensity);
  const domain = getDomain(values);

  // Heatmap layer - kernel density estimation
  if (document.querySelector("#heatToggle").checked && L.heatLayer) {
    const heatPoints = features.map((feature) => {
      const [lat, lon] = toLatLng(feature);
      return [lat, lon, normalize(intensityByCounty.get(feature.properties.county), domain[0], domain[1]) || 0.2];
    });
    heatLayer.addLayer(L.heatLayer(heatPoints, {
      radius: 34,
      blur: 28,
      maxZoom: 9,
      gradient: { 0.2: "#d7eff4", 0.5: "#74b9cf", 0.85: DISEASES[diseaseKey].color },
    }));
  }

  // County boundary choropleth - fills each county's real polygon shape by
  // intensity, so hotspots line up with true administrative borders instead
  // of an arbitrary centroid circle.
  if (document.querySelector("#intensityToggle").checked && countyBoundaries) {
    const visibleCounties = new Set(features.map((feature) => feature.properties.county));
    let choropleth;
    choropleth = L.geoJSON(countyBoundaries, {
      filter: (boundaryFeature) => visibleCounties.has(boundaryFeature.properties.county),
      style: (boundaryFeature) => {
        const county = boundaryFeature.properties.county;
        const active = county === selectedCounty;
        return {
          color: active ? "#18211d" : "#3f4f47",  // Dark, clearly visible county outline
          weight: active ? 3.5 : 1.4,
          opacity: 0.95,
          fillColor: colorForIntensity(intensityByCounty.get(county), domain, diseaseKey),
          fillOpacity: active ? 0.82 : 0.62,
        };
      },
      onEachFeature: (boundaryFeature, layer) => {
        const county = boundaryFeature.properties.county;
        const sourceFeature = features.find((item) => item.properties.county === county);
        if (sourceFeature) {
          layer.bindPopup(getPopupHtml(sourceFeature, intensityByCounty.get(county), diseaseKey));
        }
        layer.on("mouseover", () => layer.setStyle({ weight: 3.5, color: "#18211d", fillOpacity: 0.85 }));
        layer.on("mouseout", () => choropleth.resetStyle(layer));
        layer.on("click", () => {
          selectedCounty = county;
          document.querySelector("#countyFilter").value = county;
          updateDashboard();
        });
      },
    }).addTo(intensityLayer);
  }

  // Individual county markers with popups. Labels stay in popups/lists to keep the map uncluttered.
  features.forEach((feature) => {
    const props = feature.properties;
    const [lat, lon] = toLatLng(feature);
    const intensity = intensityByCounty.get(props.county);
    const color = colorForIntensity(intensity, domain, diseaseKey);
    const active = props.county === selectedCounty;

    // Clustered markers - clickable points
    if (document.querySelector("#clusterToggle").checked) {
      const marker = L.circleMarker([lat, lon], {
        radius: active ? 10 : 7,
        color: "#ffffff",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      }).bindPopup(getPopupHtml(feature, intensity, diseaseKey));
      marker.on("click", () => {
        selectedCounty = props.county;
        document.querySelector("#countyFilter").value = props.county;
        updateDashboard();
      });
      clusterLayer.addLayer(marker);
    }
  });

  // The choropleth is rebuilt on every render and gets appended to the map
  // pane after the static national outline, so bring the outline back to
  // the front to keep it visible above the county fills.
  boundaryLayer.eachLayer((layer) => layer.bringToFront());
}

function renderMonitoringCards(ranked, diseaseKey) {
  const highRisk = ranked.filter((item) => item.intensity >= 70);
  const trend = buildWeeklySeries(ranked);
  const latestTrend = trend[trend.length - 1] - trend[trend.length - 2];
  const populationAffected = highRisk.reduce((sum, item) => sum + Number(item.feature.properties.population_total || 0), 0);
  const activeCases = Number(databaseSummary?.activeCases ?? databaseSummary?.tableCounts?.disease_case ?? 0);
  const recentOutbreaks = Number(databaseSummary?.recentOutbreaks ?? databaseSummary?.alerts?.length ?? 0);

  document.querySelector("#activeCaseCount").textContent = formatInteger(activeCases);
  document.querySelector("#trendSignal").textContent = `${latestTrend >= 0 ? "+" : ""}${formatNumber(latestTrend)} intensity`;
  document.querySelector("#highRiskCountyCount").textContent = String(highRisk.length);
  document.querySelector("#populationAffected").textContent = formatCompactNumber(populationAffected);
  document.querySelector("#recentOutbreakCount").textContent = formatInteger(recentOutbreaks);

  const criticalAlerts = databaseSummary?.alerts?.filter((alert) => ["high", "critical"].includes(alert.alert_level)) || [];
  const alert = document.querySelector("#intensityAlert");
  if (criticalAlerts.length) {
    alert.className = "alert-banner critical";
    alert.textContent = `${criticalAlerts.length} high-priority outbreak alert${criticalAlerts.length === 1 ? "" : "s"} need review.`;
  } else if (latestTrend > 2.5 || highRisk.length >= 5) {
    alert.className = "alert-banner warning";
    alert.textContent = `${DISEASES[diseaseKey].label} intensity is increasing across ${highRisk.length} high-risk counties.`;
  } else {
    alert.className = "alert-banner";
    alert.textContent = `${DISEASES[diseaseKey].label} intensity is stable under the current monitoring threshold.`;
  }
}

function renderSurveillanceAlerts(ranked, diseaseKey) {
  const storedAlerts = databaseSummary?.alerts || [];
  const generatedAlerts = ranked
    .filter((item) => item.intensity >= 70)
    .slice(0, 4)
    .map((item) => ({
      alert_level: item.intensity >= 82 ? "critical" : "high",
      county: item.feature.properties.county,
      disease_name: DISEASES[diseaseKey].label,
      message: `Estimated intensity ${formatNumber(item.intensity)} exceeds monitoring threshold.`,
      created_at: "Current model",
    }));
  const alerts = storedAlerts.length ? storedAlerts : generatedAlerts;

  document.querySelector("#alertStatus").textContent = storedAlerts.length ? "Database alerts" : "Estimated alerts";
  document.querySelector("#surveillanceAlerts").innerHTML = alerts.map((alert) => `
    <article class="recent-row alert-row ${escapeHtml(alert.alert_level || "medium")}">
      <strong>${escapeHtml(alert.county)} - ${escapeHtml(alert.disease_name || DISEASES[diseaseKey].label)}</strong>
      <small>${escapeHtml(alert.alert_level || "medium").toUpperCase()} - ${escapeHtml(alert.message || "Intensity change detected.")}</small>
      <small>${escapeHtml(alert.created_at || "")}</small>
    </article>
  `).join("");
}


// FUNCTION: renderLegend - Displays color legend for current disease

function renderLegend(diseaseKey) {
  document.querySelector("#mapLegend").innerHTML = `
    <strong>${DISEASES[diseaseKey].label} estimated intensity</strong>
    <div class="legend-ramp" style="background:linear-gradient(90deg,${INTENSITY_SCALE_LOW},${DISEASES[diseaseKey].color})"></div>
    <div class="legend-row"><span>Lower</span><span>Higher</span></div>
    <span>${DISEASES[diseaseKey].context}</span>
  `;
}


// FUNCTION: renderCountyProfile - Detail panel for selected/highest county

function renderCountyProfile(feature, diseaseKey) {
  if (!feature) return;
  const props = feature.properties;
  const intensity = calculateIntensity(props, diseaseKey);
  document.querySelector("#selectedCountyName").textContent = props.county;
  document.querySelector("#selectedCountySummary").textContent = selectedCounty
    ? `Selected county profile for ${DISEASES[diseaseKey].label}.`
    : "Showing the current highest-priority county for the active filter.";

  // Show key metrics as cards
  const metrics = [
    ["Estimated intensity", formatNumber(intensity)],
    [DISEASES[diseaseKey].label, `${formatNumber(props[diseaseKey])} ${DISEASES[diseaseKey].unit}`],
    ["Rainfall", `${formatNumber(props.prectotcorr_mean)} mm/day`],
    ["Humidity", `${formatNumber(props.rh2m_mean)}%`],
    ["Temperature", `${formatNumber(props.t2m_mean)} C`],
    ["PM2.5", formatNumber(props.pm25_mean_annual_exposure)],
  ];

  document.querySelector("#countyMetrics").innerHTML = metrics.map(([label, value]) => `
    <article class="metric-card">
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(label)}</small>
    </article>
  `).join("");
}


// FUNCTION: renderPriorityList - Top 10 counties ranked by intensity

function renderPriorityList(ranked, diseaseKey) {
  document.querySelector("#priorityList").innerHTML = ranked.slice(0, 10).map((item, index) => {
    const props = item.feature.properties;
    const active = props.county === selectedCounty ? " active" : "";
    return `
      <button class="priority-row${active}" type="button" data-county="${escapeHtml(props.county)}">
        <span>${index + 1}</span>
        <span><strong>${escapeHtml(props.county)}</strong><small>${DISEASES[diseaseKey].label}: ${formatNumber(props[diseaseKey])} ${DISEASES[diseaseKey].unit}</small></span>
        <strong>${formatNumber(item.intensity)}</strong>
      </button>
    `;
  }).join("");

  // Click on priority row selects that county
  document.querySelectorAll(".priority-row").forEach((button) => {
    button.addEventListener("click", () => {
      selectedCounty = button.dataset.county;
      document.querySelector("#countyFilter").value = selectedCounty;
      updateDashboard();
    });
  });
}


// REPORTS VIEW FUNCTIONS
// FUNCTION: renderReports - Renders charts and report summaries

function renderReports() {
  const diseaseKey = getDiseaseKey();
  const allRanked = rankFeatures(countyFeatures, diseaseKey);
  const topTen = allRanked.slice(0, 10);
  const reportDate = countyFeatures[0]?.properties.reportDate || "2026-06-01";
  const climateStart = countyFeatures[0]?.properties.climate_start_date || "2026-05-01";
  const climateEnd = countyFeatures[0]?.properties.climate_end_date || "2026-05-30";

  document.querySelector("#reportPeriod").textContent = `${climateStart} to ${climateEnd}`;

  // Draw three charts
  drawBarChart("rankingChart", topTen.map((item) => item.feature.properties.county), topTen.map((item) => item.intensity), "#246b91");
  drawBarChart("weeklyChart", ["Week 1", "Week 2", "Week 3", "Week 4"], buildWeeklySeries(allRanked), "#256b55");
  drawBarChart("diseaseChart", ["Malaria", "TB", "HIV"], buildDiseaseMix(), "#b16b22");

  // Parse validation status
  const status = validationReportText.match(/Status:\s*([A-Z_]+)/)?.[1] || "UNKNOWN";
  const indicatorRows = Math.max(0, indicatorsCsvText.trim().split(/\r?\n/).length - 1);
  const highPriority = allRanked.filter((item) => item.intensity >= 70).length;

  // Report summaries
  document.querySelector("#recentReports").innerHTML = [
    [`Validation ${status}`, `${reportDate}: processed ${countyFeatures.length} county GIS records and ${indicatorRows} indicator rows.`],
    ["Weekly county summary", `${highPriority} counties are above the high-priority threshold for the current disease filter.`],
    ["Spatial data note", "Choropleth intensity is rendered on real county boundary polygons, with KDE heat weighting and clustered point markers as complementary layers."],
  ].map(([title, body]) => `
    <article class="recent-row">
      <strong>${escapeHtml(title)}</strong>
      <small>${escapeHtml(body)}</small>
    </article>
  `).join("");
}

async function handleCaseReportSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.querySelector("#caseFormStatus");
  status.textContent = "Validating report...";
  const payload = formToPayload(form);
  const countyFeature = countyFeatures.find((feature) => feature.properties.county === payload.county);
  if (countyFeature) {
    const [lat, lon] = toLatLng(countyFeature);
    payload.latitude = lat;
    payload.longitude = lon;
  }

  try {
    const result = await postJson(CASE_REPORT_URL, payload);
    status.textContent = `Saved case #${result.case_id}.`;
    form.reset();
    document.querySelector("#caseReportDate").valueAsDate = new Date();
    await refreshDatabaseSummary();
  } catch (error) {
    status.textContent = error.message;
  }
}

async function handleOutbreakReportSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.querySelector("#outbreakFormStatus");
  status.textContent = "Validating outbreak...";

  try {
    const result = await postJson(OUTBREAK_REPORT_URL, formToPayload(form));
    status.textContent = `Saved alert #${result.alert_id}.`;
    form.reset();
    await refreshDatabaseSummary();
  } catch (error) {
    status.textContent = error.message;
  }
}

async function refreshDatabaseSummary() {
  databaseSummary = await fetchJson(DATABASE_SUMMARY_URL);
  updateDashboard();
  renderReports();
  renderDatabaseSummary();
}


// FUNCTION: renderDatabaseSummary - Renders SQLite database stats

function renderDatabaseSummary() {
  const container = document.querySelector("#databaseSummary");
  const status = document.querySelector("#databaseStatus");

  if (!databaseSummary) {
    status.textContent = "Database unavailable";
    container.innerHTML = `
      <article class="database-row">
        <strong>No database response</strong>
        <small>Start the backend server and reload this report to query SQLite.</small>
      </article>
    `;
    return;
  }

  const counts = databaseSummary.tableCounts || {};
  const topCounties = databaseSummary.topCounties || [];
  const diseaseRows = databaseSummary.casesByDisease || [];
  const recentCases = databaseSummary.recentCases || [];
  const alertRows = databaseSummary.alerts || [];
  const caseCount = Number(counts.disease_case || 0);

  status.textContent = caseCount ? "Live Summary" : "No cases loaded";

  // Stats cards: table row counts
  const statCards = [
    ["Disease cases", counts.disease_case || 0],
    ["GIS locations", counts.gis_location || 0],
    ["Diseases", counts.disease || 0],
    ["Users", counts.users || 0],
  ].map(([label, value]) => `
    <article class="database-stat">
      <strong>${formatInteger(value)}</strong>
      <span>${escapeHtml(label)}</span>
    </article>
  `);

  const topCountyText = topCounties.length
    ? joinDatabaseLines(topCounties.map((row) => `${row.county}: ${row.total_cases} cases across ${row.disease_types} diseases`))
    : "No disease cases are stored yet. Run backend/database/db.py to load processed county records.";

  const diseaseText = diseaseRows.length
    ? joinDatabaseLines(diseaseRows.map((row) => `${row.disease_name}: ${row.total_cases}`))
    : "No disease totals available yet.";

  const recentText = recentCases.length
    ? joinDatabaseLines(recentCases.map((row) => `${row.date_reported} - ${row.county} - ${row.disease_name} (${row.status || "unknown"})`))
    : "No recent case rows available.";

  const alertText = alertRows.length
    ? joinDatabaseLines(alertRows.map((row) => `${row.alert_level}: ${row.county} - ${row.disease_name}`))
    : "No alerts yet.";

  container.innerHTML = [
    ...statCards,
    databaseRow("Top counties from disease_case", topCountyText),
    databaseRow("Cases by disease", diseaseText),
    databaseRow("Recent database records", recentText),
    databaseRow("Alerts", alertText),
  ].join("");
}

// Helper to create a database row
function databaseRow(title, bodyHtml) {
  return `
    <article class="database-row">
      <strong>${escapeHtml(title)}</strong>
      <small>${bodyHtml}</small>
    </article>
  `;
}

// Helper to join lines for database display
function joinDatabaseLines(lines) {
  return lines.map(escapeHtml).join("<br>");
}


// CHART FUNCTIONS
// FUNCTION: drawBarChart - Renders a bar chart on canvas
function drawBarChart(canvasId, labels, values, color) {
  const canvas = document.querySelector(`#${canvasId}`);
  const ctx = canvas.getContext("2d");
  const width = canvas.clientWidth || canvas.parentElement.clientWidth || 420;
  const height = Number(canvas.getAttribute("height")) || 160;
  const ratio = window.devicePixelRatio || 1;
  
  // Scale for retina displays
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.scale(ratio, ratio);
  ctx.clearRect(0, 0, width, height);

  const padding = { top: 10, right: 12, bottom: 34, left: 34 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const max = Math.max(...values, 1);
  const barWidth = chartWidth / values.length - 8;

  // Draw axes
  ctx.strokeStyle = "#d6ddd7";
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, padding.top + chartHeight);
  ctx.lineTo(width - padding.right, padding.top + chartHeight);
  ctx.stroke();

  // Draw bars
  values.forEach((value, index) => {
    const x = padding.left + index * (chartWidth / values.length) + 4;
    const barHeight = (value / max) * chartHeight;
    const y = padding.top + chartHeight - barHeight;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, barWidth, barHeight);
    ctx.fillStyle = "#18211d";
    ctx.font = "11px Arial";
    ctx.textAlign = "center";
    ctx.fillText(shortLabel(labels[index]), x + barWidth / 2, height - 12);
  });
}


// DATA PROCESSING FUNCTIONS
// FUNCTION: buildWeeklySeries - Simulates weekly trend data
function buildWeeklySeries(ranked) {
  const average = ranked.reduce((sum, item) => sum + item.intensity, 0) / Math.max(ranked.length, 1);
  return [average * 0.88, average * 0.94, average * 1.03, average * 1.08].map((value) => Math.round(value * 10) / 10);
}


// FUNCTION: buildDiseaseMix - Calculates average intensity for each disease

function buildDiseaseMix() {
  return Object.keys(DISEASES).map((key) => {
    const ranked = rankFeatures(countyFeatures, key);
    return ranked.reduce((sum, item) => sum + item.intensity, 0) / Math.max(ranked.length, 1);
  });
}


// FUNCTION: rankFeatures - Sorts counties by intensity descending

function rankFeatures(features, diseaseKey) {
  return features
    .map((feature) => ({ feature, intensity: calculateIntensity(feature.properties, diseaseKey) }))
    .sort((a, b) => b.intensity - a.intensity);
}


// FUNCTION: calculateIntensity - Computes disease-specific intensity score
function calculateIntensity(props, diseaseKey) {
  // Normalize environmental factors to 0-1 scale
  const rainfall = normalize(props.prectotcorr_mean, 0, 12);
  const humidity = normalize(props.rh2m_mean, 45, 95);
  const tempSuitability = 1 - Math.min(Math.abs((props.t2m_mean || 0) - 24) / 14, 1);
  const pm25 = normalize(props.pm25_mean_annual_exposure, 0, 60);
  const waterRisk = 1 - normalize(props.basic_drinking_water_percent, 0, 100);
  const sanitationRisk = 1 - normalize(props.basic_sanitation_percent, 0, 100);

  // Disease-specific weighting of risk factors
  if (diseaseKey === "malaria_incidence_per_1000_at_risk") {
    // Malaria: rainfall and humidity are primary drivers
    return round((rainfall * 0.32 + humidity * 0.24 + tempSuitability * 0.22 + waterRisk * 0.12 + sanitationRisk * 0.1) * 100, 1);
  }
  if (diseaseKey === "tb_incidence_per_100k") {
    // TB: humidity and PM2.5 are primary drivers
    return round((humidity * 0.24 + pm25 * 0.24 + sanitationRisk * 0.18 + rainfall * 0.14 + tempSuitability * 0.2) * 100, 1);
  }
  // HIV: sanitation and water access are primary drivers
  return round((sanitationRisk * 0.26 + waterRisk * 0.22 + humidity * 0.18 + pm25 * 0.16 + rainfall * 0.18) * 100, 1);
}


// HELPER FUNCTIONS


function getVisibleFeatures() {
  const county = document.querySelector("#countyFilter").value;
  if (county === "all") return countyFeatures;
  return countyFeatures.filter((feature) => feature.properties.county === county);
}

function getDiseaseKey() {
  return document.querySelector("#diseaseFilter").value;
}

function getPopupHtml(feature, intensity, diseaseKey) {
  const props = feature.properties;
  return `
    <div class="county-popup">
      <strong>${escapeHtml(props.county)}</strong>
      <dl>
        <div><dt>Intensity</dt><dd>${formatNumber(intensity)}</dd></div>
        <div><dt>${DISEASES[diseaseKey].label}</dt><dd>${formatNumber(props[diseaseKey])}</dd></div>
        <div><dt>Rainfall</dt><dd>${formatNumber(props.prectotcorr_mean)}</dd></div>
        <div><dt>Humidity</dt><dd>${formatNumber(props.rh2m_mean)}%</dd></div>
      </dl>
    </div>
  `;
}

const INTENSITY_SCALE_LOW = "#eef6f8";  // Shared light base for every disease's gradient

function colorForIntensity(value, domain, diseaseKey) {
  const ratio = normalize(value, domain[0], domain[1]);
  // Continuous interpolation (instead of 3 hard buckets) so neighbouring
  // counties with close-but-different scores are still visually distinct.
  return interpolateColor(INTENSITY_SCALE_LOW, DISEASES[diseaseKey].color, ratio);
}

function interpolateColor(hexLow, hexHigh, ratio) {
  const low = hexToRgb(hexLow);
  const high = hexToRgb(hexHigh);
  const r = Math.round(low.r + (high.r - low.r) * ratio);
  const g = Math.round(low.g + (high.g - low.g) * ratio);
  const b = Math.round(low.b + (high.b - low.b) * ratio);
  return `rgb(${r}, ${g}, ${b})`;
}

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const value = parseInt(clean, 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function toLatLng(feature) {
  const [lon, lat] = feature.geometry.coordinates;
  return [lat, lon];
}

function getDomain(values) {
  if (!values.length) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? [min - 1, max + 1] : [min, max];
}

function normalize(value, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value) || min === max) return 0;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.text();
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `${url} returned ${response.status}`);
  return data;
}

function formToPayload(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function formatNumber(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return Math.abs(value) >= 100 ? Math.round(value).toLocaleString() : value.toFixed(1);
}

function formatInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number).toLocaleString() : "0";
}

function formatCompactNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return "0";
  if (number >= 1000000) return `${round(number / 1000000, 1)}M`;
  if (number >= 1000) return `${round(number / 1000, 1)}K`;
  return String(Math.round(number));
}

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function shortLabel(label) {
  return label.length > 10 ? `${label.slice(0, 9)}.` : label;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
