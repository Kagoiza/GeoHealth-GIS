// EPIDEMIOLOGY DASHBOARD - Disease risk mapping and forecasting
// Provides spatial analysis of disease risk with predictive modeling
// API configuration - dynamically determines backend URL
const EPI_API_BASE = getApiBase();
const EPI_GIS_URL = `${EPI_API_BASE}/api/gis-points`;
const EPI_SURVEILLANCE_URL = `${EPI_API_BASE}/api/surveillance-feed`;
const EPI_HOTSPOTS_URL = `${EPI_API_BASE}/api/hotspots`;
const EPI_REFRESH_URL = `${EPI_API_BASE}/api/refresh-health-data`;
const EPI_BOUNDARIES_URL = "data/kenya_counties.geojson";  // Real county polygon boundaries (47 counties)

// DISEASE CONFIGURATION - Defines disease characteristics
// Includes display labels, units, colors, and key environmental drivers
const EPI_DISEASES = {
  malaria_incidence_per_1000_at_risk: {
    label: "Malaria",
    unit: "per 1,000 at risk",
    color: "#246b91",
    drivers: ["rainfall", "humidity", "temperature suitability", "water access"],
  },
  tb_incidence_per_100k: {
    label: "Tuberculosis",
    unit: "per 100,000",
    color: "#b74035",
    drivers: ["humidity", "PM2.5 exposure", "sanitation pressure", "temperature suitability"],
  },
  hiv_prevalence_adults_15_49_percent: {
    label: "HIV",
    unit: "%",
    color: "#694a9f",
    drivers: ["population exposure", "water access", "sanitation pressure", "mobility proxy"],
  },
};


// APPLICATION STATE

let epiMap;              // Leaflet map instance
let epiHeatLayer;        // Kernel density heatmap layer
let epiRiskLayer;        // County choropleth (real polygon boundaries, filled by risk score)
let epiSpreadLayer;      // Disease spread vectors (arrows/lines)
let epiClusterLayer;     // Clustered county markers
let epiCountyBoundaries = null;  // Raw GeoJSON of the 47 county polygons
let epiFeatures = [];    // All county feature data
let epiSelectedCounty = null;  // Currently selected county
let epiSurveillanceFeed = { cases: [], alerts: [], hotspots: [] };
let epiLatestHotspotAnalysis = [];

// Initialize when DOM is ready
document.addEventListener("DOMContentLoaded", initEpidemiologyDashboard);


// FUNCTION: getApiBase - Determines backend URL

function getApiBase() {
  const isFile = window.location.protocol === "file:";
  const isPythonServer = window.location.hostname === "127.0.0.1" && window.location.port === "8000";
  return isFile || !isPythonServer ? "http://127.0.0.1:8000" : "";
}


// FUNCTION: initEpidemiologyDashboard - Main initialization
// Sets up map, loads data, and renders dashboard

async function initEpidemiologyDashboard() {
  wireEpiEvents();          // Set up event listeners
  initializeEpiMap();       // Create Leaflet map

  try {
    const [geojson, surveillanceFeed, boundaries] = await Promise.all([
      fetchJson(EPI_GIS_URL),
      fetchJson(EPI_SURVEILLANCE_URL),
      fetchJson(EPI_BOUNDARIES_URL).catch(() => null),  // Don't block the dashboard if boundaries fail to load
    ]);
    epiCountyBoundaries = boundaries;
    epiSurveillanceFeed = surveillanceFeed;
    // Add coordinate properties for easier access
    epiFeatures = geojson.features.map((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        longitude: feature.geometry.coordinates[0],
        latitude: feature.geometry.coordinates[1],
      },
    }));
    populateEpiCountyFilter();  // Build county dropdown
    updateEpiDashboard();       // Render everything
    renderIncomingReports();
    renderSubmittedHotspots();
  } catch (error) {
    document.querySelector("#epiCountySummary").textContent = `Could not load GIS analytics data: ${error.message}`;
  }
}

// FUNCTION: initializeEpiMap - Sets up Leaflet map
// Creates map with base layers and overlay groups

