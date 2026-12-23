const SVG_NS = "http://www.w3.org/2000/svg";
const mapElement = document.querySelector("#map");
const cellsLayer = document.querySelector("#cells-layer");
const sitesLayer = document.querySelector("#sites-layer");
const tellsLayer = document.querySelector("#tells-layer");
const selectedTellLayer = document.querySelector("#selected-tell-layer");
const listElement = document.querySelector("#tell-list");
const showAllButton = document.querySelector("#show-all");
const detailsElement = document.querySelector("#details");
const totalElement = document.querySelector("#tell-total");
const statusElement = document.querySelector("#map-status");
const agentFilterElement = document.querySelector("#agent-filter");
const operatorListElement = document.querySelector("#operator-list");

let data;
let selectedIndex = -1;
let selectedAgent = "";
let showAllTells = false;
const INITIAL_TELL_COUNT = 8;

function svgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function screenPoint(point) {
  return { x: Number(point.y), y: -Number(point.x) };
}

function siteAnchor(site, unitsPerPixel) {
  const point = screenPoint(site);
  return { x: point.x, y: point.y - 40 * unitsPerPixel };
}

function mapUnitsPerPixel() {
  const [,, width, height] = mapElement.getAttribute("viewBox").trim().split(/\s+/).map(Number);
  const bounds = mapElement.getBoundingClientRect();
  const scale = Math.min(bounds.width / width, bounds.height / height);
  return scale > 0 ? 1 / scale : 1;
}

function visibleTells() {
  const tells = filteredTells();
  return showAllTells ? tells : tells.slice(0, INITIAL_TELL_COUNT);
}

function filteredTells() {
  return selectedAgent ? data.tells.filter(tell => tell.agent === selectedAgent) : data.tells;
}

