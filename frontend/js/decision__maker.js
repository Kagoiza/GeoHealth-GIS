/*
   GeoHealth — Policy Maker Dashboard
   Fetches /api/gis-points, drives all UI elements in
   decision_maker.html: map, charts, KPIs, priorities, brief.
 */


// API ENDPOINTS - Backend communication for policy maker view

const PM_API_BASE = getPolicyApiBase();
const PM_GIS_URL  = `${PM_API_BASE}/api/gis-points`;
const PM_BOUNDARIES_URL = "data/kenya_counties.geojson";  // Real county polygon boundaries (47 counties)

/* Disease config */
// Defines disease-specific parameters including interventions and budget weights
const PM_DISEASES = {
  malaria_incidence_per_1000_at_risk: {
    label: "Malaria",
    unit: "per 1,000 at risk",
    color: "#246b91",
    interventions: ["Bed net distribution", "Indoor spraying", "Drainage improvements", "Larviciding"],
    budgetWeight: 0.38,  // Proportion of budget allocated to malaria
  },
  tb_incidence_per_100k: {
    label: "Tuberculosis",
    unit: "per 100,000",
    color: "#b74035",
    interventions: ["DOTS expansion", "Urban ventilation programs", "Screening campaigns", "Nutrition support"],
    budgetWeight: 0.30,
  },
  hiv_prevalence_adults_15_49_percent: {
    label: "HIV",
    unit: "%",
    color: "#694a9f",
    interventions: ["PrEP scale-up", "PMTCT programs", "VCT mobile units", "Community health workers"],
    budgetWeight: 0.32,
  },
};

/* Scenario config  */
// Defines three resource allocation strategies for decision-makers
const PM_SCENARIOS = {
  balanced: {
    label: "Balanced National",
    hotspotShare: 0.40,      // 40% to critical hotspots
    vulnerableShare: 0.35,   // 35% to vulnerable regions
    baselineShare: 0.25,     // 25% for baseline coverage
    description: "Distributes resources proportionally across all counties with additional weighting toward burden.",
  },
  hotspot: {
    label: "Hotspot Surge",
    hotspotShare: 0.65,      // Aggressive focus on high-burden areas
    vulnerableShare: 0.25,
    baselineShare: 0.10,
    description: "Concentrates resources on the highest-burden counties to break active transmission chains.",
  },
  vulnerable: {
    label: "Vulnerable Population",
    hotspotShare: 0.30,
    vulnerableShare: 0.55,   // Prioritizes infrastructure-poor counties
    baselineShare: 0.15,
    description: "Prioritises counties with poor sanitation, low water access, and high population density.",
  },
};

/*  State */
// Global state variables for the policy dashboard
let policyMap;                // Leaflet map instance
let policyMarkerLayer;        // Layer for county markers
let policyHotspotLayer;       // County choropleth (real polygon boundaries, filled by risk score)
let policyVulnerableLayer;    // Layer for vulnerable regions
let policyResourceLayer;      // Layer for resource allocation sites
let pmFeatures = [];          // Array of county feature data
let pmCountyBoundaries = null;  // Raw GeoJSON of the 47 county polygons

/* Boot */
document.addEventListener("DOMContentLoaded", initPolicyDashboard);


// FUNCTION: getPolicyApiBase
// Determines backend URL based on environment

/* ── Missing utility helpers (this file called these everywhere but never
   defined them, so the dashboard could never actually load data) ────── */
async function fetchPolicyJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

function pmLatLng(feature) {
  const [lon, lat] = feature.geometry.coordinates;
  return [lat, lon];
}

function getPolicyDomain(values) {
  if (!values.length) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? [min - 1, max + 1] : [min, max];
}

function pmNormalize(value, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value) || min === max) return 0;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