function initializeEpiMap() {
  if (!window.L) {
    throw new Error("Leaflet did not load. Check the map CDN connection.");
  }

  epiMap = L.map("epidemiologyMap", {
    center: [0.2, 37.9],  // Centered on Kenya
    zoom: 6,
    minZoom: 5,
    maxZoom: 12,
  });

  // OpenStreetMap base layer
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(epiMap);

  // Scale bar
  L.control.scale({ metric: true, imperial: false }).addTo(epiMap);

  // Initialize overlay layers
  epiHeatLayer = L.layerGroup().addTo(epiMap);
  epiRiskLayer = L.layerGroup().addTo(epiMap);
  epiSpreadLayer = L.layerGroup().addTo(epiMap);
  epiClusterLayer = L.markerClusterGroup
    ? L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48 }).addTo(epiMap)
    : L.layerGroup().addTo(epiMap);
}


// FUNCTION: wireEpiEvents - Sets up UI event listeners

function wireEpiEvents() {
  // Disease filter - clears selection and refreshes
  document.querySelector("#epiDiseaseFilter").addEventListener("change", () => {
    epiSelectedCounty = null;
    updateEpiDashboard();
  });

  // County filter - selects specific county
  document.querySelector("#epiCountyFilter").addEventListener("change", (event) => {
    epiSelectedCounty = event.target.value === "all" ? null : event.target.value;
    updateEpiDashboard();
  });

  // Map layer toggles
  ["epiHeatToggle", "epiSpreadToggle", "epiRiskToggle", "epiClusterToggle"].forEach((id) => {
    document.querySelector(`#${id}`).addEventListener("change", updateEpiDashboard);
  });

  document.querySelector("#analyzeHotspotsButton").addEventListener("click", () => {
    updateEpiDashboard();
    const count = epiLatestHotspotAnalysis.length;
    setWorkflowStatus(count
      ? `Found ${count} candidate hotspot${count === 1 ? "" : "s"} - review below, then Submit hotspots.`
      : "No hotspot above threshold for the current disease.");
  });
  document.querySelector("#submitHotspotsButton").addEventListener("click", submitHotspotAnalysis);
  document.querySelector("#refreshHealthDataButton").addEventListener("click", refreshHealthDataApis);

  // Sign out
  document.querySelector("#epiSignOutButton").addEventListener("click", () => {
    localStorage.removeItem("geohealthAuth");
    window.location.href = "signin.html";
  });
}


// FUNCTION: populateEpiCountyFilter - Builds county dropdown
function populateEpiCountyFilter() {
  const select = document.querySelector("#epiCountyFilter");
  select.innerHTML = '<option value="all">All counties</option>';
  epiFeatures
    .map((feature) => feature.properties.county)
    .sort()
    .forEach((county) => {
      select.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(county)}">${escapeHtml(county)}</option>`);
    });
}


// FUNCTION: updateEpiDashboard - Main render function
// Updates all dashboard components: map, KPIs, charts, lists

function updateEpiDashboard() {
  if (!epiFeatures.length) return;

  const diseaseKey = getDiseaseKey();
  const visible = getVisibleEpiFeatures();
  const ranked = rankEpiFeatures(visible, diseaseKey);
  const allRanked = rankEpiFeatures(epiFeatures, diseaseKey);
  const selected = getSelectedFeature(ranked) || ranked[0]?.feature;
  const highRiskCount = allRanked.filter((item) => item.risk >= 70).length;
  const forecastSeries = buildForecastSeries(allRanked, diseaseKey);
  const forecastDelta = forecastSeries[forecastSeries.length - 1] - forecastSeries[3];

  // ===== RENDER ALL COMPONENTS =====
  renderEpiMapLayers(visible, ranked, diseaseKey);
  renderEpiLegend(diseaseKey);
  renderEpiCountyProfile(selected, diseaseKey);
  renderEpiRiskList(allRanked, diseaseKey);
  renderSpatialPatterns(allRanked, diseaseKey);
  renderIncomingReports();
  renderSubmittedHotspots();
  epiLatestHotspotAnalysis = buildHotspotAnalysis(allRanked, diseaseKey);
  renderHotspotPreview();
  
  // Charts
  drawLineChart("incidenceChart", forecastSeries, "#246b91", 4);
  drawProgressionChart("progressionChart", selected?.properties, diseaseKey);

  // ===== UPDATE KPIs =====
  document.querySelector("#epiHotspotCount").textContent = String(highRiskCount);
  document.querySelector("#epiGrowthSignal").textContent = `${forecastDelta >= 0 ? "+" : ""}${formatNumber(forecastDelta)}%`;
  document.querySelector("#epiLeadingCounty").textContent = allRanked[0]?.feature.properties.county || "-";

  // Fly to selected county or fit all
  if (selected) {
    const [lat, lon] = toLatLng(selected);
    epiMap.flyTo([lat, lon], epiSelectedCounty ? 8 : 6, { duration: 0.55 });
  }
}


