const mapWidth = 720;
const mapHeight = 800;
const chartRadius = 12;
const partiesInCharts = 6;

const partyColors = new Map([
  ["CDU", "#272a2e"],
  ["GRÜNE", "#69a843"],
  ["SPD", "#e33b4c"],
  ["AfD", "#1689cf"],
  ["FDP", "#efbd31"],
  ["DIE LINKE", "#bd3d87"],
  ["FREIE WÄHLER", "#ed7d35"],
  ["Tierschutzpartei", "#8d5ca6"],
  ["Die PARTEI", "#9d3441"],
  ["Volt", "#5a43a4"],
  ["ÖDP", "#b3a32f"]
]);

const fallbackColors = d3.schemeTableau10;
const chartSvg = d3.select("#map")
  .attr("viewBox", `0 0 ${mapWidth} ${mapHeight}`)
  .attr("preserveAspectRatio", "xMidYMid meet");
const errorMessage = document.querySelector("#load-error");
const tooltip = document.querySelector("#tooltip");
const numberFormat = new Intl.NumberFormat("de-DE");
let fallbackColorIndex = 0;

function colorForParty(party) {
  if (!partyColors.has(party)) {
    partyColors.set(party, fallbackColors[fallbackColorIndex % fallbackColors.length]);
    fallbackColorIndex += 1;
  }
  return partyColors.get(party);
}