function pmRound(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function formatPolicyNum(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return Math.abs(value) >= 100 ? Math.round(value).toLocaleString() : value.toFixed(1);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getPolicyApiBase() {
  const isFile      = window.location.protocol === "file:";
  const isPyServer  = window.location.hostname === "127.0.0.1" && window.location.port === "8000";
  return isFile || !isPyServer ? "http://127.0.0.1:8000" : "";
}


// FUNCTION: initPolicyDashboard
// Main initialization - sets up map, loads data, renders UI

async function initPolicyDashboard() {
  wirePolicyEvents();       // Set up all event listeners
  initPolicyMap();          // Initialize Leaflet map

  try {
    const [geojson, boundaries] = await Promise.all([
      fetchPolicyJson(PM_GIS_URL),
      fetchPolicyJson(PM_BOUNDARIES_URL).catch(() => null),  // Don't block the dashboard if boundaries fail to load
    ]);
    pmCountyBoundaries = boundaries;
    // Transform coordinates into easily accessible properties
    pmFeatures = geojson.features.map(f => ({
      ...f,
      properties: {
        ...f.properties,
        longitude: f.geometry.coordinates[0],
        latitude:  f.geometry.coordinates[1],
      },
    }));
    updatePolicyDashboard(); // Render everything
  } catch (err) {
    document.getElementById("policyBriefPreview").innerHTML =
      `<p style="color:#b74035">Could not load GIS data: ${escapeHtml(err.message)}</p>`;
  }
}

/*  Events */

// FUNCTION: wirePolicyEvents
// Sets up all interactive UI element listeners

function wirePolicyEvents() {
  // Filter changes trigger full dashboard update
  document.getElementById("policyDiseaseFilter").addEventListener("change", updatePolicyDashboard);
  document.getElementById("policyScenarioFilter").addEventListener("change", updatePolicyDashboard);

  // Toggle switches control map layer visibility
  document.getElementById("policyHotspotToggle").addEventListener("change", updatePolicyMapLayers);
  document.getElementById("policyVulnerableToggle").addEventListener("change", updatePolicyMapLayers);
  document.getElementById("policyResourceToggle").addEventListener("change", updatePolicyMapLayers);

  // Export/download buttons
  document.getElementById("downloadBriefButton").addEventListener("click", downloadPolicyBrief);
  document.getElementById("downloadSnapshotButton").addEventListener("click", downloadGisSnapshot);

  // Sign out functionality
  document.getElementById("policySignOutButton").addEventListener("click", () => {
    localStorage.removeItem("geohealthAuth");
    window.location.href = "signin.html";
  });
}

/* Main update  */

// FUNCTION: updatePolicyDashboard
// Core render function - updates all dashboard components

function updatePolicyDashboard() {
  if (!pmFeatures.length) return;

  const diseaseKey = document.getElementById("policyDiseaseFilter").value;
  const scenarioKey = document.getElementById("policyScenarioFilter").value;
  const scenario = PM_SCENARIOS[scenarioKey];
  const disease = PM_DISEASES[diseaseKey];

  // Rank counties by risk and vulnerability
  const ranked    = rankPolicyFeatures(pmFeatures, diseaseKey);
  const critical  = ranked.filter(r => r.risk >= 65);  // High-risk threshold
  const vulnerable = rankByVulnerability(pmFeatures);

  // KPI STRIP
  const avgRisk = ranked.reduce((s, r) => s + r.risk, 0) / Math.max(ranked.length, 1);
  document.getElementById("nationalRiskScore").textContent = formatPolicyNum(avgRisk);
  document.getElementById("criticalCountyCount").textContent = String(critical.length);
  document.getElementById("priorityBudgetShare").textContent =
    Math.round(scenario.hotspotShare * 100) + "% hotspots";
  document.getElementById("policyDiseaseLabel").textContent = disease.label + " focus";
  document.getElementById("budgetPriorityLabel").textContent =
    `${disease.label} risk × ${Math.round(disease.budgetWeight * 100)}% budget weight`;

  // BUDGET-WEIGHTED PRIORITIES
  const budgetRanked = computeBudgetWeightedPriorities(ranked, disease);
  renderBudgetBriefKpis(budgetRanked, disease, scenario);

  // CHARTS =
  drawNationalOverviewChart(ranked, diseaseKey);
  drawResourceDemandChart(scenario);
  drawBudgetPriorityChart(budgetRanked, disease);

  // MAP
  updatePolicyMapLayers(ranked, vulnerable, diseaseKey);

  //  SIDE PANELS
  renderPolicyPriorityList(ranked, diseaseKey);
  renderResourcePlanList(scenario, disease, ranked);

  // POLICY BRIEF
  renderPolicyBrief(ranked, vulnerable, diseaseKey, scenarioKey);
}

/* Map  */
// FUNCTION: initPolicyMap
// Creates Leaflet map with base layers and control groups

function initPolicyMap() {
  if (!window.L) return;

  policyMap = L.map("policyMap", {
    center: [0.2, 37.9],  // Centered on Kenya
    zoom: 6,
    minZoom: 5,
    maxZoom: 12,
  });

  // OpenStreetMap base layer
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(policyMap);

  // Scale control
  L.control.scale({ metric: true, imperial: false }).addTo(policyMap);

  // Initialize overlay layers
  policyHotspotLayer   = L.layerGroup().addTo(policyMap);
  policyVulnerableLayer = L.layerGroup().addTo(policyMap);
  policyResourceLayer  = L.layerGroup().addTo(policyMap);
}


// FUNCTION: updatePolicyMapLayers
// Renders or updates the three overlay layers on the map

function updatePolicyMapLayers(ranked, vulnerable, diseaseKey) {
  if (!pmFeatures.length || !policyMap) return;

  const dk = diseaseKey || document.getElementById("policyDiseaseFilter").value;
  const r  = Array.isArray(ranked) ? ranked : rankPolicyFeatures(pmFeatures, dk);
  const v  = Array.isArray(vulnerable) ? vulnerable : rankByVulnerability(pmFeatures);

  const showHotspot    = document.getElementById("policyHotspotToggle").checked;
  const showVulnerable = document.getElementById("policyVulnerableToggle").checked;
  const showResource   = document.getElementById("policyResourceToggle").checked;

  // Clear all layers before redrawing
  policyHotspotLayer.clearLayers();
  policyVulnerableLayer.clearLayers();
  policyResourceLayer.clearLayers();

  const domain = getPolicyDomain(r.map(x => x.risk));

  // ===== COUNTY BOUNDARY CHOROPLETH =====
  // Fills each county's real polygon shape by risk score, so hotspots line
  // up with true administrative borders instead of a centroid circle.
  if (showHotspot && pmCountyBoundaries) {
    let choropleth;
    choropleth = L.geoJSON(pmCountyBoundaries, {
      style: (boundaryFeature) => {
        const county = boundaryFeature.properties.county;
        const match = r.find((item) => item.feature.properties.county === county);
        const risk = match ? match.risk : 0;
        const color = risk >= 65 ? "#b74035" : risk >= 45 ? "#b16b22" : "#246b91";
        return {
          color: "#3f4f47",
          weight: 1.4,
          opacity: 0.95,
          fillColor: color,
          fillOpacity: pmNormalize(risk, domain[0], domain[1]) * 0.5 + 0.18,
        };
      },
      onEachFeature: (boundaryFeature, layer) => {
        const county = boundaryFeature.properties.county;
        const match = r.find((item) => item.feature.properties.county === county);
        if (match) {
          layer.bindPopup(policyPopup(match.feature, match.risk, dk));
        }
        layer.on("mouseover", () => layer.setStyle({ weight: 3, color: "#18211d" }));
        layer.on("mouseout", () => choropleth.resetStyle(layer));
      },
    }).addTo(policyHotspotLayer);
  }

  // VULNERABLE LAYER
  // Orange markers for bottom quartile water/sanitation access
  if (showVulnerable) {
    v.slice(0, 15).forEach(({ feature, score }) => {
      const [lat, lon] = pmLatLng(feature);
      L.circleMarker([lat, lon], {
        radius: 8,
        color: "#fff",
        weight: 2,
        fillColor: "#f59e0b",
        fillOpacity: 0.85,
      })
        .bindPopup(`<strong>${escapeHtml(feature.properties.county)}</strong><br>
          Vulnerability score: ${formatPolicyNum(score)}<br>
          Sanitation: ${formatPolicyNum(feature.properties.basic_sanitation_percent)}%<br>
          Water access: ${formatPolicyNum(feature.properties.basic_drinking_water_percent)}%`)
        .addTo(policyVulnerableLayer);
    });
  }

  //  RESOURCE LAYER
  // Green markers showing proposed intervention sites (top 10 priority)
  if (showResource) {
    r.slice(0, 10).forEach(({ feature, risk }, idx) => {
      const [lat, lon] = pmLatLng(feature);
      L.circleMarker([lat, lon], {
        radius: 7,
        color: "#fff",
        weight: 2,
        fillColor: "#256b55",
        fillOpacity: 0.90,
      })
        .bindPopup(`<strong>${escapeHtml(feature.properties.county)}</strong><br>
          Priority rank: #${idx + 1}<br>
          Risk score: ${formatPolicyNum(risk)}<br>
          Population: ${Math.round(feature.properties.population_total / 1e6 * 10) / 10}M`)
        .addTo(policyResourceLayer);
    });
  }

  renderPolicyMapLegend(dk);

  // Fit map to show all counties
  if (pmFeatures.length) {
    policyMap.fitBounds(pmFeatures.map(pmLatLng), { padding: [24, 24], maxZoom: 7 });
  }
}


// FUNCTION: policyPopup
// Creates HTML content for popup when clicking a hotspot

function policyPopup(feature, risk, diseaseKey) {
  const p = feature.properties;
  const disease = PM_DISEASES[diseaseKey];
  return `
    <div class="county-popup">
      <strong>${escapeHtml(p.county)}</strong>
      <dl>
        <div><dt>Risk score</dt><dd>${formatPolicyNum(risk)}</dd></div>
        <div><dt>${disease.label} incidence</dt><dd>${formatPolicyNum(p[diseaseKey])} ${disease.unit}</dd></div>
        <div><dt>Population</dt><dd>${Math.round(p.population_total / 1e6 * 10) / 10}M</dd></div>
        <div><dt>Sanitation</dt><dd>${formatPolicyNum(p.basic_sanitation_percent)}%</dd></div>
      </dl>
    </div>`;
}


// FUNCTION: renderPolicyMapLegend
// Displays legend explaining map layers

function renderPolicyMapLegend(diseaseKey) {
  const disease = PM_DISEASES[diseaseKey];
  const el = document.getElementById("policyMapLegend");
  if (!el) return;
  el.innerHTML = `
    <strong>${disease.label} strategic map</strong>
    <div style="display:flex;gap:.5rem;margin:.35rem 0;font-size:.75rem;align-items:center">
      <span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#b74035"></span> Critical hotspot
      <span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#f59e0b;margin-left:.5rem"></span> Vulnerable region
      <span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#256b55;margin-left:.5rem"></span> Planned resource site
    </div>`;
}

/*Charts  */

// FUNCTION: drawNationalOverviewChart
// Bar chart showing top 10 counties by risk score
function drawNationalOverviewChart(ranked, diseaseKey) {
  const canvas = document.getElementById("nationalOverviewChart");
  if (!canvas) return;
  const top10 = ranked.slice(0, 10);
  const labels = top10.map(r => r.feature.properties.county);
  const values = top10.map(r => r.risk);
  const disease = PM_DISEASES[diseaseKey];
  drawPolicyBarChart(canvas, labels, values, disease.color, 190);
}


// FUNCTION: drawResourceDemandChart
// Multi-bar chart showing resource allocation by scenario

function drawResourceDemandChart(scenario) {
  const canvas = document.getElementById("resourceDemandChart");
  if (!canvas) return;
  const labels = ["Hotspot counties", "Vulnerable regions", "Baseline coverage"];
  const values = [
    scenario.hotspotShare * 100,
    scenario.vulnerableShare * 100,
    scenario.baselineShare * 100,
  ];
  const colors = ["#b74035", "#f59e0b", "#246b91"];
  drawPolicyMultiBarChart(canvas, labels, values, colors, 190);
}


// FUNCTION: drawPolicyBarChart
// Renders a single-color bar chart on canvas with labels

function drawPolicyBarChart(canvas, labels, values, color, height) {
  const dpr     = window.devicePixelRatio || 1;
  const width   = canvas.clientWidth || canvas.parentElement.clientWidth || 560;
  canvas.width  = width * dpr;
  canvas.height = height * dpr;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const pad   = { top: 12, right: 12, bottom: 46, left: 36 };
  const cw    = width - pad.left - pad.right;
  const ch    = height - pad.top - pad.bottom;
  const max   = Math.max(...values, 1);
  const bw    = Math.max(6, cw / labels.length - 8);

  // Draw axes
  ctx.strokeStyle = "#d6ddd7"; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, height - pad.bottom);
  ctx.lineTo(width - pad.right, height - pad.bottom);
  ctx.stroke();

  // Draw bars with value labels
  labels.forEach((label, i) => {
    const x   = pad.left + i * (cw / labels.length) + (cw / labels.length - bw) / 2;
    const bh  = (values[i] / max) * ch;
    const y   = pad.top + ch - bh;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, bw, bh);

    // Value label on top of bar
    ctx.fillStyle = "#18211d";
    ctx.font = `bold 10px Arial`;
    ctx.textAlign = "center";
    ctx.fillText(formatPolicyNum(values[i]), x + bw / 2, y - 3);

    // X-axis label (rotated for readability)
    ctx.save();
    ctx.translate(x + bw / 2, height - pad.bottom + 8);
    ctx.rotate(-0.55);
    ctx.font = "10px Arial";
    ctx.fillStyle = "#637068";
    ctx.textAlign = "right";
    ctx.fillText(label, 0, 0);
    ctx.restore();
  });
}