// MAP RENDERING FUNCTIONS
// FUNCTION: renderEpiMapLayers - Renders all map overlay layers
// Heatmap, risk circles, clusters, and spread vectors

function renderEpiMapLayers(features, ranked, diseaseKey) {
  // Clear all existing layers
  epiHeatLayer.clearLayers();
  epiRiskLayer.clearLayers();
  epiSpreadLayer.clearLayers();
  epiClusterLayer.clearLayers();

  const riskByCounty = new Map(ranked.map((item) => [item.feature.properties.county, item.risk]));
  const domain = getDomain(ranked.map((item) => item.risk));

  // ===== HEATMAP LAYER =====
  // Kernel density estimation showing risk concentration
  if (document.querySelector("#epiHeatToggle").checked && L.heatLayer) {
    epiHeatLayer.addLayer(L.heatLayer(features.map((feature) => {
      const [lat, lon] = toLatLng(feature);
      return [lat, lon, normalize(riskByCounty.get(feature.properties.county), domain[0], domain[1]) || 0.2];
    }), {
      radius: 38,
      blur: 30,
      maxZoom: 9,
      gradient: { 0.2: "#d7eff4", 0.55: "#b16b22", 0.9: EPI_DISEASES[diseaseKey].color },
    }));
  }

  // ===== COUNTY BOUNDARY CHOROPLETH =====
  // Fills each county's real polygon shape by risk score, so risk zones
  // line up with true administrative borders instead of a centroid circle.
  if (document.querySelector("#epiRiskToggle").checked && epiCountyBoundaries) {
    const visibleCounties = new Set(features.map((feature) => feature.properties.county));
    let choropleth;
    choropleth = L.geoJSON(epiCountyBoundaries, {
      filter: (boundaryFeature) => visibleCounties.has(boundaryFeature.properties.county),
      style: (boundaryFeature) => {
        const county = boundaryFeature.properties.county;
        const active = county === epiSelectedCounty;
        return {
          color: active ? "#18211d" : "#3f4f47",
          weight: active ? 3.5 : 1.4,
          opacity: 0.95,
          fillColor: riskGradientColor(riskByCounty.get(county), domain, diseaseKey),
          fillOpacity: active ? 0.82 : 0.62,
        };
      },
      onEachFeature: (boundaryFeature, layer) => {
        const county = boundaryFeature.properties.county;
        const sourceFeature = features.find((item) => item.properties.county === county);
        const risk = riskByCounty.get(county);
        if (sourceFeature) {
          layer.bindPopup(getEpiPopup(sourceFeature, risk, diseaseKey));
        }
        layer.on("mouseover", () => layer.setStyle({ weight: 3.5, color: "#18211d", fillOpacity: 0.85 }));
        layer.on("mouseout", () => choropleth.resetStyle(layer));
        layer.on("click", () => selectEpiCounty(county));
      },
    }).addTo(epiRiskLayer);
  }

  // ===== CLUSTER LAYER =====
  // Clickable county markers grouped for performance
  if (document.querySelector("#epiClusterToggle").checked) {
    features.forEach((feature) => {
      const props = feature.properties;
      const risk = riskByCounty.get(props.county);
      const [lat, lon] = toLatLng(feature);
      const marker = L.circleMarker([lat, lon], {
        radius: props.county === epiSelectedCounty ? 10 : 7,
        color: "#ffffff",
        weight: 2,
        fillColor: riskColor(risk),
        fillOpacity: 0.95,
      }).bindPopup(getEpiPopup(feature, risk, diseaseKey));
      marker.on("click", () => selectEpiCounty(props.county));
      epiClusterLayer.addLayer(marker);
    });
  }

  // ===== SPREAD VECTORS =====
  // Dashed lines showing potential disease spread from epicenter
  if (document.querySelector("#epiSpreadToggle").checked) {
    renderSpreadVectors(ranked.slice(0, 8));
  }

  // Fit map to show all features
  if (features.length) {
    epiMap.fitBounds(features.map(toLatLng), { padding: [28, 28], maxZoom: epiSelectedCounty ? 8 : 7 });
  }
}


// FUNCTION: renderSpreadVectors - Draws disease spread lines
// Shows potential transmission pathways from highest-risk county