function parseVotes(value) {
  const parsed = Number(String(value ?? "").trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function voteField(party, voteType) {
  return `${party} ${voteType}`;
}

function normalizeDistrictName(name) {
  return name.replace(/^Kassel-Stadt (?=I$|II$)/, "Kassel ");
}

function chartValues(result, topParties) {
  const topSet = new Set(topParties);
  const values = topParties.map((party) => ({
    party,
    value: parseVotes(result[voteField(party, result.chartType)])
  }));
  const otherVotes = result.parties
    .filter((party) => !topSet.has(party))
    .reduce((sum, party) => sum + parseVotes(result[voteField(party, result.chartType)]), 0);

  if (otherVotes > 0) values.push({ party: "Weitere Parteien", value: otherVotes });
  return values.filter((entry) => entry.value > 0);
}

function formatPercent(value, total) {
  if (!total) return "0 %";
  return `${(value / total * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %`;
}

function appendLegend(target, items) {
  const container = d3.select(target);
  container.selectAll("*").remove();
  container.selectAll(".legend-item")
    .data(items)
    .join("div")
    .attr("class", "legend-item")
    .each(function (item) {
      const row = d3.select(this);
      row.append("span")
        .attr("class", "legend-swatch")
        .style("background-color", item.color);
      row.append("span").text(item.label);
    });
}

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
  document.querySelector("#district-count").textContent = "";
}

function showTooltip(result, event) {
  const voteType = document.querySelector("#vote-type").value;
  const votes = result.parties
    .map((party) => ({ party, value: parseVotes(result[voteField(party, voteType)]) }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value);
  const total = votes.reduce((sum, entry) => sum + entry.value, 0);
  const topShares = votes.slice(0, 3)
    .map((entry) => `${entry.party} ${formatPercent(entry.value, total)}`)
    .join(" · ");

  tooltip.replaceChildren();
  const title = document.createElement("h4");
  title.textContent = result.name;
  tooltip.append(title);

  const winner = document.createElement("p");
  winner.className = "tooltip-winner";
  const swatch = document.createElement("span");
  swatch.className = "tooltip-swatch";
  swatch.style.backgroundColor = colorForParty(result.winner);
  const winnerText = document.createElement("span");
  winnerText.textContent = `${result.winner} gewinnt die Wahlkreisstimme`;
  winner.append(swatch, winnerText);
  tooltip.append(winner);

  const shares = document.createElement("p");
  shares.className = "tooltip-shares";
  shares.textContent = `${voteType}: ${topShares}`;
  tooltip.append(shares);

  tooltip.hidden = false;
  moveTooltip(event);
}

function moveTooltip(event) {
  const frame = document.querySelector(".map-frame").getBoundingClientRect();
  const pointerX = Number.isFinite(event.clientX) ? event.clientX : frame.left + 12;
  const pointerY = Number.isFinite(event.clientY) ? event.clientY : frame.top + 12;
  const left = Math.min(
    Math.max(8, pointerX - frame.left),
    frame.width - tooltip.offsetWidth - 8
  );
  const top = Math.min(
    Math.max(8, pointerY - frame.top),
    frame.height - tooltip.offsetHeight - 8
  );
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function hideTooltip() {
  tooltip.hidden = true;
}

function showPieChart(name) {
  chartSvg.selectAll(".pie-chart")
    .classed("is-visible", (result) => result.name === name);
}

function hidePieChart(name) {
  chartSvg.selectAll(".pie-chart")
    .filter((result) => result.name === name)
    .classed("is-visible", false);
}

function renderPieCharts(features, projection, voteType) {
  const totals = new Map();
  features.forEach((feature) => {
    feature.result.parties.forEach((party) => {
      const key = voteField(party, voteType);
      totals.set(party, (totals.get(party) || 0) + parseVotes(feature.result[key]));
    });
  });
  const topParties = [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, partiesInCharts)
    .map(([party]) => party);

  const pieData = features.map((feature) => ({
    ...feature.result,
    chartType: voteType,
    values: chartValues({ ...feature.result, chartType: voteType }, topParties)
  }));
  const pie = d3.pie()
    .sort(null)
    .value((entry) => entry.value);
  const arc = d3.arc().innerRadius(0).outerRadius(chartRadius);
  const path = d3.geoPath(projection);

  const charts = chartSvg.selectAll(".pie-chart")
    .data(pieData, (result) => result.name)
    .join("g")
    .attr("class", "pie-chart")
    .attr("transform", (result) => {
      const center = path.centroid(result.feature);
      return `translate(${center[0]},${center[1]})`;
    });

  charts.selectAll(".pie-slice")
    .data((result) => pie(result.values), (entry) => entry.data.party)
    .join("path")
    .attr("class", "pie-slice")
    .attr("d", arc)
    .attr("fill", (entry) => entry.data.party === "Weitere Parteien"
      ? "#d7dcd6"
      : colorForParty(entry.data.party));

  charts.selectAll(".pie-center")
    .data([null])
    .join("circle")
    .attr("class", "pie-center")
    .attr("r", 1.8);

  const pieLegend = topParties.map((party) => ({ label: party, color: colorForParty(party) }));
  if (features.some((feature) => feature.result.parties.some((party) => !topParties.includes(party)))) {
    pieLegend.push({ label: "Weitere Parteien", color: "#d7dcd6" });
  }
  appendLegend("#pie-legend", pieLegend);
}

async function initialize() {
  try {
    const [geoData, csvText] = await Promise.all([
      d3.json("Daten/Daten/hessen84.json"),
      d3.text("Daten/Daten/Wahlergebnisse_Landtagswahl.csv")
    ]);

    const firstLineEnd = csvText.indexOf("\n");
    if (firstLineEnd < 0) throw new Error("Die Wahldatei enthält keine Kopfzeile.");
    const rows = d3.dsvFormat(";").parse(csvText.slice(firstLineEnd + 1));
    const districtRows = rows.filter((row) => row.Gebietstyp === "WK");
    const byName = new Map(districtRows.map((row) => [
      normalizeDistrictName(row.Gebietsbezeichnung.trim()),
      row
    ]));
    const features = geoData.features;
    const missingNames = [];

    features.forEach((feature) => {
      const name = feature.properties.LWK_NAME.trim();
      const row = byName.get(normalizeDistrictName(name));
      if (!row) {
        missingNames.push(name);
        return;
      }

      const parties = Object.keys(row)
        .filter((key) => key.endsWith(" Wahlkreisstimmen"))
        .map((key) => key.slice(0, -" Wahlkreisstimmen".length))
        .filter((party) => party !== "gültige" && party !== "ungültige");

      feature.result = {
        name,
        winner: (row["Wahlkreis gewonnen: Wahlvorschlag"] || "").trim() || "Unbekannt",
        parties,
        ...row,
        feature
      };
    });

    const matchedFeatures = features.filter((feature) => feature.result);
    if (!matchedFeatures.length) throw new Error("Es konnten keine Wahldaten den Wahlkreisen zugeordnet werden.");
    if (missingNames.length) {
      throw new Error(`Für ${missingNames.length} Wahlkreis(e) fehlen Wahldaten: ${missingNames.join(", ")}.`);
    }

    const projection = d3.geoMercator()
      .fitExtent([[24, 24], [mapWidth - 24, mapHeight - 24]], {
        type: "FeatureCollection",
        features: matchedFeatures
      });
    const path = d3.geoPath(projection);

    chartSvg.insert("g", ".pie-chart")
      .attr("class", "district-layer")
      .selectAll(".district")
      .data(matchedFeatures)
      .join("path")
      .attr("class", "district")
      .attr("d", path)
      .attr("fill", (feature) => colorForParty(feature.result.winner))
      .attr("tabindex", 0)
      .attr("aria-label", (feature) => `${feature.result.name}: ${feature.result.winner}`)
      .on("mouseenter focus", (event, feature) => {
        showPieChart(feature.result.name);
        showTooltip(feature.result, event);
      })
      .on("mousemove", moveTooltip)
      .on("mouseleave blur", (event, feature) => {
        hidePieChart(feature.result.name);
        hideTooltip();
      });

    const winners = [...new Set(matchedFeatures.map((feature) => feature.result.winner))]
      .sort((a, b) => a.localeCompare(b, "de"));
    appendLegend("#winner-legend", winners.map((party) => ({
      label: party,
      color: colorForParty(party)
    })));

    document.querySelector("#district-count").innerHTML =
      `<strong>${matchedFeatures.length} Wahlkreise</strong> · Hessen`;
    document.querySelector("#vote-type").addEventListener("change", (event) => {
      renderPieCharts(matchedFeatures, projection, event.target.value);
      hideTooltip();
    });
    renderPieCharts(matchedFeatures, projection, document.querySelector("#vote-type").value);
  } catch (error) {
    showError(`Die Visualisierung konnte nicht geladen werden. ${error.message} Bitte starte die Seite über einen lokalen Webserver.`);
    console.error(error);
  }
}

initialize();