// FUNCTION: drawPolicyMultiBarChart
// Renders a multi-color bar chart (each bar different color)

function drawPolicyMultiBarChart(canvas, labels, values, colors, height) {
  const dpr     = window.devicePixelRatio || 1;
  const width   = canvas.clientWidth || canvas.parentElement.clientWidth || 560;
  canvas.width  = width * dpr;
  canvas.height = height * dpr;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const pad  = { top: 12, right: 12, bottom: 44, left: 36 };
  const cw   = width - pad.left - pad.right;
  const ch   = height - pad.top - pad.bottom;
  const max  = 100;  // Percentage scale
  const bw   = Math.max(30, cw / labels.length - 16);

  ctx.strokeStyle = "#d6ddd7"; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, height - pad.bottom);
  ctx.lineTo(width - pad.right, height - pad.bottom);
  ctx.stroke();

  labels.forEach((label, i) => {
    const x  = pad.left + i * (cw / labels.length) + (cw / labels.length - bw) / 2;
    const bh = (values[i] / max) * ch;
    const y  = pad.top + ch - bh;
    ctx.fillStyle = colors[i];
    ctx.fillRect(x, y, bw, bh);

    // Percentage label inside bar
    ctx.fillStyle = "#fff";
    ctx.font = `bold 11px Arial`;
    ctx.textAlign = "center";
    ctx.fillText(Math.round(values[i]) + "%", x + bw / 2, y + 16);

    // X-axis label
    ctx.save();
    ctx.translate(x + bw / 2, height - pad.bottom + 8);
    ctx.rotate(-0.4);
    ctx.font = "10px Arial";
    ctx.fillStyle = "#637068";
    ctx.textAlign = "right";
    ctx.fillText(label, 0, 0);
    ctx.restore();
  });
}