function renderSpreadVectors(topRanked) {
  const origin = topRanked[0]?.feature;
  if (!origin) return;
  const originLatLng = toLatLng(origin);
  topRanked.slice(1, 6).forEach((item) => {
    const targetLatLng = toLatLng(item.feature);
    L.polyline([originLatLng, targetLatLng], {
      color: "#b74035",
      weight: 2,
      opacity: 0.65,
      dashArray: "6 6",  // Dashed line for spread visualization
    }).addTo(epiSpreadLayer);
  });
}


// FUNCTION: renderEpiLegend - Displays map legend

function renderEpiLegend(diseaseKey) {
  const disease = EPI_DISEASES[diseaseKey];
  document.querySelector("#epiMapLegend").innerHTML = `
    <strong>${disease.label} risk zone prediction</strong>
    <div class="legend-ramp" style="background:linear-gradient(90deg,${EPI_SCALE_LOW},${disease.color})"></div>
    <div class="legend-row"><span>Low</span><span>Moderate</span><span>High</span></div>
    <span>County boundary fill and KDE heatmap are estimated from climate, exposure, and reported surveillance data.</span>
  `;
}


// FUNCTION: renderEpiCountyProfile - Shows selected county details
// Displays risk score, forecast growth, and key metrics

function renderEpiCountyProfile(feature, diseaseKey) {
  if (!feature) return;
  const props = feature.properties;
  const risk = calculateRisk(props, diseaseKey);
  const growth = calculateGrowth(props, diseaseKey);
  const reportStats = getCountyReportStats(props.county, EPI_DISEASES[diseaseKey].label);
  document.querySelector("#epiCountyName").textContent = props.county;
  document.querySelector("#epiCountySummary").textContent = `${EPI_DISEASES[diseaseKey].label} drivers: ${EPI_DISEASES[diseaseKey].drivers.join(", ")}. Public reports: ${reportStats.caseCount} cases, ${reportStats.alertCount} alerts.`;

  const metrics = [
    ["Risk zone score", formatNumber(risk)],
    ["Forecast growth", `${growth >= 0 ? "+" : ""}${formatNumber(growth)}%`],
    ["Submitted cases", String(reportStats.caseCount)],
    ["Outbreak alerts", String(reportStats.alertCount)],
    ["Incidence rate", `${formatNumber(props[diseaseKey])} ${EPI_DISEASES[diseaseKey].unit}`],
    ["Rainfall", `${formatNumber(props.prectotcorr_mean)} mm/day`],
  ];

  document.querySelector("#epiCountyMetrics").innerHTML = metrics.map(([label, value]) => `
    <article class="metric-card">
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(label)}</small>
    </article>
  `).join("");
}


// FUNCTION: renderEpiRiskList - Top 10 risk counties
// Shows ranked list with risk chips (high/medium labels)

function renderEpiRiskList(ranked, diseaseKey) {
  document.querySelector("#epiRiskList").innerHTML = ranked.slice(0, 10).map((item, index) => {
    const props = item.feature.properties;
    const level = item.risk >= 70 ? "high" : item.risk >= 45 ? "medium" : "";
    const active = props.county === epiSelectedCounty ? " active" : "";
    return `
      <button class="priority-row${active}" type="button" data-county="${escapeHtml(props.county)}">
        <span>${index + 1}</span>
        <span><strong>${escapeHtml(props.county)}</strong><small>${EPI_DISEASES[diseaseKey].label} forecast ${formatNumber(calculateGrowth(props, diseaseKey))}%</small></span>
        <strong><span class="risk-chip ${level}">${formatNumber(item.risk)}</span></strong>
      </button>
    `;
  }).join("");

  // Click handler for each row
  document.querySelectorAll("#epiRiskList .priority-row").forEach((button) => {
    button.addEventListener("click", () => selectEpiCounty(button.dataset.county));
  });
}


// FUNCTION: renderSpatialPatterns - Groups counties by risk level
// Shows high transmission clusters, watch zones, lower risk areas

function renderSpatialPatterns(ranked, diseaseKey) {
  const clusters = {
    "High transmission cluster": ranked.filter((item) => item.risk >= 70),
    "Watch zone": ranked.filter((item) => item.risk >= 45 && item.risk < 70),
    "Lower current risk": ranked.filter((item) => item.risk < 45),
  };

  document.querySelector("#spatialPatternList").innerHTML = Object.entries(clusters).map(([label, items]) => {
    const counties = items.slice(0, 5).map((item) => item.feature.properties.county).join(", ") || "None";
    return `
      <article class="recent-row">
        <strong>${escapeHtml(label)}</strong>
        <small>${items.length} counties for ${EPI_DISEASES[diseaseKey].label}: ${escapeHtml(counties)}</small>
      </article>
    `;
  }).join("");
}

