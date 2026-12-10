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
    const sectionCell = element("td", "");
    const sectionLink = element("button", row.section, "section-link");
    sectionLink.type = "button";
    sectionLink.addEventListener("click", () => {
      structureDivision.value = row.division;
      updateStructureSections();
      structureSection.value = String(sections.indexOf(row));
      structureType.value = "";
      structureStatus.value = "";
      structureSearch.value = "";
      renderStructures();
      document.querySelector('[data-view="structures"]').click();
      document.querySelector("#structures-title").focus();
    });
    sectionCell.append(sectionLink);
    tr.append(
      sectionCell,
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
const structureStatus = document.querySelector("#structure-status");
const structureSearch = document.querySelector("#structure-search");
const structureRows = document.querySelector("#structure-rows");
const expandStructures = document.querySelector("#expand-structures");
const collapseStructures = document.querySelector("#collapse-structures");
for (const name of [...counts.keys()].sort()) {
  structureDivision.add(new Option(name, name));
}

function renderStructures() {
  const section = sections[Number(structureSection.value)];
  const query = structureSearch.value.trim().toLowerCase();
  const structures = section?.structures ?? [];
  const status = structureStatus.value;
  const shown = structures.filter(row =>
    (!structureType.value || row.type === structureType.value)
    && (!status || (status === "incomplete" ? row.status !== "Complete" : row.status === status))
    && (row.name.toLowerCase().includes(query)
      || Object.values(row.points).flat().some(id => id.toLowerCase().includes(query)))
  );
  structureRows.replaceChildren();
  for (const row of shown) {
    const entry = element("details", "", "structure-entry");
    const summary = element("summary", "");
    const required = row.type === "bridge" ? ["Start", "End"] : ["Central"];
    const missing = required.filter(label => !row.points[label.toLowerCase()]?.length);
    const statusLabel = missing.length ? "Survey not completed" : "Complete";
    const counts = element("span", "", "point-counts");
    counts.append(element("span", row.type === "bridge" ? "Bridge" : "Culvert"));
    if (row.new) counts.append(element("span", "New structure"));
    for (const label of required) {
      counts.append(element("span", `${label} points ${row.points[label.toLowerCase()]?.length ?? 0}`));
    }
    const state = element("span", statusLabel, missing.length ? "point-state pending" : "point-state");
    if (missing.length) state.append(element("small", `${missing.join(" and ")} ${missing.length === 1 ? "point" : "points"} pending`));
    summary.append(element("strong", row.name), state, counts);
    const body = element("div", "", "structure-entry-body");
    for (const label of required) {
      const group = element("section", "", "point-group");
      group.append(element("h3", `${label} points`));
      const ids = row.points[label.toLowerCase()] ?? [];
      if (ids.length) {
        const list = element("ul", "");
        for (const id of ids) list.append(element("li", id ? `Point ID ${id}` : "Recorded · point ID unavailable"));
        group.append(list);
      } else {
        group.append(element("p", "No points recorded"));
      }
      body.append(group);
    }
    entry.append(summary, body);
    structureRows.append(entry);
  }
  document.querySelector("#structure-results").textContent =
    shown.length ? `${section.section} · Showing ${shown.length} of ${structures.length} structures` : "No structures match the current filters.";
  expandStructures.disabled = collapseStructures.disabled = !shown.length;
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
structureStatus.addEventListener("change", renderStructures);
structureSearch.addEventListener("input", renderStructures);
expandStructures.addEventListener("click", () => {
  for (const entry of structureRows.children) entry.open = true;
});
collapseStructures.addEventListener("click", () => {
  for (const entry of structureRows.children) entry.open = false;
});
updateStructureSections();