/* Budget-weighted priorities  */

// FUNCTION: computeBudgetWeightedPriorities
// Combines each county's disease risk score with the disease's
// share of the national budget (PM_DISEASES[key].budgetWeight) to
// produce a single "which county should funding go to first" score.
// budgetScore = risk (0-100) * budgetWeight (0-1)
function computeBudgetWeightedPriorities(ranked, disease) {
  return ranked
    .map(item => ({
      ...item,
      budgetScore: pmRound(item.risk * disease.budgetWeight, 1),
    }))
    .sort((a, b) => b.budgetScore - a.budgetScore);
}


// FUNCTION: drawBudgetPriorityChart
// Bar chart of the top 10 counties by budget-weighted score
function drawBudgetPriorityChart(budgetRanked, disease) {
  const canvas = document.getElementById("budgetPriorityChart");
  if (!canvas) return;
  const top10 = budgetRanked.slice(0, 10);
  const labels = top10.map(r => r.feature.properties.county);
  const values = top10.map(r => r.budgetScore);
  drawPolicyBarChart(canvas, labels, values, disease.color, 220);
}


// FUNCTION: renderBudgetBriefKpis
// Populates the "KPI Cards (Briefs)" row above the charts with
// budget-weighted priority figures for the selected disease/scenario
function renderBudgetBriefKpis(budgetRanked, disease, scenario) {
  const top = budgetRanked[0];
  const fundedThreshold = 65 * disease.budgetWeight;  // same critical cut-off, budget-weighted
  const funded = budgetRanked.filter(r => r.budgetScore >= fundedThreshold);

  document.getElementById("briefTopBudgetScore").textContent = top ? formatPolicyNum(top.budgetScore) : "-";
  document.getElementById("briefTopBudgetCounty").textContent = top ? top.feature.properties.county : "-";
  document.getElementById("briefDiseaseBudgetShare").textContent = Math.round(disease.budgetWeight * 100) + "%";
  document.getElementById("briefFundedCountyCount").textContent = String(funded.length);
  document.getElementById("briefInterventionCount").textContent = String(disease.interventions.length);
}