function renderIncomingReports() {
  const diseaseLabel = EPI_DISEASES[getDiseaseKey()]?.label;
  const cases = epiSurveillanceFeed.cases.filter((row) => !diseaseLabel || row.disease_name === diseaseLabel);
  const alerts = epiSurveillanceFeed.alerts.filter((row) => !diseaseLabel || row.disease_name === diseaseLabel);
  document.querySelector("#epiReportStatus").textContent = `${cases.length} cases, ${alerts.length} alerts`;

  const rows = [
    ...alerts.slice(0, 4).map((row) => ({
      title: `${row.alert_level?.toUpperCase() || "ALERT"} - ${row.county}`,
      body: `${row.disease_name}: ${row.message}`,
      date: row.created_at,
    })),
    ...cases.slice(0, 4).map((row) => ({
      title: `${row.status || "case"} - ${row.county}`,
      body: `${row.disease_name}${row.sub_county ? `, ${row.sub_county}` : ""}`,
      date: row.date_reported,
    })),
  ].slice(0, 8);

  document.querySelector("#incomingReportList").innerHTML = rows.length ? rows.map((row) => `
    <article class="recent-row">
      <strong>${escapeHtml(row.title)}</strong>
      <small>${escapeHtml(row.body)}</small>
      <small>${escapeHtml(row.date || "")}</small>
    </article>
  `).join("") : `<article class="recent-row"><strong>No submitted reports</strong><small>No public officer cases or alerts match this disease yet.</small></article>`;
}

function renderSubmittedHotspots() {
  const diseaseLabel = EPI_DISEASES[getDiseaseKey()]?.label;
  const hotspots = (epiSurveillanceFeed.hotspots || []).filter((row) => !diseaseLabel || row.disease_name === diseaseLabel);
  document.querySelector("#submittedHotspotStatus").textContent = `${hotspots.length} records`;
  document.querySelector("#submittedHotspotList").innerHTML = hotspots.slice(0, 8).map((row) => `
    <article class="recent-row">
      <strong>${escapeHtml(row.county)} - ${formatNumber(Number(row.risk_score))}</strong>
      <small>${escapeHtml(row.analysis)}</small>
      <small>${escapeHtml(row.created_at || "")}</small>
    </article>
  `).join("") || `<article class="recent-row"><strong>No hotspot reports submitted</strong><small>Run analysis and submit the top hotspots.</small></article>`;
}

function renderHotspotPreview() {
  const status = document.querySelector("#hotspotPreviewStatus");
  const list = document.querySelector("#hotspotPreviewList");
  if (!epiLatestHotspotAnalysis.length) {
    status.textContent = "No hotspot above threshold";
    list.innerHTML = `<article class="recent-row"><strong>No candidate hotspots for this disease</strong><small>Try a different disease filter, or check back once more cases/alerts are reported.</small></article>`;
    return;
  }
  status.textContent = `${epiLatestHotspotAnalysis.length} candidate${epiLatestHotspotAnalysis.length === 1 ? "" : "s"} - not yet submitted`;
  list.innerHTML = epiLatestHotspotAnalysis.map((row) => `
    <article class="recent-row">
      <strong>${escapeHtml(row.county)} - ${formatNumber(Number(row.risk_score))}</strong>
      <small>${escapeHtml(row.analysis)}</small>
    </article>
  `).join("");
}

function buildHotspotAnalysis(ranked, diseaseKey) {
  const disease = EPI_DISEASES[diseaseKey];
  if (!ranked.length) return [];

  // The raw risk formula rarely produces scores anywhere near 100 (it's a
  // weighted blend of normalized 0-1 factors that are never all at their
  // max at once), so a fixed "risk >= 70" cutoff could exclude every
  // county for some diseases. Instead, flag counties that sit in the top
  // slice of THIS disease's actual score range, which adapts automatically
  // no matter how compressed or spread out the real scores are.
  const domain = getDomain(ranked.map((item) => item.risk));
  const RELATIVE_HOTSPOT_CUTOFF = 0.75;  // Top ~quarter of the observed risk range

  return ranked
    .filter((item) => {
      const stats = getCountyReportStats(item.feature.properties.county, disease.label);
      const relativeRisk = normalize(item.risk, domain[0], domain[1]);
      return relativeRisk >= RELATIVE_HOTSPOT_CUTOFF || stats.alertCount > 0;
    })
    .slice(0, 5)
    .map((item) => {
      const county = item.feature.properties.county;
      const stats = getCountyReportStats(county, disease.label);
      const growth = calculateGrowth(item.feature.properties, diseaseKey);
      return {
        disease_name: disease.label,
        county,
        risk_score: item.risk,
        case_count: stats.caseCount,
        alert_count: stats.alertCount,
        trend_signal: growth >= 4 ? "rising" : growth <= -2 ? "declining" : "stable",
        analysis: `${county} is a hotspot for ${disease.label}: score ${formatNumber(item.risk)}, ${stats.caseCount} submitted cases, ${stats.alertCount} alerts, ${growth >= 0 ? "+" : ""}${formatNumber(growth)}% forecast signal.`,
      };
    });
}