function renderMap() {
  const size = Number(data.grid_size) || 200;
  const bounds = [];

  for (const cell of data.cells) {
    const x = Number(cell.x);
    const y = Number(cell.y);
    bounds.push([y, -(x + size)], [y + size, -x]);
  }
  for (const point of [...data.sites, ...data.tells.map(tell => tell.spot)]) {
    const screen = screenPoint(point);
    bounds.push([screen.x, screen.y]);
  }
  const padding = Math.max(size * 2, 1000);
  const minX = Math.min(...bounds.map(point => point[0])) - padding;
  const maxX = Math.max(...bounds.map(point => point[0])) + padding + 3600;
  const minY = Math.min(...bounds.map(point => point[1])) - padding;
  const maxY = Math.max(...bounds.map(point => point[1])) + padding;
  mapElement.setAttribute("viewBox", `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);

  cellsLayer.replaceChildren();
  for (const cell of data.cells) {
    cellsLayer.append(svgElement("rect", {
      class: "map-cell",
      x: cell.y,
      y: -(Number(cell.x) + size),
      width: size,
      height: size,
    }));
  }

  const unitsPerPixel = mapUnitsPerPixel();
  sitesLayer.replaceChildren();
  for (const site of data.sites) {
    const point = siteAnchor(site, unitsPerPixel);
    sitesLayer.append(svgElement("circle", { class: "site-marker", cx: point.x, cy: point.y, r: 23 * unitsPerPixel }));
    const label = svgElement("text", {
      class: "site-label",
      x: point.x,
      y: point.y,
      "font-size": 30 * unitsPerPixel,
    });
    label.textContent = site.label;
    sitesLayer.append(label);
  }
  renderTellMarkers();
}

function renderTellMarkers() {
  const unitsPerPixel = mapUnitsPerPixel();
  tellsLayer.replaceChildren();
  selectedTellLayer.replaceChildren();
  visibleTells().forEach((tell, index) => {
    const point = screenPoint(tell.spot);
    const selected = index === selectedIndex;
    const markerGroup = svgElement("g", {
      class: selected ? "tell-marker-group selected-tell-group" : "tell-marker-group",
      tabindex: "0",
      role: "button",
      "aria-label": `${tellName(tell)}, ${tell.area}`,
    });
    if (selected) {
      markerGroup.append(svgElement("circle", {
        class: "tell-marker-halo",
        cx: point.x,
        cy: point.y,
        r: 14 * unitsPerPixel,
      }));
    }
    const marker = svgElement("circle", {
      class: `tell-marker${selected ? " selected" : ""}`,
      cx: point.x,
      cy: point.y,
      r: (selected ? 10 : 5) * unitsPerPixel,
    });
    markerGroup.append(marker);
    if (selected) {
      const placement = labelPosition(tell, point, unitsPerPixel);
      const label = svgElement("text", {
        class: "tell-marker-label",
        x: placement.x,
        y: placement.y,
        "text-anchor": placement.anchor,
        "font-size": 14 * unitsPerPixel,
        "dominant-baseline": "central",
      });
      label.textContent = displayName(tell.ability);
      markerGroup.append(label);
    }
    markerGroup.addEventListener("click", () => selectTell(index));
    markerGroup.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectTell(index);
      }
    });
    (selected ? selectedTellLayer : tellsLayer).append(markerGroup);
  });
}

function labelPosition(tell, point, unitsPerPixel) {
  const label = displayName(tell.ability);
  const width = Math.max(14, label.length * 14 * 0.75) + 4;
  const height = 14 * 1.35 + 4;
  const candidates = [];
  for (const offset of [34, 48, 68, 96, 140, 200]) {
    candidates.push(
      { x: point.x + offset * unitsPerPixel, y: point.y, anchor: "start" },
      { x: point.x - offset * unitsPerPixel, y: point.y, anchor: "end" },
      { x: point.x, y: point.y - (offset + height / 2) * unitsPerPixel, anchor: "middle" },
      { x: point.x, y: point.y + (offset + height / 2) * unitsPerPixel, anchor: "middle" },
    );
  }
  const clearOfSites = candidate => data.sites.every(site => {
    const center = siteAnchor(site, unitsPerPixel);
    const centerX = center.x / unitsPerPixel;
    const centerY = center.y / unitsPerPixel;
    const left = candidate.x / unitsPerPixel - (candidate.anchor === "end" ? width : 0);
    const right = left + width;
    const top = candidate.y / unitsPerPixel - height / 2;
    const bottom = top + height;
    const nearestX = Math.max(left, Math.min(centerX, right));
    const nearestY = Math.max(top, Math.min(centerY, bottom));
    return Math.hypot(nearestX - centerX, nearestY - centerY) > 27;
  });
  return candidates.find(clearOfSites) || candidates[candidates.length - 1];
}

function displayName(value) {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, character => character.toUpperCase());
}

function tellName(tell) {
  return `${displayName(tell.agent)}: ${displayName(tell.ability)}`;
}

function tellTrend(tell) {
  const older = tell.older;
  const newer = tell.newer;
  if (!older.total || !newer.total) return "Held";

  const difference = newer.count * older.total - older.count * newer.total;
  if (Math.abs(difference) * 10 < newer.total * older.total) return "Held";
  return difference > 0 ? "Grew" : "Faded";
}

function trendBadge(tell) {
  const label = tellTrend(tell);
  const badge = document.createElement("span");
  badge.className = `trend trend-${label.toLowerCase()}`;
  badge.textContent = label;
  return badge;
}

function countCard(label, value) {
  const card = document.createElement("div");
  card.className = "count-card";
  const name = document.createElement("span");
  name.className = "count-label";
  name.textContent = label;
  const count = document.createElement("span");
  count.className = "count-value";
  count.textContent = `${value.count} of ${value.total}`;
  card.append(name, count);
  return card;
}

function renderDetails(tell) {
  detailsElement.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = tellName(tell);
  const area = document.createElement("p");
  area.className = "tell-area";
  area.textContent = tell.area;
  const newer = document.createElement("p");
  newer.className = "newer-summary";
  newer.textContent = `Newer: ${tell.newer.count} of ${tell.newer.total} rounds `;
  newer.append(trendBadge(tell));
  const counts = document.createElement("div");
  counts.className = "count-grid";
  for (const label of ["older", "newer", "pistol", "low", "full"]) {
    counts.append(countCard(label, tell[label]));
  }
  detailsElement.append(heading, area, newer, counts);
}

function renderList() {
  listElement.replaceChildren();
  const tells = filteredTells();
  totalElement.textContent = `Top ${Math.min(INITIAL_TELL_COUNT, tells.length)} of ${tells.length}`;
  showAllButton.hidden = tells.length <= INITIAL_TELL_COUNT;
  showAllButton.textContent = showAllTells ? "Show top 8" : "Show all";
  if (!tells.length) {
    const empty = document.createElement("p");
    empty.className = "empty-list";
    empty.textContent = data.tells.length
      ? `No tells for ${displayName(selectedAgent)}.`
      : "No repeated early defensive casts met the current threshold.";
    listElement.append(empty);
    return;
  }

  visibleTells().forEach((tell, index) => {
    const button = document.createElement("button");
    button.className = "tell-button";
    button.type = "button";
    button.setAttribute("aria-pressed", String(index === selectedIndex));
    const title = document.createElement("span");
    title.className = "tell-title";
    title.textContent = tellName(tell);
    const area = document.createElement("span");
    area.className = "tell-area";
    area.textContent = tell.area;
    const meta = document.createElement("span");
    meta.className = "tell-meta";
    const newer = document.createElement("span");
    newer.className = "tell-newer";
    newer.textContent = `Newer ${tell.newer.count} of ${tell.newer.total}`;
    meta.append(area, newer, trendBadge(tell));
    button.append(title, meta);
    button.addEventListener("click", () => selectTell(index));
    listElement.append(button);
  });
}

function fillAgentFilter() {
  const agents = [...new Set(data.tells.map(tell => tell.agent))]
    .sort((a, b) => displayName(a).localeCompare(displayName(b)));
  agentFilterElement.replaceChildren(new Option("All agents", ""));
  for (const agent of agents) agentFilterElement.add(new Option(displayName(agent), agent));
  agentFilterElement.value = "";
  selectedAgent = "";
}

function renderOperators() {
  operatorListElement.replaceChildren();
  const operators = Array.isArray(data.operators) ? data.operators : [];
  if (!operators.length) {
    const empty = document.createElement("p");
    empty.className = "operator-empty";
    empty.textContent = "No defence Operator rounds recorded.";
    operatorListElement.append(empty);
    return;
  }
  for (const total of operators) {
    const row = document.createElement("div");
    row.className = "operator-row";
    const agent = document.createElement("span");
    agent.textContent = displayName(total.agent);
    const count = document.createElement("strong");
    count.textContent = String(total.count);
    row.append(agent, count);
    operatorListElement.append(row);
  }
}

function renderEmptyDetails() {
  detailsElement.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = "No tell selected";
  const message = document.createElement("p");
  message.textContent = "Choose another agent to see a tell and its round counts.";
  detailsElement.append(heading, message);
}

showAllButton.addEventListener("click", () => {
  showAllTells = !showAllTells;
  if (!showAllTells && selectedIndex >= INITIAL_TELL_COUNT) selectedIndex = 0;
  renderList();
  if (selectedIndex >= 0) {
    renderDetails(filteredTells()[selectedIndex]);
    renderTellMarkers();
  }
});

agentFilterElement.addEventListener("change", () => {
  selectedAgent = agentFilterElement.value;
  showAllTells = false;
  selectedIndex = filteredTells().length ? 0 : -1;
  renderList();
  if (selectedIndex >= 0) renderDetails(filteredTells()[selectedIndex]);
  else renderEmptyDetails();
  renderTellMarkers();
});

// Generic advice by ability type, not something measured from the data
const COUNTERS = [
  [/trapwire|cyber cage|cyber-cage|alarmbot|turret|sonic|razorvine|shear|nanoswarm|barrier/i,
   "Clear this area with utility before entering."],
  [/recon|haunt|spycam|drone|trailblazer|prowler/i,
   "Expect early scouting. Break it or wait before moving in."],
  [/cover|cloud|screen|nebula|smoke|stars/i,
   "Expect a blocked sightline. Plan the entry around it."],
];

function cardTells() {
  // Enough rounds, not faded, and not something they do almost every round
  const rate = part => part.count / part.total;
  return data.tells
    .filter(tell => tell.older.total >= 10 && tell.newer.total >= 10)
    .filter(tell => tellTrend(tell) !== "Faded" && rate(tell.newer) >= 0.3)
    .filter(tell => !(rate(tell.older) >= 0.9 && rate(tell.newer) >= 0.9))
    .sort((a, b) => rate(b.newer) - rate(a.newer))
    .slice(0, 3);
}

function addText(parent, tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

function openCard() {
  const card = document.querySelector("#card");
  card.replaceChildren();
  addText(card, "h2", `${document.querySelector("#data-label").textContent}`);
  addText(card, "p", `${displayName(data.map)}: ${data.games} games` +
    (data.games < 5 ? " (small sample)" : ""));
  const tells = cardTells();
  const list = addText(card, "ol", "");
  for (const tell of tells) {
    const item = addText(list, "li", "");
    addText(item, "strong", `${tellName(tell)}, ${tell.area}`);
    addText(item, "p", `Newer games: ${tell.newer.count} of ${tell.newer.total} rounds. ` +
      `Older: ${tell.older.count} of ${tell.older.total}. ` +
      `Pistol: ${tell.pistol.count} of ${tell.pistol.total}.`);
    const counter = COUNTERS.find(([pattern]) => pattern.test(tell.ability));
    if (counter) addText(item, "p", `Suggestion: ${counter[1]}`);
  }
  if (!tells.length) addText(card, "p", "No tell is reliable enough for this map yet.");
  addText(card, "p", "Selection: 10 or more rounds in each half, not faded, " +
    "seen in at least 30% of newer rounds, near-automatic casts left out. " +
    "Suggestions are general advice, not measured results.").className = "card-note";
  const actions = addText(card, "div", "");
  actions.className = "card-actions";
  addText(actions, "button", "Print").addEventListener("click", () => window.print());
  addText(actions, "button", "Close").addEventListener("click", () => card.close());
  card.showModal();
}

document.querySelector("#card-open").addEventListener("click", () => data && openCard());

function selectTell(index) {
  const tells = filteredTells();
  if (index < 0 || index >= tells.length) return;
  selectedIndex = index;
  const tell = tells[index];
  renderList();
  renderDetails(tell);
  renderTellMarkers();
}

async function loadData(team, name) {
  selectedIndex = -1;
  showAllTells = false;
  statusElement.classList.remove("error");
  const title = displayName(name);
  const teamName = teams[team].name;
  document.title = `${title} — ${teamName} defence tells`;
  document.querySelector("#data-label").textContent = `${teamName} defence`;
  document.querySelector(".page-header .eyebrow").textContent = `VALORANT · ${title.toUpperCase()}`;
  document.querySelector("#map-heading").textContent = `${title} map`;
  mapElement.setAttribute("aria-label", `${title} map with bomb sites and tell spots`);
  mapElement.querySelector("title").textContent = `${title} map`;
  mapElement.querySelector("desc").textContent = `Bomb sites and repeated player positions on ${title}.`;
  try {
    const response = await fetch(`${team}/${name}.json`);
    if (!response.ok) throw new Error(`Could not load ${name}.json (${response.status})`);
    data = await response.json();
    fillAgentFilter();
    renderMap();
    renderList();
    renderOperators();
    const small = data.games < 5;
    document.querySelector("#data-label").textContent =
      `${teamName} defence, ${data.first} to ${data.last}`;
    statusElement.classList.toggle("error", small);
    statusElement.textContent = small
      ? `Small sample: only ${data.games} games. Treat these as leads, not proven habits.`
      : `${data.games} games. Select a tell to highlight its player position.`;
    if (data.tells.length) selectTell(0);
  } catch (error) {
    statusElement.classList.add("error");
    statusElement.textContent = "Map data is not available. Run tells.py to generate web/lotus.json.";
    listElement.replaceChildren();
    const message = document.createElement("p");
    message.className = "empty-list";
    message.textContent = "Generate the aggregate data file, then reload this page.";
    listElement.append(message);
    operatorListElement.replaceChildren();
    totalElement.textContent = "—";
    console.error(error);
  }
}

let teams = {};

function fillMaps() {
  const teamSelect = document.querySelector("#team-select");
  const mapSelect = document.querySelector("#map-select");
  const previous = mapSelect.value;
  const maps = teams[teamSelect.value].maps;
  mapSelect.replaceChildren(...maps.map(name => new Option(displayName(name), name)));
  mapSelect.value = maps.includes(previous) ? previous : maps.includes("lotus") ? "lotus" : maps[0];
  loadData(teamSelect.value, mapSelect.value);
}

async function start() {
  const teamSelect = document.querySelector("#team-select");
  const mapSelect = document.querySelector("#map-select");
  try {
    const response = await fetch("teams.json");
    if (!response.ok) throw new Error(`Could not load teams.json (${response.status})`);
    teams = await response.json();
  } catch (error) {
    statusElement.classList.add("error");
    statusElement.textContent = "Team data is not available. Run build.py.";
    console.error(error);
    return;
  }
  for (const [slug, team] of Object.entries(teams)) teamSelect.add(new Option(team.name, slug));
  if (teams.cloud9) teamSelect.value = "cloud9";
  teamSelect.addEventListener("change", fillMaps);
  mapSelect.addEventListener("change", () => loadData(teamSelect.value, mapSelect.value));
  fillMaps();
}

start();