/* Priority list */
// FUNCTION: renderPolicyPriorityList
// Displays top 8 counties with risk tags (Critical/Watch)

function renderPolicyPriorityList(ranked, diseaseKey) {
  const el = document.getElementById("policyPriorityList");
  if (!el) return;
  const disease = PM_DISEASES[diseaseKey];
  el.innerHTML = ranked.slice(0, 8).map((item, idx) => {
    const p     = item.feature.properties;
    const level = item.risk >= 65 ? "critical" : item.risk >= 45 ? "vulnerable" : "";
    return `
      <article class="recent-row">
        <strong>
          ${idx + 1}. ${escapeHtml(p.county)}
          ${level ? `<span class="policy-tag ${level}">${level === "critical" ? "Critical" : "Watch"}</span>` : ""}
        </strong>
        <small>
          ${disease.label}: ${formatPolicyNum(p[diseaseKey])} ${disease.unit} &nbsp;·&nbsp;
          Risk score: ${formatPolicyNum(item.risk)} &nbsp;·&nbsp;
          Pop: ${Math.round(p.population_total / 1e6 * 10) / 10}M
        </small>
      </article>`;
  }).join("");
}

/*  Resource plan list  */
// FUNCTION: renderResourcePlanList
// Shows how resources are allocated across risk tiers
function renderResourcePlanList(scenario, disease, ranked) {
  const el = document.getElementById("resourcePlanList");
  if (!el) return;
  const critical   = ranked.filter(r => r.risk >= 65);
  const moderate   = ranked.filter(r => r.risk >= 45 && r.risk < 65);

  // Three allocation tiers with specific interventions
  const items = [
    {
      label: `Hotspot surge (${Math.round(scenario.hotspotShare * 100)}%)`,
      detail: `${critical.length} critical counties · ${disease.interventions[0]}, ${disease.interventions[1]}`,
    },
    {
      label: `Vulnerable support (${Math.round(scenario.vulnerableShare * 100)}%)`,
      detail: `${moderate.length} watch counties · ${disease.interventions[2]}, ${disease.interventions[3]}`,
    },
    {
      label: `Baseline coverage (${Math.round(scenario.baselineShare * 100)}%)`,
      detail: `Remaining ${ranked.length - critical.length - moderate.length} counties · Routine surveillance`,
    },
  ];

  el.innerHTML = items.map(item => `
    <article class="recent-row">
      <strong>${escapeHtml(item.label)}</strong>
      <small>${escapeHtml(item.detail)}</small>
    </article>`).join("");
}