async function submitHotspotAnalysis() {
  // Always recompute against the current filters right before submitting,
  // rather than trusting whatever was last cached (which could be from a
  // different disease/county selection if the user changed filters after
  // clicking "Analyze reports").
  updateEpiDashboard();
  const rows = epiLatestHotspotAnalysis;
  if (!rows.length) {
    setWorkflowStatus("No hotspot above threshold for the current disease.");
    return;
  }

  try {
    setWorkflowStatus("Submitting hotspot analysis...");
    await Promise.all(rows.map((row) => postJson(EPI_HOTSPOTS_URL, row)));
    await refreshHealthDataApis("Submitted hotspots and refreshed health APIs.");
  } catch (error) {
    setWorkflowStatus(error.message);
  }
}

async function refreshHealthDataApis(message = "Health data APIs refreshed.") {
  try {
    setWorkflowStatus("Refreshing health data APIs...");
    const [geojson, refreshData] = await Promise.all([
      fetchJson(EPI_GIS_URL),
      postJson(EPI_REFRESH_URL, {}),
    ]);
    epiSurveillanceFeed = {
      cases: refreshData.cases || [],
      alerts: refreshData.alerts || [],
      hotspots: refreshData.hotspots || [],
    };
    epiFeatures = geojson.features.map((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        longitude: feature.geometry.coordinates[0],
        latitude: feature.geometry.coordinates[1],
      },
    }));
    updateEpiDashboard();
    setWorkflowStatus(message);
  } catch (error) {
    setWorkflowStatus(error.message);
  }
}


