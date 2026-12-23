const SVG_NS = "http://www.w3.org/2000/svg";
const mapElement = document.querySelector("#map");
const cellsLayer = document.querySelector("#cells-layer");
const sitesLayer = document.querySelector("#sites-layer");
const tellsLayer = document.querySelector("#tells-layer");
const listElement = document.querySelector("#tell-list");
const detailsElement = document.querySelector("#details");
const totalElement = document.querySelector("#tell-total");
const statusElement = document.querySelector("#map-status");

let data;
let selectedIndex = -1;

function svgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function screenPoint(point) {
  return { x: Number(point.y), y: -Number(point.x) };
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
  const padding = size * 2;
  const minX = Math.min(...bounds.map(point => point[0])) - padding;
  const maxX = Math.max(...bounds.map(point => point[0])) + padding;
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

  sitesLayer.replaceChildren();
  for (const site of data.sites) {
    const point = screenPoint(site);
    sitesLayer.append(svgElement("circle", { class: "site-marker", cx: point.x, cy: point.y, r: size * 0.19 }));
    const label = svgElement("text", { class: "site-label", x: point.x, y: point.y });
    label.textContent = site.label;
    sitesLayer.append(label);
  }
  renderTellMarkers(size);
}

function renderTellMarkers(size = Number(data.grid_size) || 200) {
  tellsLayer.replaceChildren();
  data.tells.forEach((tell, index) => {
    const point = screenPoint(tell.spot);
    const marker = svgElement("circle", {
      class: `tell-marker${index === selectedIndex ? " selected" : ""}`,
      cx: point.x,
      cy: point.y,
      r: size * (index === selectedIndex ? 0.28 : 0.19),
      tabindex: "0",
      role: "button",
      "aria-label": `${tell.agent} ${tell.ability}, ${tell.area}`,
    });
    marker.addEventListener("click", () => selectTell(index));
    marker.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectTell(index);
      }
    });
    tellsLayer.append(marker);
  });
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
  heading.textContent = `${tell.agent} · ${tell.ability}`;
  const area = document.createElement("p");
  area.textContent = `${tell.area} · player stood at x ${tell.spot.x}, y ${tell.spot.y}`;
  const counts = document.createElement("div");
  counts.className = "count-grid";
  for (const label of ["older", "newer", "pistol", "low", "full"]) {
    counts.append(countCard(label, tell[label]));
  }
  detailsElement.append(heading, area, counts);
}

function renderList() {
  listElement.replaceChildren();
  totalElement.textContent = `${data.tells.length} tells`;
  if (!data.tells.length) {
    const empty = document.createElement("p");
    empty.className = "empty-list";
    empty.textContent = "No repeated early defensive casts met the current threshold.";
    listElement.append(empty);
    return;
  }

  data.tells.forEach((tell, index) => {
    const button = document.createElement("button");
    button.className = "tell-button";
    button.type = "button";
    button.setAttribute("aria-pressed", String(index === selectedIndex));
    const title = document.createElement("span");
    title.className = "tell-title";
    title.textContent = `${tell.agent} · ${tell.ability}`;
    const area = document.createElement("span");
    area.className = "tell-area";
    area.textContent = tell.area;
    button.append(title, area);
    button.addEventListener("click", () => selectTell(index));
    listElement.append(button);
  });
}

function selectTell(index) {
  selectedIndex = index;
  const tell = data.tells[index];
  renderList();
  renderDetails(tell);
  renderTellMarkers();
}

async function loadData() {
  try {
    const response = await fetch("lotus.json");
    if (!response.ok) throw new Error(`Could not load lotus.json (${response.status})`);
    data = await response.json();
    renderMap();
    renderList();
    statusElement.textContent = `${data.cells.length} occupied cells · ${data.sites.length} bomb sites`;
    if (data.tells.length) selectTell(0);
  } catch (error) {
    statusElement.classList.add("error");
    statusElement.textContent = "Map data is not available. Run tells.py to generate web/lotus.json.";
    listElement.replaceChildren();
    const message = document.createElement("p");
    message.className = "empty-list";
    message.textContent = "Generate the aggregate data file, then reload this page.";
    listElement.append(message);
    totalElement.textContent = "—";
    console.error(error);
  }
}

loadData();