/* Policy brief */

// FUNCTION: renderPolicyBrief
// Generates comprehensive policy brief with recommendations

function renderPolicyBrief(ranked, vulnerable, diseaseKey, scenarioKey) {
  const el = document.getElementById("policyBriefPreview");
  if (!el) return;

  const disease   = PM_DISEASES[diseaseKey];
  const scenario  = PM_SCENARIOS[scenarioKey];
  const critical  = ranked.filter(r => r.risk >= 65);
  const top3      = ranked.slice(0, 3).map(r => r.feature.properties.county).join(", ");
  const avgRisk   = ranked.reduce((s, r) => s + r.risk, 0) / Math.max(ranked.length, 1);
  const avgInc    = ranked.reduce((s, r) => s + (r.feature.properties[diseaseKey] || 0), 0) / Math.max(ranked.length, 1);
  const vuln3     = vulnerable.slice(0, 3).map(v => v.feature.properties.county).join(", ");
  const date      = new Date().toLocaleDateString("en-KE", { year: "numeric", month: "long", day: "numeric" });

  el.innerHTML = `
    <h4>GeoHealth Kenya — Strategic Policy Brief</h4>
    <p><strong>Date:</strong> ${date} &nbsp;·&nbsp; <strong>Disease focus:</strong> ${disease.label} &nbsp;·&nbsp; <strong>Scenario:</strong> ${scenario.label}</p>

    <h4>1. Executive Summary</h4>
    <p>
      National analysis of ${ranked.length} counties identifies <strong>${critical.length} critical hotspots</strong>
      requiring immediate intervention. The national average ${disease.label.toLowerCase()} risk index stands at
      <strong>${formatPolicyNum(avgRisk)}</strong>, with a mean incidence of
      <strong>${formatPolicyNum(avgInc)} ${disease.unit}</strong>.
      The <strong>${scenario.label}</strong> resource scenario has been selected, directing
      <strong>${Math.round(scenario.hotspotShare * 100)}%</strong> of resources to critical counties.
    </p>

    <h4>2. Highest-Burden Counties</h4>
    <p>
      The three highest-burden counties are <strong>${escapeHtml(top3)}</strong>.
      These counties exhibit elevated ${disease.label.toLowerCase()} incidence combined with
      poor sanitation infrastructure and high climate-driven transmission risk.
      Immediate deployment of <strong>${disease.interventions[0]}</strong> and
      <strong>${disease.interventions[1]}</strong> is recommended.
    </p>

    <h4>3. Vulnerable Population Zones</h4>
    <p>
      Counties with the most critical infrastructure gaps include <strong>${escapeHtml(vuln3)}</strong>.
      These areas rank lowest on combined water access and sanitation indices,
      making populations disproportionately susceptible. Resource scenario weighting
      allocates <strong>${Math.round(scenario.vulnerableShare * 100)}%</strong> of the budget to
      these zones for <strong>${disease.interventions[2]}</strong> and
      <strong>${disease.interventions[3]}</strong>.
    </p>

    <h4>4. Recommended Interventions</h4>
    <p>
      ${disease.interventions.map((iv, i) => `<strong>${i + 1}.</strong> ${escapeHtml(iv)}`).join(" &nbsp; ")}
    </p>

    <h4>5. Resource Allocation Plan</h4>
    <p>
      ${escapeHtml(scenario.description)}
      Critical hotspot counties receive <strong>${Math.round(scenario.hotspotShare * 100)}%</strong>,
      vulnerable regions <strong>${Math.round(scenario.vulnerableShare * 100)}%</strong>,
      and baseline national coverage <strong>${Math.round(scenario.baselineShare * 100)}%</strong>
      of the total ${disease.label} response budget.
    </p>`;
}