// CHART RENDERING FUNCTIONS
// FUNCTION: drawLineChart - Renders forecast line chart
// Shows observed data (W1-W4) and forecast projections (F1-F4)
function drawLineChart(canvasId, values, color, forecastStartIndex) {
  const canvas = document.querySelector(`#${canvasId}`);
  const ctx = setupCanvas(canvas, 180);
  const width = canvas.clientWidth || canvas.parentElement.clientWidth || 640;
  const height = 180;
  const padding = { top: 16, right: 18, bottom: 30, left: 40 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const domain = getDomain(values);

  drawAxes(ctx, width, height, padding);

  // Draw the line
  ctx.beginPath();
  values.forEach((value, index) => {
    const x = padding.left + (index / (values.length - 1)) * chartWidth;
    const y = padding.top + chartHeight - normalize(value, domain[0], domain[1]) * chartHeight;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Draw data points with different colors for observed vs forecast
  values.forEach((value, index) => {
    const x = padding.left + (index / (values.length - 1)) * chartWidth;
    const y = padding.top + chartHeight - normalize(value, domain[0], domain[1]) * chartHeight;
    ctx.fillStyle = index >= forecastStartIndex ? "#b74035" : color;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#637068";
    ctx.font = "11px Arial";
    ctx.textAlign = "center";
    ctx.fillText(index >= forecastStartIndex ? `F${index - forecastStartIndex + 1}` : `W${index + 1}`, x, height - 10);
  });
}


// FUNCTION: drawProgressionChart - Disease progression stages
// Shows exposed, infectious, severe, and recovered estimates
function drawProgressionChart(canvasId, props, diseaseKey) {
  if (!props) return;
  const risk = calculateRisk(props, diseaseKey);
  const exposed = risk * 0.62;
  const infectious = risk * 0.38;
  const severe = risk * 0.18;
  const recovered = Math.max(8, 100 - risk);
  drawBarChart(canvasId, ["Exposed", "Infectious", "Severe", "Recovered"], 
               [exposed, infectious, severe, recovered], "#694a9f", 190);
}

// FUNCTION: drawBarChart - Generic bar chart renderer
function drawBarChart(canvasId, labels, values, color, height) {
  const canvas = document.querySelector(`#${canvasId}`);
  const ctx = setupCanvas(canvas, height);
  const width = canvas.clientWidth || canvas.parentElement.clientWidth || 420;
  const padding = { top: 14, right: 14, bottom: 34, left: 34 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const max = Math.max(...values, 1);
  const barWidth = chartWidth / values.length - 12;
  drawAxes(ctx, width, height, padding);

  values.forEach((value, index) => {
    const x = padding.left + index * (chartWidth / values.length) + 6;
    const barHeight = (value / max) * chartHeight;
    const y = padding.top + chartHeight - barHeight;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, barWidth, barHeight);
    ctx.fillStyle = "#18211d";
    ctx.font = "11px Arial";
    ctx.textAlign = "center";
    ctx.fillText(labels[index], x + barWidth / 2, height - 12);
  });
}


// CHART UTILITY FUNCTIONS
// FUNCTION: setupCanvas - Prepares canvas for high-DPI rendering
function setupCanvas(canvas, height) {
  const width = canvas.clientWidth || canvas.parentElement.clientWidth || 560;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}


// FUNCTION: drawAxes - Draws chart axes
function drawAxes(ctx, width, height, padding) {
  ctx.strokeStyle = "#d6ddd7";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, height - padding.bottom);
  ctx.lineTo(width - padding.right, height - padding.bottom);
  ctx.stroke();
}


// DATA PROCESSING FUNCTIONS
// FUNCTION: buildForecastSeries - Creates 4-week forecast
// Uses average growth rate to project future risk trends
// Observed weeks: W1-W4, Forecast weeks: F1-F4

function buildForecastSeries(ranked, diseaseKey) {
  const averageRisk = ranked.reduce((sum, item) => sum + item.risk, 0) / Math.max(ranked.length, 1);
  const averageGrowth = ranked.reduce((sum, item) => sum + calculateGrowth(item.feature.properties, diseaseKey), 0) / Math.max(ranked.length, 1);
  const base = Math.max(1, averageRisk);
  // Observed data (past 4 weeks)
  const observed = [base * 0.86, base * 0.92, base * 0.97, base];
  // Forecast projections (next 4 weeks)
  const forecast = [1, 2, 3, 4].map((week) => base * (1 + (averageGrowth / 100) * week));
  return observed.concat(forecast).map((value) => round(value, 1));
}


// FUNCTION: selectEpiCounty - Handles county selection
function selectEpiCounty(county) {
  epiSelectedCounty = county;
  document.querySelector("#epiCountyFilter").value = county;
  updateEpiDashboard();
}


// FUNCTION: getSelectedFeature - Returns selected county feature
function getSelectedFeature(ranked) {
  if (!epiSelectedCounty) return null;
  return ranked.find((item) => item.feature.properties.county === epiSelectedCounty)?.feature || null;
}


// FUNCTION: getVisibleEpiFeatures - Filters by county selection
// ============================================================
function getVisibleEpiFeatures() {
  const county = document.querySelector("#epiCountyFilter").value;
  return county === "all" ? epiFeatures : epiFeatures.filter((feature) => feature.properties.county === county);
}


// FUNCTION: getDiseaseKey - Gets current disease from dropdown
function getDiseaseKey() {
  return document.querySelector("#epiDiseaseFilter").value;
}

// FUNCTION: rankEpiFeatures - Sorts counties by risk score

function rankEpiFeatures(features, diseaseKey) {
  return features
    .map((feature) => ({ feature, risk: calculateRisk(feature.properties, diseaseKey) }))
    .sort((a, b) => b.risk - a.risk);
}


// FUNCTION: calculateRisk - Computes disease risk score (0-100)
// Disease-specific weighting of environmental and demographic factors
function calculateRisk(props, diseaseKey) {
  // Normalize all risk factors to 0-1 scale
  const rainfall = normalize(props.prectotcorr_mean, 0, 12);
  const humidity = normalize(props.rh2m_mean, 45, 95);
  const tempSuitability = 1 - Math.min(Math.abs((props.t2m_mean || 0) - 24) / 14, 1);
  const pm25 = normalize(props.pm25_mean_annual_exposure, 0, 60);
  const sanitationRisk = 1 - normalize(props.basic_sanitation_percent, 0, 100);
  const waterRisk = 1 - normalize(props.basic_drinking_water_percent, 0, 100);
  const mobilityProxy = normalize(Math.abs((props.longitude || 37.9) - 37.9), 0, 4);

  // Disease-specific weighting
  if (diseaseKey === "malaria_incidence_per_1000_at_risk") {
    // Malaria: rainfall, temperature, and humidity are primary drivers
    return blendReportRisk((rainfall * 0.32 + humidity * 0.22 + tempSuitability * 0.24 + waterRisk * 0.12 + sanitationRisk * 0.1) * 100, props, diseaseKey);
  }
  if (diseaseKey === "tb_incidence_per_100k") {
    // TB: PM2.5, humidity, and sanitation are primary drivers
    return blendReportRisk((humidity * 0.2 + pm25 * 0.26 + sanitationRisk * 0.2 + tempSuitability * 0.16 + mobilityProxy * 0.18) * 100, props, diseaseKey);
  }
  // HIV: mobility, sanitation, and water access are primary drivers
  return blendReportRisk((sanitationRisk * 0.24 + waterRisk * 0.2 + mobilityProxy * 0.22 + humidity * 0.16 + pm25 * 0.18) * 100, props, diseaseKey);
}

function blendReportRisk(baseRisk, props, diseaseKey) {
  const diseaseLabel = EPI_DISEASES[diseaseKey].label;
  const stats = getCountyReportStats(props.county, diseaseLabel);
  const reportRisk = Math.min(100, stats.caseCount * 12 + stats.alertCount * 22);
  if (!stats.caseCount && !stats.alertCount) {
    return round(baseRisk, 1);
  }
  return round(baseRisk * 0.72 + reportRisk * 0.28, 1);
}

function getCountyReportStats(county, diseaseName) {
  const cases = epiSurveillanceFeed.cases || [];
  const alerts = epiSurveillanceFeed.alerts || [];
  return {
    caseCount: cases.filter((row) => row.county === county && row.disease_name === diseaseName).length,
    alertCount: alerts.filter((row) => row.county === county && row.disease_name === diseaseName).length,
  };
}


// FUNCTION: calculateGrowth - Computes disease growth rate (%)
// Combines risk score with recent environmental pulses
function calculateGrowth(props, diseaseKey) {
  const risk = calculateRisk(props, diseaseKey);
  // Environmental pulses contribute to growth
  const rainfallPulse = normalize(props.prectotcorr_max || props.prectotcorr_mean, 0, 24) * 7;
  const humidityPulse = normalize(props.rh2m_max || props.rh2m_mean, 45, 100) * 5;
  return round((risk - 50) * 0.18 + rainfallPulse + humidityPulse - 5, 1);
}


// UI HELPER FUNCTIONS

// FUNCTION: getEpiPopup - Creates popup HTML for map markers

function getEpiPopup(feature, risk, diseaseKey) {
  const props = feature.properties;
  const growth = calculateGrowth(props, diseaseKey);
  return `
    <div class="county-popup">
      <strong>${escapeHtml(props.county)}</strong>
      <dl>
        <div><dt>Risk zone</dt><dd>${formatNumber(risk)}</dd></div>
        <div><dt>Forecast</dt><dd>${growth >= 0 ? "+" : ""}${formatNumber(growth)}%</dd></div>
        <div><dt>Incidence</dt><dd>${formatNumber(props[diseaseKey])}</dd></div>
        <div><dt>Humidity</dt><dd>${formatNumber(props.rh2m_mean)}%</dd></div>
      </dl>
    </div>
  `;
}


// FUNCTION: riskColor - Maps risk score to color

function riskColor(risk) {
  if (risk >= 70) return "#b74035";  // High - red
  if (risk >= 45) return "#b16b22";  // Medium - orange
  return "#246b91";                  // Low - blue
}

const EPI_SCALE_LOW = "#eef6f8";  // Shared light base for every disease's choropleth gradient

function riskGradientColor(value, domain, diseaseKey) {
  const ratio = normalize(value, domain[0], domain[1]);
  // Continuous interpolation so neighbouring counties with close-but-different
  // risk scores are still visually distinct on the boundary choropleth.
  return interpolateColor(EPI_SCALE_LOW, EPI_DISEASES[diseaseKey].color, ratio);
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


// UTILITY FUNCTIONS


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
  if (typeof value !== "number" || !Number.isFinite(value) || max === min) return 0;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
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

function setWorkflowStatus(message) {
  document.querySelector("#epiWorkflowStatus").textContent = message;
}

function formatNumber(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return Math.abs(value) >= 100 ? Math.round(value).toLocaleString() : value.toFixed(1);
}

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
