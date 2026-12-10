"use strict";

const { date, sections } = dashboardData;
const format = new Intl.NumberFormat("en-IN");
const division = document.querySelector("#division");
const search = document.querySelector("#search");
const totals = sections.reduce((sum, row) => ({
  target: sum.target + row.records + row.newBridges + row.newCulverts,
  newBridges: sum.newBridges + row.newBridges,
  newCulverts: sum.newCulverts + row.newCulverts,
  bridges: sum.bridges + row.bridges,
  completed: sum.completed + row.completed,
  culverts: sum.culverts + row.culverts,
  culvertsCompleted: sum.culvertsCompleted + row.culvertsCompleted,
}), { target: 0, newBridges: 0, newCulverts: 0, bridges: 0, completed: 0, culverts: 0, culvertsCompleted: 0 });
const percent = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 2 });

function element(tag, text, className = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

const snapshot = document.querySelector("#snapshot");
snapshot.dateTime = date;
snapshot.textContent = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "long", timeZone: "UTC",
}).format(new Date(date));

for (const [value, label] of [
  [format.format(totals.target), "Bridges and Culverts Target"],
  [format.format(totals.bridges), "Bridges recorded"],
  [format.format(totals.culverts), "Culverts recorded"],
]) {
  const card = element("div", "", "metric");
  card.append(element("strong", value), element("span", label));
  document.querySelector("#metrics").append(card);
}
document.querySelector("#progress-summary").textContent =
  `${percent.format((totals.bridges + totals.culverts) / totals.target)} of target recorded · ${format.format(totals.completed)} bridges complete · ${format.format(totals.culvertsCompleted)} culverts complete · ${format.format(totals.newBridges)} new bridges · ${format.format(totals.newCulverts)} new culverts`;

const counts = new Map();
for (const row of sections) {
  const count = counts.get(row.division) ?? { target: 0, recorded: 0 };
  count.target += row.records + row.newBridges + row.newCulverts;
  count.recorded += row.bridges + row.culverts;
  counts.set(row.division, count);
}
for (const name of [...counts.keys()].sort()) {
  division.add(new Option(name, name));
}
const recordedRate = count => count.recorded / count.target;
for (const [name, count] of [...counts].sort((a, b) =>
  recordedRate(b[1]) - recordedRate(a[1]) || a[0].localeCompare(b[0])
)) {
  const button = element("button", "", "bar");
  button.type = "button";
  button.dataset.division = name;
  const track = element("span", "", "track");
  const fill = element("span", "", "fill");
  const progress = 100 * recordedRate(count);
  fill.style.width = progress ? `max(3px, ${Math.min(progress, 100)}%)` : "0";
  track.append(fill);
  button.append(element("span", name), track,
    element("span", `${format.format(count.recorded)} / ${format.format(count.target)}`, "number"));
  button.addEventListener("click", () => {
    division.value = division.value === name ? "" : name;
    render();
  });
  document.querySelector("#division-bars").append(button);
}

function render() {
  const query = search.value.trim().toLowerCase();
  const shown = sections.filter(row =>
    (!division.value || division.value === row.division)
    && `${row.section} ${row.subdivision}`.toLowerCase().includes(query)
  );
  const body = document.querySelector("#section-rows");
  body.replaceChildren();
  for (const row of shown) {
    const tr = document.createElement("tr");
    tr.append(
      element("td", row.section),
      element("td", row.subdivision),
      element("td", row.division),
      element("td", format.format(row.records + row.newBridges + row.newCulverts), "number"),
      element("td", format.format(row.bridges), "number"),
      element("td", format.format(row.completed), "number"),
      element("td", format.format(row.culverts), "number"),
      element("td", format.format(row.newBridges), "number"),
      element("td", format.format(row.newCulverts), "number"),
    );
    body.append(tr);
  }
  document.querySelector("#results").textContent =
    `Showing ${shown.length} of ${sections.length} sections · ${format.format(shown.reduce((sum, row) => sum + row.bridges, 0))} bridges recorded · ${format.format(shown.reduce((sum, row) => sum + row.culverts, 0))} culverts recorded`;
  for (const button of document.querySelectorAll(".bar")) {
    button.setAttribute("aria-pressed", String(button.dataset.division === division.value));
  }
}

division.addEventListener("change", render);
search.addEventListener("input", render);
render();

const structureDivision = document.querySelector("#structure-division");
const structureSection = document.querySelector("#structure-section");
const structureType = document.querySelector("#structure-type");
const structureSearch = document.querySelector("#structure-search");
const structureRows = document.querySelector("#structure-rows");
for (const name of [...counts.keys()].sort()) {
  structureDivision.add(new Option(name, name));
}

function renderStructures() {
  const section = sections[Number(structureSection.value)];
  const query = structureSearch.value.trim().toLowerCase();
  const shown = (section?.structures ?? []).filter(row =>
    (!structureType.value || row.type === structureType.value)
    && row.name.toLowerCase().includes(query)
  );
  structureRows.replaceChildren();
  for (const row of shown) {
    const tr = document.createElement("tr");
    const bridge = row.type === "bridge";
    const point = (required, name) => {
      if (!required) return "—";
      return row.points.includes(name) ? "Recorded" : "Pending";
    };
    tr.append(
      element("td", row.name),
      element("td", bridge ? "Bridge" : "Culvert"),
      element("td", row.new ? "New" : "Baseline"),
      element("td", point(bridge, "start")),
      element("td", point(bridge, "end")),
      element("td", point(!bridge, "central")),
      element("td", row.status),
    );
    structureRows.append(tr);
  }
  document.querySelector("#structure-results").textContent =
    `${section?.section ?? "Section"} · ${shown.length} structures shown · ${shown.filter(row => row.status === "Complete").length} complete`;
}

function updateStructureSections() {
  structureSection.replaceChildren();
  const options = sections.map((row, index) => ({ row, index }))
    .filter(({ row }) => !structureDivision.value || row.division === structureDivision.value)
    .sort((a, b) => a.row.section.localeCompare(b.row.section));
  for (const { row, index } of options) {
    structureSection.add(new Option(row.section, index));
  }
  renderStructures();
}

for (const button of document.querySelectorAll(".views button")) {
  button.addEventListener("click", () => {
    for (const tab of document.querySelectorAll(".views button")) {
      const active = tab === button;
      tab.setAttribute("aria-pressed", String(active));
      document.querySelector(`#${tab.dataset.view}-view`).hidden = !active;
    }
  });
}
structureDivision.addEventListener("change", updateStructureSections);
structureSection.addEventListener("change", renderStructures);
structureType.addEventListener("change", renderStructures);
structureSearch.addEventListener("input", renderStructures);
updateStructureSections();