/* Downloads */
function downloadPolicyBrief() {
  exportPolicyReportPdf();
}

function downloadGisSnapshot() {
  exportPolicyReportSnapshot();
}


// FUNCTION: exportPolicyReportPdf
// Exports the policy report as a multi-page PDF
// Uses html2canvas for rendering + jsPDF for PDF generation
async function exportPolicyReportPdf() {
  const button = document.getElementById("downloadBriefButton");
  try {
    setExportBusy(button, true, "Generating PDF...");
    const canvas = await capturePolicyReport();
    const jsPdf = window.jspdf?.jsPDF;
    if (!jsPdf) {
      throw new Error("PDF library did not load.");
    }

    const pdf = new jsPdf("p", "mm", "a4");
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const imageWidth = pageWidth - margin * 2;
    const imageHeight = (canvas.height * imageWidth) / canvas.width;
    const imageData = canvas.toDataURL("image/png", 1);

    // Handle multi-page PDF if content spans multiple pages
    let remainingHeight = imageHeight;
    let y = margin;
    pdf.addImage(imageData, "PNG", margin, y, imageWidth, imageHeight);
    remainingHeight -= pageHeight - margin * 2;

    while (remainingHeight > 0) {
      pdf.addPage();
      y = margin - (imageHeight - remainingHeight);
      pdf.addImage(imageData, "PNG", margin, y, imageWidth, imageHeight);
      remainingHeight -= pageHeight - margin * 2;
    }

    pdf.save(getPolicyExportFilename("pdf"));
  } catch (error) {
    alert(`Could not generate PDF: ${error.message}`);
  } finally {
    setExportBusy(button, false, "Download report PDF");
  }
}


// FUNCTION: exportPolicyReportSnapshot
// Exports the report as a PNG image snapshot

async function exportPolicyReportSnapshot() {
  const button = document.getElementById("downloadSnapshotButton");
  try {
    setExportBusy(button, true, "Generating snapshot...");
    const canvas = await capturePolicyReport();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png", 1));
    if (!blob) {
      throw new Error("Browser could not create the PNG image.");
    }
    triggerBlobDownload(getPolicyExportFilename("png"), blob);
  } catch (error) {
    alert(`Could not generate snapshot: ${error.message}`);
  } finally {
    setExportBusy(button, false, "Download report snapshot");
  }
}


// FUNCTION: capturePolicyReport
// Captures the report section as a canvas using html2canvas

async function capturePolicyReport() {
  const report = document.getElementById("policyReportExport");
  if (!report) {
    throw new Error("Report area was not found.");
  }
  if (!window.html2canvas) {
    throw new Error("Snapshot library did not load.");
  }

  // Wait for fonts to load for accurate rendering
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }
  // Invalidate map to ensure tiles are rendered correctly
  if (policyMap) {
    policyMap.invalidateSize();
  }

  return window.html2canvas(report, {
    backgroundColor: "#f4f6f2",
    scale: Math.min(2, window.devicePixelRatio || 1),
    useCORS: true,
    allowTaint: false,
    logging: false,
    ignoreElements: (element) => element.classList?.contains("leaflet-tile"),
  });
}


// FUNCTION: getPolicyExportFilename
// Generates descriptive filenames for exports

function getPolicyExportFilename(extension) {
  const diseaseKey = document.getElementById("policyDiseaseFilter").value;
  const scenarioKey = document.getElementById("policyScenarioFilter").value;
  const disease = PM_DISEASES[diseaseKey].label.toLowerCase();
  const date = new Date().toISOString().slice(0, 10);
  return `geohealth-policy-report-${disease}-${scenarioKey}-${date}.${extension}`;
}


// FUNCTION: setExportBusy
// Toggles button state during export operations

function setExportBusy(button, isBusy, label) {
  if (!button) return;
  button.disabled = isBusy;
  button.textContent = label;
}


// FUNCTION: triggerBlobDownload
// Triggers browser download of a blob

function triggerBlobDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* Ranking helpers  */

// FUNCTION: rankPolicyFeatures
// Sorts counties by disease-specific risk score (descending)

function rankPolicyFeatures(features, diseaseKey) {
  return features
    .map(f => ({ feature: f, risk: calcPolicyRisk(f.properties, diseaseKey) }))
    .sort((a, b) => b.risk - a.risk);
}


// FUNCTION: rankByVulnerability
// Sorts counties by vulnerability score (descending)
// Based on water/sanitation access, density, and PM2.5

function rankByVulnerability(features) {
  return features
    .map(f => ({
      feature: f,
      score: calcVulnerabilityScore(f.properties),
    }))
    .sort((a, b) => b.score - a.score);
}


// FUNCTION: calcPolicyRisk
// Calculates disease-specific risk score (0-100)
// Uses weighted environmental and infrastructure factors

function calcPolicyRisk(p, diseaseKey) {
  const rainfall = pmNormalize(p.prectotcorr_mean, 0, 12);
  const humidity = pmNormalize(p.rh2m_mean, 45, 95);
  const tempSuit = 1 - Math.min(Math.abs((p.t2m_mean || 0) - 24) / 14, 1);
  const pm25 = pmNormalize(p.pm25_mean_annual_exposure, 0, 60);
  const sanRisk = 1 - pmNormalize(p.basic_sanitation_percent, 0, 100);
  const waterRisk = 1 - pmNormalize(p.basic_drinking_water_percent, 0, 100);
  const mobility = pmNormalize(Math.abs((p.longitude || 37.9) - 37.9), 0, 4);

  // Disease-specific weighting of risk factors
  if (diseaseKey === "malaria_incidence_per_1000_at_risk") {
    // Malaria: rainfall, temperature suitability, and humidity are primary drivers
    return pmRound((rainfall * 0.32 + humidity * 0.22 + tempSuit * 0.24 + waterRisk * 0.12 + sanRisk * 0.10) * 100, 1);
  }
  if (diseaseKey === "tb_incidence_per_100k") {
    // TB: PM2.5, mobility, and humidity are primary drivers
    return pmRound((humidity * 0.20 + pm25 * 0.26 + sanRisk * 0.20 + tempSuit * 0.16 + mobility * 0.18) * 100, 1);
  }
  if (diseaseKey === "hiv_prevalence_adults_15_49_percent") {
    // HIV: mobility (cross-border/urban movement), sanitation and water access
    // as proxies for infrastructure-linked vulnerability are primary drivers
    return pmRound((mobility * 0.30 + sanRisk * 0.24 + waterRisk * 0.22 + humidity * 0.12 + pm25 * 0.12) * 100, 1);
  }
  // Fallback so an unrecognised disease key never breaks ranking/sorting
  return 0;
}


// FUNCTION: calcVulnerabilityScore
// Calculates infrastructure vulnerability score (0-100) used to
// rank counties for the "Vulnerable regions" map layer and the
// vulnerable-population section of the policy brief.
// Higher score = poorer sanitation/water access, denser population,
// and higher air-pollution exposure.

function calcVulnerabilityScore(p) {
  const sanRisk    = 1 - pmNormalize(p.basic_sanitation_percent, 0, 100);
  const waterRisk   = 1 - pmNormalize(p.basic_drinking_water_percent, 0, 100);
  const densityRisk = pmNormalize(p.population_density_per_sq_km, 0, 800);
  const pm25Risk     = pmNormalize(p.pm25_mean_annual_exposure, 0, 60);

  return pmRound((sanRisk * 0.35 + waterRisk * 0.35 + densityRisk * 0.15 + pm25Risk * 0.15) * 100, 1);
}
  // HIV: mobility, sanitation risk, and water risk