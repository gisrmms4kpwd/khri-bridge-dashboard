"use strict";

const { date, snapshotAt, sections } = dashboardData;
const repeatedNameCatalogIds = new Map([
  ["VAT_B_40", 2004],
  ["VAT_B_L_2005", 2005],
  ["KAN1_B_L_1272", 1272],
  ["KAN1_B_L_1273", 1273],
  ["CHA1_B_L_824", 824],
  ["CHA1_B_64", 825],
]);

function structureLabel(row) {
  const catalogId = repeatedNameCatalogIds.get(row.bridgeId);
  return catalogId ? `${row.name} (${catalogId})` : row.name;
}

const format = new Intl.NumberFormat("en-IN");
const division = document.querySelector("#division");
const progressLevel = document.querySelector("#progress-level");
const progressSortControl = document.querySelector("#progress-sort");
const progressOrderControl = document.querySelector("#progress-order");
const progressHeadings = document.querySelectorAll("#section-progress [data-sort]");
const progressSubdivision = document.querySelector("#progress-subdivision");
const progressSection = document.querySelector("#progress-section");
const search = document.querySelector("#search");
const totals = sections.reduce((sum, row) => ({
  target: sum.target + row.records + row.newBridges + row.newCulverts,
  newBridges: sum.newBridges + row.newBridges,
  newCulverts: sum.newCulverts + row.newCulverts,
  bridges: sum.bridges + row.bridges,
  completed: sum.completed + row.completed,
  culvertsCompleted: sum.culvertsCompleted + row.culvertsCompleted,
}), { target: 0, newBridges: 0, newCulverts: 0, bridges: 0, completed: 0, culvertsCompleted: 0 });
const percent = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 2 });
const completedOutside = { bridge: 0, culvert: 0 };
for (const section of sections) {
  for (const structure of section.structures) {
    if (structure.new && structure.status === "Complete") completedOutside[structure.type] += 1;
  }
}

function element(tag, text, className = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

const deletedRows = document.querySelector("#deleted-rows");
for (const [section, entries] of Object.entries(dashboardData.dropdownExclusions ?? {})) {
  for (const entry of entries) {
    const row = deletedRows.insertRow();
    const name = Array.isArray(entry) ? entry.join(" / ") :
      entry.bridgeId ? `${entry.exactName} (${entry.bridgeId})` : entry.exactName;
    row.append(element("td", section), element("td", name));
  }
}

function completionBadge(rate) {
  const value = Math.max(0, Math.min(1, rate));
  const badge = element("span", percent.format(value), "completion-badge");
  const from = value < .5 ? "var(--completion-low)" : "#ffeab0";
  const to = value < .5 ? "#ffeab0" : "#bdebd4";
  const weight = value < .5 ? value * 200 : (value - .5) * 200;
  badge.style.backgroundColor = `color-mix(in srgb, ${from}, ${to} ${weight}%)`;
  badge.style.color = value <= .16 ? "#fff" : "#000";
  return badge;
}

function completionCell(rate) {
  const cell = element("td", rate === null ? "—" : "", "number");
  if (rate !== null) cell.append(completionBadge(rate));
  return cell;
}

const snapshot = document.querySelector("#snapshot");
snapshot.dateTime = snapshotAt ?? date;
const snapshotDate = new Date(snapshot.dateTime);
const snapshotDay = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "long", timeZone: "Asia/Kolkata",
}).format(snapshotDate);
const snapshotTime = snapshotAt && new Intl.DateTimeFormat("en-IN", {
  hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
}).format(snapshotDate);
snapshot.textContent = snapshotTime ? `${snapshotDay}, ${snapshotTime} IST` : snapshotDay;
document.querySelector("#inventory-count").textContent = format.format(
  sections.reduce((sum, section) => sum + section.records, 0),
);

for (const [value, label, outside] of [
  [totals.target, "Structures in target"],
  [totals.completed, "Bridges surveyed in total", completedOutside.bridge],
  [totals.culvertsCompleted, "Culverts surveyed in total", completedOutside.culvert],
]) {
  const card = element("div", "", "metric");
  card.append(element("strong", format.format(value)), element("span", label));
  if (outside !== undefined) {
    const breakdown = element("dl", "", "metric-breakdown");
    breakdown.append(
      element("dt", "From the provided list"), element("dd", format.format(value - outside)),
      element("dt", "Outside the provided list"), element("dd", format.format(outside)),
    );
    card.append(breakdown);
  } else {
    const completed = totals.completed + totals.culvertsCompleted;
    card.append(element("p", `${format.format(completed)} completed`, "target-completed"));
  }
  document.querySelector("#metrics").append(card);
}
document.querySelector("#progress-summary").append(
  completionBadge((totals.completed + totals.culvertsCompleted) / totals.target),
  ` of target complete · ${format.format(totals.bridges - totals.completed)} bridges in progress`,
);
const statewideProgress = document.querySelector("#statewide-progress");
statewideProgress.max = totals.target;
statewideProgress.value = totals.completed + totals.culvertsCompleted;

const counts = new Map();
for (const row of sections) {
  const count = counts.get(row.division) ?? { target: 0, completed: 0 };
  count.target += row.records + row.newBridges + row.newCulverts;
  count.completed += row.completed + row.culvertsCompleted;
  counts.set(row.division, count);
}
for (const name of [...counts.keys()].sort()) {
  division.add(new Option(name, name));
}
const progressRows = sections.map(row => {
  const target = row.records + row.newBridges + row.newCulverts;
  const newCompleted = row.structures.filter(structure => structure.new && structure.status === "Complete");
  return {
    ...row, row, target, completion: (row.completed + row.culvertsCompleted) / target,
    newBridgesCompleted: newCompleted.filter(structure => structure.type === "bridge").length,
    newCulvertsCompleted: newCompleted.filter(structure => structure.type === "culvert").length,
  };
});
const numericProgressColumns = [
  "target", "completed", "culvertsCompleted", "newBridges", "newBridgesCompleted", "newCulverts", "newCulvertsCompleted",
];
const wideTable = document.querySelector("#toggle-wide-table");
wideTable.addEventListener("click", () => {
  const expanded = document.body.classList.toggle("wide-table");
  wideTable.setAttribute("aria-pressed", String(expanded));
  wideTable.textContent = expanded ? "Exit full-width view" : "Full-width view";
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && wideTable.getAttribute("aria-pressed") === "true") {
    wideTable.click();
    wideTable.focus();
  }
});
let progressSort = "division";
let progressDirection = 1;

function updateProgressFilters() {
  const available = progressRows.filter(row => !division.value || division.value === row.division);
  const subdivision = progressSubdivision.value;
  const section = progressSection.value;
  progressSubdivision.replaceChildren(new Option("All sub divisions", ""));
  for (const name of [...new Set(available.map(row => row.subdivision))].sort()) {
    progressSubdivision.add(new Option(name, name));
  }
  if ([...progressSubdivision.options].some(option => option.value === subdivision)) {
    progressSubdivision.value = subdivision;
  }
  progressSection.replaceChildren(new Option("All sections", ""));
  for (const name of available.filter(row => !progressSubdivision.value || row.subdivision === progressSubdivision.value)
    .map(row => row.section).sort()) {
    progressSection.add(new Option(name, name));
  }
  if ([...progressSection.options].some(option => option.value === section)) progressSection.value = section;
}

const completionRate = count => count.completed / count.target;
for (const [name, count] of [...counts].sort((a, b) =>
  completionRate(b[1]) - completionRate(a[1]) || a[0].localeCompare(b[0])
)) {
  const button = element("button", "", "bar");
  button.type = "button";
  button.dataset.division = name;
  const track = element("span", "", "track");
  const fill = element("span", "", "fill");
  const progress = 100 * completionRate(count);
  fill.style.width = progress ? `max(3px, ${Math.min(progress, 100)}%)` : "0";
  track.append(fill);
  button.append(element("span", name), track,
    element("span", `${format.format(count.completed)} / ${format.format(count.target)}`, "number"));
  button.addEventListener("click", () => {
    document.querySelector('[data-view="structures"]').click();
    openProgressReport(name);
  });
  document.querySelector("#division-bars").append(button);
}

function openProgressReport(divisionName, subdivisionName = "") {
  division.value = divisionName;
  progressSubdivision.value = progressSection.value = search.value = "";
  updateProgressFilters();
  progressSubdivision.value = subdivisionName;
  updateProgressFilters();
  progressLevel.value = subdivisionName ? "section" : "subdivision";
  progressSort = subdivisionName ? "section" : "subdivision";
  progressDirection = 1;
  render();
  progressLevel.focus();
}

function progressTotals(rows) {
  const sums = Object.fromEntries(numericProgressColumns.map(key =>
    [key, rows.reduce((sum, row) => sum + row[key], 0)]));
  return { ...sums, completion: sums.target ? (sums.completed + sums.culvertsCompleted) / sums.target : 0 };
}

function groupProgress(rows, level) {
  if (level === "section") return rows;
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.division, level === "subdivision" ? row.subdivision : ""]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].map(group => ({
    division: group[0].division,
    subdivision: level === "subdivision" ? group[0].subdivision : "",
    section: "",
    ...progressTotals(group),
  }));
}

function reportLocation(label, action) {
  const cell = element("td", label || "—");
  if (action) {
    const button = element("button", label, "section-link");
    button.type = "button";
    button.addEventListener("click", action);
    cell.replaceChildren(button);
  }
  return cell;
}

function render() {
  const query = search.value.trim().toLowerCase();
  const level = progressLevel.value;
  const filtered = progressRows.filter(row =>
    (!division.value || division.value === row.division)
    && (!progressSubdivision.value || progressSubdivision.value === row.subdivision)
    && (!progressSection.value || progressSection.value === row.section)
    && `${row.division} ${row.subdivision} ${row.section}`.toLowerCase().includes(query)
  );
  const shown = groupProgress(filtered, level).sort((a, b) => {
    const left = a[progressSort];
    const right = b[progressSort];
    const order = typeof left === "number" ? left - right : left.localeCompare(right);
    return progressDirection * order || a.division.localeCompare(b.division)
      || a.subdivision.localeCompare(b.subdivision) || a.section.localeCompare(b.section);
  });
  const body = document.querySelector("#section-rows");
  body.replaceChildren();
  for (const row of shown) {
    const tr = document.createElement("tr");
    tr.append(
      reportLocation(row.division, () => openProgressReport(row.division)),
      reportLocation(row.subdivision, row.subdivision && (() => openProgressReport(row.division, row.subdivision))),
      reportLocation(row.section, row.row && (() => openSection(row.row))),
      ...numericProgressColumns.map(key => element("td", format.format(row[key]), "number")),
      completionCell(row.completion),
    );
    body.append(tr);
  }
  const sums = progressTotals(filtered);
  const total = element("tr", "");
  const label = element("th", "Total shown");
  label.colSpan = 3;
  label.scope = "row";
  total.append(label, ...numericProgressColumns.map(key => element("td", format.format(sums[key]), "number")),
    completionCell(sums.target ? sums.completion : null));
  document.querySelector("#section-totals").replaceChildren(total);
  const reportLabels = { division: "division", subdivision: "sub division", section: "section" };
  const scope = [
    division.value && `${division.value} Division`,
    progressSubdivision.value && `${progressSubdivision.value} Sub Division`,
    progressSection.value && `${progressSection.value} Section`,
  ].filter(Boolean);
  document.querySelector("#progress-scope").textContent =
    scope.length ? scope.join(" / ") : query ? "Filtered summary" : "Statewide summary";
  const summaryValues = [
    ["Target", format.format(sums.target)],
    ["Bridges surveyed", format.format(sums.completed)],
    ["Culverts surveyed", format.format(sums.culvertsCompleted)],
    ["Complete", sums.target ? completionBadge(sums.completion) : "—"],
  ];
  document.querySelector("#progress-summary-values").replaceChildren(...summaryValues.map(([label, value]) => {
    const item = document.createElement("div");
    const detail = document.createElement("dd");
    detail.append(value);
    item.append(element("dt", label), detail);
    return item;
  }));
  document.querySelector("#results").textContent = shown.length
    ? `Showing ${shown.length} ${reportLabels[level]}${shown.length === 1 ? "" : "s"}`
    : "No locations match the current filters.";
  progressSortControl.value = progressSort;
  progressOrderControl.value = progressDirection === 1 ? "ascending" : "descending";
  for (const heading of progressHeadings) {
    const cell = heading.closest("th");
    if (heading.dataset.sort === progressSort) {
      cell.setAttribute("aria-sort", progressDirection === 1 ? "ascending" : "descending");
    } else {
      cell.removeAttribute("aria-sort");
    }
  }
  for (const button of document.querySelectorAll(".bar")) {
    button.setAttribute("aria-pressed", String(button.dataset.division === division.value));
  }
}

for (const filter of [division, progressSubdivision]) {
  filter.addEventListener("change", () => {
    if (filter === division) progressSubdivision.value = "";
    progressSection.value = "";
    updateProgressFilters();
    progressLevel.value = filter === division ? (division.value ? "subdivision" : "division") : "section";
    render();
  });
}
progressLevel.addEventListener("change", () => {
  progressSort = progressLevel.value;
  progressDirection = 1;
  render();
});
progressSection.addEventListener("change", () => {
  progressLevel.value = "section";
  render();
});
search.addEventListener("input", render);
progressSortControl.addEventListener("change", () => {
  progressSort = progressSortControl.value;
  render();
});
progressOrderControl.addEventListener("change", () => {
  progressDirection = progressOrderControl.value === "ascending" ? 1 : -1;
  render();
});
for (const heading of progressHeadings) {
  progressSortControl.add(new Option(heading.getAttribute("aria-label") || heading.textContent, heading.dataset.sort));
  heading.closest("th").dataset.printLabel = heading.textContent;
  heading.addEventListener("click", () => {
    progressDirection = progressSort === heading.dataset.sort ? -progressDirection : 1;
    progressSort = heading.dataset.sort;
    render();
  });
}
document.querySelector("#print-progress").addEventListener("click", () => {
  document.body.classList.add("print-progress");
  window.addEventListener("afterprint", () => document.body.classList.remove("print-progress"), { once: true });
  window.print();
});
updateProgressFilters();
render();

const structureDivision = document.querySelector("#structure-division");
const structureSection = document.querySelector("#structure-section");
const structureType = document.querySelector("#structure-type");
const structureStatus = document.querySelector("#structure-status");
const structureInventory = document.querySelector("#structure-inventory");
const structureSearch = document.querySelector("#structure-search");
const structureRows = document.querySelector("#structure-rows");
const expandStructures = document.querySelector("#expand-structures");
const collapseStructures = document.querySelector("#collapse-structures");
let visibleStructures = [];
for (const name of [...counts.keys()].sort()) {
  structureDivision.add(new Option(name, name));
}

const structureTypeLabels = { bridge: "Bridge", culvert: "Culvert", unconfirmed: "Type unconfirmed" };

function pointsRequired(row) {
  if (row.type === "bridge") return ["Start", "End"];
  return row.type === "culvert" ? ["Central"] : [];
}

function missingPoints(row) {
  return pointsRequired(row).filter(label => !row.points[label.toLowerCase()]?.length);
}

function openSection(section, structureName = "") {
  structureDivision.value = section.division;
  updateStructureSections();
  structureSection.value = String(sections.indexOf(section));
  structureType.value = structureStatus.value = structureInventory.value = "";
  structureSearch.value = structureName;
  renderStructures();
  if (structureName && structureRows.firstElementChild) structureRows.firstElementChild.open = true;
  document.querySelector('[data-view="structures"]').click();
  document.querySelector("#structures-title").focus();
}

function renderStructures() {
  const section = sections[Number(structureSection.value)];
  const query = structureSearch.value.trim().toLowerCase();
  const structures = section?.structures ?? [];
  const status = structureStatus.value;
  const shown = structures.filter(row =>
    (!structureType.value || row.type === structureType.value)
    && (!structureInventory.value || row.new === (structureInventory.value === "new"))
    && (!status || (status === "incomplete" ? row.status !== "Complete" : row.status === status))
    && (structureLabel(row).toLowerCase().includes(query)
      || row.bridgeId?.toLowerCase().includes(query)
      || Object.values(row.points).flat().some(id => id.toLowerCase().includes(query)))
  );
  visibleStructures = shown;
  structureRows.replaceChildren();
  for (const row of shown) {
    const entry = element("details", "", "structure-entry");
    const summary = element("summary", "");
    const required = pointsRequired(row);
    const missing = missingPoints(row);
    const statusLabel = row.status;
    const counts = element("span", "", "point-counts");
    counts.append(element("span", structureTypeLabels[row.type]));
    counts.append(element("span", row.bridgeId ? `Bridge ID ${row.bridgeId}` : "Bridge ID unavailable"));
    for (const label of required) {
      counts.append(element("span", `${label} points ${row.points[label.toLowerCase()]?.length ?? 0}`));
    }
    const state = element("span", statusLabel, row.status === "Complete" ? "point-state" : "point-state pending");
    if (missing.length) state.append(element("small", `${missing.join(" and ")} ${missing.length === 1 ? "point" : "points"} pending`));
    const label = structureLabel(row);
    const name = row.new ? `${label} (Outside the provided list)` : label;
    summary.append(element("strong", name), state, counts);
    const body = element("div", "", "structure-entry-body");
    if (!required.length) body.append(element("p", "Structure type is awaiting a QField entry."));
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
    if (button.dataset.view === "incomplete") renderIncomplete();
    if (button.dataset.view === "same-name") loadSameNameStructures();
  });
}

let sameNameLoading = false;
async function loadSameNameStructures() {
  if (sameNameLoading) return;
  sameNameLoading = true;
  const results = document.querySelector("#same-name-results");
  const printButton = document.querySelector("#print-same-name");
  results.textContent = "Loading survey locations…";
  try {
    const response = await fetch(`survey-points.json?snapshot=${encodeURIComponent(snapshotAt ?? date)}`);
    if (!response.ok) throw new Error("Survey point download failed");
    const data = await response.json();
    if (data.snapshotAt !== snapshotAt) throw new Error("Survey point snapshot differs from dashboard");
    const coordinates = new Map(data.features.map(({ properties, geometry }) => [
      properties.pointId, geometry.coordinates,
    ]));
    const byName = new Map();
    for (const section of sections) {
      for (const row of section.structures) {
        const key = row.name.toLowerCase().replace(/\s+/g, "");
        if (!byName.has(key)) byName.set(key, []);
        byName.get(key).push({ section, row });
      }
    }
    const groups = [...byName.values()]
      .filter(rows => new Set(rows.map(({ section }) => section.section)).size > 1)
      .sort((a, b) => a[0].row.name.localeCompare(b[0].row.name));
    const fragment = document.createDocumentFragment();
    let recordCount = 0;
    for (const group of groups) {
      group.sort((a, b) => a.section.section.localeCompare(b.section.section));
      for (const { section, row } of group) {
        const tr = document.createElement("tr");
        tr.append(element("td", structureLabel(row)), element("td", row.bridgeId ?? "—"),
          element("td", section.section), element("td", section.subdivision), element("td", section.division));
        for (const type of ["start", "end", "central"]) {
          const locations = (row.points[type] ?? []).map(id => coordinates.get(id)).filter(Boolean);
          const cell = element("td", locations.length ? "" : "—");
          for (const [longitude, latitude] of locations) {
            cell.append(element("div", `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`, "survey-coordinate"));
          }
          tr.append(cell);
        }
        fragment.append(tr);
        recordCount++;
      }
    }
    document.querySelector("#same-name-rows").replaceChildren(fragment);
    results.textContent = `${format.format(groups.length)} shared names · ${format.format(recordCount)} records · Coordinates in latitude, longitude`;
    printButton.disabled = !recordCount;
  } catch {
    sameNameLoading = false;
    results.textContent = "Survey locations could not be loaded. Open this tab again to retry.";
  }
}

document.querySelector("#print-same-name").addEventListener("click", () => {
  document.body.classList.add("print-same-name");
  window.addEventListener("afterprint", () => document.body.classList.remove("print-same-name"), { once: true });
  window.print();
});
structureDivision.addEventListener("change", updateStructureSections);
structureSection.addEventListener("change", renderStructures);
structureType.addEventListener("change", renderStructures);
structureStatus.addEventListener("change", renderStructures);
structureInventory.addEventListener("change", renderStructures);
structureSearch.addEventListener("input", renderStructures);
expandStructures.addEventListener("click", () => {
  for (const entry of structureRows.children) entry.open = true;
});
collapseStructures.addEventListener("click", () => {
  for (const entry of structureRows.children) entry.open = false;
});
updateStructureSections();

function downloadCsv(filename, headers, rows) {
  const escape = value => `"${String(value).replace(/"/g, '""').replace(/^[=+@-]/, match => `'${match}`)}"`;
  const text = [headers, ...rows].map(row => row.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const headers = ["Division", "Section", "Structure", "Bridge ID", "Type", "Inventory", "Start point IDs", "End point IDs", "Central point IDs", "Missing points", "Status"];
function exportRow(section, row) {
  return [
    section.division, section.section, structureLabel(row), row.bridgeId ?? "", structureTypeLabels[row.type], row.new ? "New" : "Baseline",
    ...["start", "end", "central"].map(key => (row.points[key] ?? []).join("; ")),
    missingPoints(row).join(", "), row.status,
  ];
}

document.querySelector("#download-structures").addEventListener("click", () => {
  const section = sections[Number(structureSection.value)];
  downloadCsv("section-structures.csv", headers, visibleStructures.map(row => exportRow(section, row)));
});
document.querySelector("#print-structures").addEventListener("click", () => {
  const entries = [...structureRows.children];
  const originalOpen = entries.map(entry => entry.open);
  entries.forEach(entry => { entry.open = true; });
  window.print();
  entries.forEach((entry, index) => { entry.open = originalOpen[index]; });
});

const statusFilter = document.querySelector("#section-status-filter");
const sectionStatus = section => {
  if (section.completed + section.culvertsCompleted >= section.records + section.newBridges + section.newCulverts) return "Complete";
  return section.bridges + section.culverts ? "In progress" : "Not started";
};
const notStarted = row => row.bridges + row.culverts === 0;
const subdivisions = new Map();
for (const row of sections) {
  const key = JSON.stringify([row.division, row.subdivision]);
  if (!subdivisions.has(key)) subdivisions.set(key, []);
  subdivisions.get(key).push(row);
}
const notStartedGroups = [
  ["Divisions", [...counts.keys()].sort()
    .filter(name => sections.filter(row => row.division === name).every(notStarted))
    .map(name => [name, ""])],
  ["Sub Divisions", [...subdivisions.values()].filter(group => group.every(notStarted))
    .map(([row]) => [row.subdivision, `${row.division} Division`]).sort((a, b) => a[0].localeCompare(b[0]))],
  ["Sections", sections.filter(notStarted).map(row => [row.section, `${row.subdivision} Sub Division`, `${row.division} Division`])
    .sort((a, b) => a[0].localeCompare(b[0]))],
];
for (const status of ["Complete", "In progress", "Not started"]) {
  const count = sections.filter(row => sectionStatus(row) === status).length;
  const card = element("div", "", "metric");
  card.append(element("strong", count), element("span", `Sections ${status.toLowerCase()}`));
  document.querySelector("#status-metrics").append(card);
}
const rankedProgressRows = [...progressRows]
  .sort((a, b) => b.completion - a.completion ||
    (b.completed + b.culvertsCompleted) - (a.completed + a.culvertsCompleted) ||
    a.section.localeCompare(b.section) || a.division.localeCompare(b.division));
const topDivisions = groupProgress(progressRows, "division").filter(row => row.completion > 0)
  .sort((a, b) => b.completion - a.completion ||
    (b.completed + b.culvertsCompleted) - (a.completed + a.culvertsCompleted) ||
    a.division.localeCompare(b.division))
  .slice(0, 3);

for (const [level, id] of [
  ["section", "completed-sections"],
  ["subdivision", "completed-subdivisions"],
  ["division", "completed-divisions"],
]) {
  const offices = groupProgress(progressRows, level)
    .filter(office => office.target > 0 && office.completion === 1)
    .sort((a, b) => a.division.localeCompare(b.division) ||
      a.subdivision.localeCompare(b.subdivision) || a.section.localeCompare(b.section));
  const list = document.querySelector(`#${id}`);
  list.hidden = !offices.length;
  document.querySelector(`#${id}-empty`).hidden = !!offices.length;
  for (const office of offices) {
    const name = office.section || office.subdivision || office.division;
    const location = office.section ? [office.subdivision, office.division] : office.subdivision ? [office.division] : [];
    const button = element("button", "", "status-item");
    button.type = "button";
    const title = element("strong", name);
    if (location.length) title.append(element("small", location.join(" · ")));
    button.append(title, completionDetail(`${format.format(office.target)} of ${format.format(office.target)} complete`, 1));
    button.addEventListener("click", () => {
      if (office.row) {
        openSection(office.row);
      } else {
        document.querySelector('[data-view="structures"]').click();
        openProgressReport(office.division, office.subdivision);
      }
    });
    list.append(button);
  }
}

const divisionCompletion = new Map();
for (const row of progressRows) {
  if (!divisionCompletion.has(row.division)) divisionCompletion.set(row.division, { completed: 0, total: 0 });
  const division = divisionCompletion.get(row.division);
  division.total++;
  if (row.target > 0 && row.completion === 1) division.completed++;
}
for (const [name, stats] of [...divisionCompletion].sort(([aName, a], [bName, b]) =>
  b.completed - a.completed || aName.localeCompare(bName))) {
  const item = document.createElement("li");
  const button = element("button", "", "status-item");
  button.type = "button";
  button.append(element("strong", name), element("span", `${stats.completed} of ${stats.total} sections complete`));
  button.addEventListener("click", () => {
    document.querySelector('[data-view="structures"]').click();
    openProgressReport(name);
  });
  item.append(button);
  document.querySelector("#division-status").append(item);
}
function completionDetail(label, rate) {
  const detail = element("span", label, "completion-detail");
  detail.append(completionBadge(rate));
  return detail;
}

const lowCompletionSections = progressRows
  .filter(row => row.target > 0 && row.completion < .9)
  .sort((a, b) => a.completion - b.completion ||
    a.section.localeCompare(b.section) || a.division.localeCompare(b.division));
const lowCompletionList = document.querySelector("#low-completion-sections");
document.querySelector("#low-completion-empty").hidden = lowCompletionSections.length > 0;
for (const section of lowCompletionSections) {
  const button = element("button", "", "status-item");
  button.type = "button";
  const completed = format.format(section.completed + section.culvertsCompleted);
  const target = format.format(section.target);
  button.append(element("strong", section.section),
    completionDetail(`${section.division} · ${completed} of ${target} complete`, section.completion));
  button.addEventListener("click", () => openSection(section.row));
  lowCompletionList.append(button);
}
document.querySelector("#print-low-completion").addEventListener("click", () => {
  document.body.classList.add("print-low-completion");
  window.addEventListener("afterprint", () => document.body.classList.remove("print-low-completion"), { once: true });
  window.print();
});

function renderSectionStatus() {
  const shown = rankedProgressRows.filter(row => !statusFilter.value || sectionStatus(row) === statusFilter.value);
  const list = document.querySelector("#section-status-list");
  list.replaceChildren();
  for (const section of shown) {
    const button = element("button", "", "status-item");
    button.type = "button";
    button.append(element("strong", section.section),
      completionDetail(`${section.division} · ${sectionStatus(section)}`, section.completion));
    button.addEventListener("click", () => openSection(section.row));
    list.append(button);
  }
  document.querySelector("#section-status-heading").textContent = `${shown.length} of ${sections.length} sections`;
}
statusFilter.addEventListener("change", renderSectionStatus);
renderSectionStatus();

const incompleteDivision = document.querySelector("#incomplete-division");
const incompleteSection = document.querySelector("#incomplete-section");
const incompleteActivity = document.querySelector("#incomplete-activity");
const incompleteSearch = document.querySelector("#incomplete-search");
const incompleteBody = document.querySelector("#incomplete-rows");
let visibleIncomplete = [];
for (const name of [...counts.keys()].sort()) incompleteDivision.add(new Option(name, name));
function setIncompleteSections() {
  incompleteSection.replaceChildren(new Option("All sections", ""));
  for (const row of sections) {
    if (!incompleteDivision.value || incompleteDivision.value === row.division) {
      incompleteSection.add(new Option(row.section, row.section));
    }
  }
}
function renderIncomplete() {
  const query = incompleteSearch.value.trim().toLowerCase();
  visibleIncomplete = sections
    .filter(row => (!incompleteDivision.value || row.division === incompleteDivision.value)
      && (!incompleteSection.value || row.section === incompleteSection.value))
    .flatMap(section => section.structures
      .filter(row => row.status !== "Complete" && (!incompleteActivity.value || row.status === incompleteActivity.value)
        && (structureLabel(row).toLowerCase().includes(query) || row.bridgeId?.toLowerCase().includes(query)))
      .map(row => ({ section, row })));
  const fragment = document.createDocumentFragment();
  for (const { section, row } of visibleIncomplete) {
    const tr = document.createElement("tr");
    const td = element("td", "");
    const button = element("button", structureLabel(row), "section-link");
    button.type = "button";
    button.addEventListener("click", () => openSection(section, structureLabel(row)));
    td.append(button);
    tr.append(td, element("td", row.bridgeId ?? "—"), element("td", section.division), element("td", section.section),
      element("td", structureTypeLabels[row.type]), element("td", missingPoints(row).join(", ") || "—"),
      element("td", row.status));
    fragment.append(tr);
  }
  incompleteBody.replaceChildren(fragment);
  document.querySelector("#incomplete-results").textContent = `${format.format(visibleIncomplete.length)} incomplete structures`;
}
incompleteDivision.addEventListener("change", () => {
  setIncompleteSections();
  renderIncomplete();
});
incompleteSection.addEventListener("change", renderIncomplete);
incompleteActivity.addEventListener("change", renderIncomplete);
incompleteSearch.addEventListener("input", renderIncomplete);
document.querySelector("#download-incomplete").addEventListener("click", () => {
  downloadCsv("incomplete-structure-surveys.csv", headers, visibleIncomplete.map(({ section, row }) => exportRow(section, row)));
});
document.querySelector("#print-incomplete").addEventListener("click", () => window.print());
setIncompleteSections();

const rankMedals = ["🥇", "🥈"];

function rankedGroup(leaders, repeated = false, mode = "rank") {
  const group = element("div", "", "started-group");
  if (repeated) group.setAttribute("aria-hidden", "true");
  for (const [index, office] of leaders.entries()) {
    const button = element("button", "", "started-card");
    button.type = "button";
    if (repeated) button.tabIndex = -1;
    const heading = element("span", "", "rank-card-heading");
    const position = index + 1;
    const reached = mode === "reached";
    const title = reached ? String(position) : `Rank ${position}`;
    const rank = element("span", title);
    if (reached || index < 3) {
      const symbol = reached ? "🥇" : office.completion >= 1 ? (rankMedals[index] ?? "🏅") : "🏅";
      const medal = element("span", `${symbol} `, "rank-medal");
      medal.setAttribute("aria-hidden", "true");
      rank.prepend(medal);
    }
    const done = office.completed + office.culvertsCompleted;
    heading.append(rank, mode === "volume"
      ? element("span", `${format.format(done)} surveyed`)
      : completionBadge(office.completion));
    button.append(heading, element("strong", office.section || office.division));
    if (office.row) {
      button.append(element("span", `Sub Division · ${office.subdivision}`),
        element("span", `Division · ${office.division}`));
    } else {
      button.append(element("span", `${format.format(done)} of ${format.format(office.target)} complete`));
    }
    if (reached) {
      button.classList.add("completed-section-card");
    } else if (index === 0) {
      button.classList.add("rank-leader");
      if (!repeated) {
        const celebration = element("span", "", "rank-celebration");
        celebration.setAttribute("aria-hidden", "true");
        for (let i = 0; i < 12; i++) {
          const angle = i * Math.PI / 6;
          const piece = element("i", "");
          piece.style.setProperty("--confetti-x", `${Math.cos(angle) * (55 + 6 * (i % 3))}px`);
          piece.style.setProperty("--confetti-y", `${Math.sin(angle) * (30 + 4 * (i % 3))}px`);
          piece.style.setProperty("--confetti-delay", `${220 + (i % 4) * 55}ms`);
          celebration.append(piece);
        }
        button.append(celebration);
      }
    }
    button.addEventListener("click", () => {
      if (office.row) {
        openSection(office.row);
      } else {
        document.querySelector('[data-view="structures"]').click();
        openProgressReport(office.division);
      }
    });
    group.append(button);
  }
  return group;
}
function setupSectionStrip(strip, pause, count, createGroup, emptyMessage) {
  const track = strip.querySelector(".started-track");
  track.append(count ? createGroup() : element("p", emptyMessage));
  pause.hidden = count < 2;
  if (count < 2) return;
  strip.classList.add("is-moving");
  strip.style.setProperty("--started-duration", `${Math.max(25, count * 5)}s`);
  const fitStrip = () => {
    const cycle = track.firstElementChild.getBoundingClientRect().width;
    if (!cycle) return;
    const groupCount = Math.ceil(strip.clientWidth / cycle) + 1;
    strip.style.setProperty("--started-cycle", `${cycle}px`);
    while (track.children.length < groupCount) track.append(createGroup(true));
    while (track.children.length > groupCount) track.lastElementChild.remove();
  };
  new ResizeObserver(fitStrip).observe(strip);
  fitStrip();
  pause.addEventListener("click", () => {
    const paused = strip.classList.toggle("is-paused");
    pause.setAttribute("aria-pressed", String(paused));
    pause.textContent = paused ? "Resume" : "Pause";
  });
}

const completedSections = progressRows.filter(row => row.target > 0 && row.completion === 1)
  .sort((a, b) => (a.completedAt || "9999").localeCompare(b.completedAt || "9999")
    || a.section.localeCompare(b.section));
const mostSurveyedSections = rankedProgressRows.filter(row => row.completed + row.culvertsCompleted > 0)
  .sort((a, b) => (b.completed + b.culvertsCompleted) - (a.completed + a.culvertsCompleted))
  .slice(0, 5);
const mostSurveyedDivisions = groupProgress(progressRows, "division")
  .filter(row => row.completed + row.culvertsCompleted > 0)
  .sort((a, b) => (b.completed + b.culvertsCompleted) - (a.completed + a.culvertsCompleted) ||
    a.division.localeCompare(b.division))
  .slice(0, 3);
setupSectionStrip(document.querySelector("#started-strip"), document.querySelector("#started-pause"),
  completedSections.length, repeated => rankedGroup(completedSections, repeated, "reached"),
  "No sections have completed their QField survey target yet.");
setupSectionStrip(document.querySelector("#survey-volume-strip"), document.querySelector("#survey-volume-pause"),
  mostSurveyedSections.length, repeated => rankedGroup(mostSurveyedSections, repeated, "volume"),
  "No structures have been surveyed yet.");
setupSectionStrip(document.querySelector("#division-leaders-strip"), document.querySelector("#division-leaders-pause"),
  topDivisions.length, repeated => rankedGroup(topDivisions, repeated), "No divisions have completed a survey yet.");
setupSectionStrip(document.querySelector("#division-volume-strip"), document.querySelector("#division-volume-pause"),
  mostSurveyedDivisions.length, repeated => rankedGroup(mostSurveyedDivisions, repeated, "volume"),
  "No structures have been surveyed yet.");
const overviewNotStarted = document.querySelector("#overview-not-started-groups");
for (const [key, [label, offices]] of [["divisions", notStartedGroups[0]], ["subdivisions", notStartedGroups[1]]]) {
  const section = document.createElement("section");
  const toolbar = element("div", "", "list-toolbar");
  const title = element("h3", `${label} (${offices.length})`);
  title.id = `overview-not-started-${key}-title`;
  const strip = element("div", "", "started-strip");
  strip.id = `overview-not-started-${key}`;
  strip.tabIndex = 0;
  strip.setAttribute("aria-labelledby", title.id);
  strip.append(element("div", "", "started-track"));
  const actions = element("div", "", "list-actions");
  const pause = element("button", "Pause", "strip-pause");
  pause.type = "button";
  pause.setAttribute("aria-controls", strip.id);
  pause.setAttribute("aria-pressed", "false");
  actions.append(pause);
  toolbar.append(title, actions);
  section.append(toolbar, strip);
  overviewNotStarted.append(section);
  setupSectionStrip(strip, pause, offices.length, (repeated = false) => {
    const group = element("div", "", "started-group");
    if (repeated) group.setAttribute("aria-hidden", "true");
    for (const [name, parent] of offices) {
      const card = element("div", "", "started-card not-started-card");
      card.append(element("strong", name));
      if (parent) card.append(element("span", parent));
      group.append(card);
    }
    return group;
  }, "All have started.");
}

function structuresByBridgeId(structures) {
  const groups = new Map();
  for (const row of structures) {
    // Rows without an assigned ID keep their own survey points.
    const key = row.bridgeId ? `${row.type}:${row.bridgeId.trim().toUpperCase()}` : row;
    if (!groups.has(key)) groups.set(key, { ...row, points: {} });
    const group = groups.get(key);
    for (const [type, points] of Object.entries(row.points)) {
      const combined = group.points[type] ?? [];
      for (const id of points) {
        if (!id || !combined.includes(id)) combined.push(id);
      }
      group.points[type] = combined;
    }
  }
  return [...groups.values()];
}

const duplicationGroups = sections.map(section => ({
  section,
  structures: structuresByBridgeId(section.structures)
  .map(row => ({
    row,
    start: row.points.start?.length ?? 0,
    end: row.points.end?.length ?? 0,
    central: row.points.central?.length ?? 0,
  }))
  .map(entry => ({
    ...entry,
    duplicates: entry.row.type === "bridge" ? Math.max(0, entry.start - 1) + Math.max(0, entry.end - 1) :
      entry.row.type === "culvert" ? Math.max(0, entry.central - 1) : 0,
  }))
  .filter(({ duplicates }) => duplicates > 0)
  .sort((a, b) => b.duplicates - a.duplicates || a.row.name.localeCompare(b.row.name)),
})).filter(group => group.structures.length)
  .map(group => ({
    ...group,
    pointCount: group.structures.reduce((count, row) => count + row.duplicates, 0),
  }))
  .sort((a, b) => b.pointCount - a.pointCount || a.section.section.localeCompare(b.section.section) ||
    a.section.division.localeCompare(b.section.division) ||
    a.section.subdivision.localeCompare(b.section.subdivision));

const duplicationRows = document.querySelector("#duplication-rows");
const duplicationHeadings = [];
for (const { section, structures, pointCount } of duplicationGroups) {
  const group = duplicationRows.createTBody();
  const heading = element("th", section.section);
  heading.scope = "rowgroup";
  heading.colSpan = 8;
  heading.tabIndex = -1;
  duplicationHeadings.push(heading);
  heading.append(element("span", `${section.division} / ${section.subdivision} · ${format.format(structures.length)} ${structures.length === 1 ? "structure" : "structures"} · ${format.format(pointCount)} duplicate ${pointCount === 1 ? "point" : "points"}`));
  const headingRow = group.insertRow();
  headingRow.className = "duplication-section";
  headingRow.append(heading);

  for (const { row, start, end, central, duplicates } of structures) {
    const name = element("td", "");
    const button = element("button", structureLabel(row), "section-link");
    button.type = "button";
    button.addEventListener("click", () => openSection(section, Object.values(row.points).flat().find(Boolean) || row.name));
    name.append(button);
    const isBridge = row.type === "bridge";
    const pointIds = element("td", "", "duplication-point-ids");
    for (const [type, label] of isBridge ? [["start", "Start"], ["end", "End"]] : [["central", "Central"]]) {
      const ids = row.points[type] ?? [];
      if (ids.length < 2) continue;
      const list = element("ul", "");
      for (const id of ids) list.append(element("li", id || "Point ID unavailable"));
      pointIds.append(element("strong", label), list);
    }
    group.insertRow().append(name, element("td", row.bridgeId ?? "—"), element("td", structureTypeLabels[row.type]),
      element("td", isBridge ? start : "—", "number"), element("td", isBridge ? end : "—", "number"),
      element("td", isBridge ? "—" : central, "number"),
      element("td", format.format(duplicates), "number"), pointIds);
  }
}
const duplicationCount = duplicationGroups.reduce((count, group) => count + group.structures.length, 0);
const duplicatePointCount = duplicationGroups.reduce((count, group) => count + group.pointCount, 0);
const duplicationSummaryRows = document.querySelector("#duplication-summary-rows");
const largestDuplicateCount = duplicationGroups[0]?.pointCount ?? 0;
let duplicateBridgeCount = 0;
for (const [index, { section, structures, pointCount }] of duplicationGroups.entries()) {
  const bridges = structures.filter(({ row }) => row.type === "bridge").length;
  duplicateBridgeCount += bridges;
  const label = element("th", "");
  label.scope = "row";
  const review = element("button", section.section, "section-link");
  review.type = "button";
  review.addEventListener("click", () => {
    const heading = duplicationHeadings[index];
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  });
  label.append(review);
  const count = element("td", format.format(pointCount), "number duplication-review-count");
  count.style.setProperty("--duplicate-intensity", `${Math.round(pointCount / largestDuplicateCount * 78)}%`);
  duplicationSummaryRows.insertRow().append(label, element("td", section.subdivision),
    element("td", section.division), element("td", format.format(bridges), "number"),
    element("td", format.format(structures.length - bridges), "number"),
    count);
}
const duplicationTotal = element("th", "Total");
duplicationTotal.scope = "row";
duplicationTotal.colSpan = 3;
document.querySelector("#duplication-summary-total").insertRow().append(duplicationTotal,
  element("td", format.format(duplicateBridgeCount), "number"),
  element("td", format.format(duplicationCount - duplicateBridgeCount), "number"),
  element("td", format.format(duplicatePointCount), "number"));
document.querySelector("#duplication-summary").hidden = !duplicationCount;
document.querySelector("#duplication-table").hidden = !duplicationCount;
document.querySelector("#duplication-detail-title").hidden = !duplicationCount;
document.querySelector("#duplication-point-id-help").hidden = !duplicationCount;
for (const [id, mode] of [["print-duplication-summary", "print-duplication-summary"], ["print-duplication", "print-duplication-detail"]]) {
  const button = document.getElementById(id);
  button.disabled = !duplicationCount;
  button.addEventListener("click", () => {
    document.body.classList.add("print-duplication", mode);
    window.addEventListener("afterprint", () => document.body.classList.remove("print-duplication", mode), { once: true });
    window.print();
  });
}
document.querySelector("#duplication-results").textContent = duplicationCount
  ? `${format.format(duplicatePointCount)} duplicate ${duplicatePointCount === 1 ? "point" : "points"} in ${format.format(duplicationCount)} ${duplicationCount === 1 ? "structure" : "structures"} across ${format.format(duplicationGroups.length)} ${duplicationGroups.length === 1 ? "section" : "sections"}.`
  : "No structures have duplicate survey points.";

const outsideStructures = sections.flatMap(section =>
  section.structures.filter(row => row.new).map(row => ({ section, row }))
).sort((a, b) => a.row.name.localeCompare(b.row.name));
const outsideType = document.querySelector("#outside-type");
const outsideStatus = document.querySelector("#outside-status");
const outsideRows = document.querySelector("#outside-rows");
const outsideTable = document.querySelector("#outside-table");
const outsideResults = document.querySelector("#outside-results");
const outsidePrint = document.querySelector("#print-outside");

function renderOutsideStructures() {
  const shown = outsideStructures.filter(({ row }) =>
    (!outsideType.value || row.type === outsideType.value) &&
    (!outsideStatus.value || row.status === outsideStatus.value)
  );
  outsideRows.replaceChildren();
  for (const { section, row } of shown) {
    const tr = document.createElement("tr");
    const name = document.createElement("td");
    const button = element("button", structureLabel(row), "section-link");
    button.type = "button";
    button.addEventListener("click", () => openSection(section, structureLabel(row)));
    name.append(button);
    tr.append(name,
      element("td", row.bridgeId ?? "—"),
      element("td", structureTypeLabels[row.type]),
      element("td", section.division), element("td", section.subdivision),
      element("td", section.section), element("td", row.status));
    outsideRows.append(tr);
  }
  outsideTable.hidden = !shown.length;
  outsidePrint.disabled = !shown.length;
  outsideResults.textContent = shown.length
    ? `Showing ${format.format(shown.length)} of ${format.format(outsideStructures.length)} structures`
    : outsideStructures.length ? "No structures match these filters." : "No structures outside the provided list have synced yet.";
  document.querySelector("#outside-print-filters").textContent =
    [outsideType, outsideStatus].map(select => select.selectedOptions[0].textContent).join(" · ");
}

outsideType.addEventListener("change", renderOutsideStructures);
outsideStatus.addEventListener("change", renderOutsideStructures);
outsidePrint.addEventListener("click", () => {
  document.body.classList.add("print-outside");
  window.addEventListener("afterprint", () => document.body.classList.remove("print-outside"), { once: true });
  window.print();
});
renderOutsideStructures();
document.querySelector("#new-structures-panel").hidden = !outsideStructures.length;
document.querySelector("#new-structure-summary").textContent =
  `${format.format(totals.newBridges)} ${totals.newBridges === 1 ? "bridge" : "bridges"} · ${format.format(totals.newCulverts)} ${totals.newCulverts === 1 ? "culvert" : "culverts"}`;
document.querySelector("#show-outside").addEventListener("click", () => {
  outsideType.value = "";
  outsideStatus.value = "";
  renderOutsideStructures();
  document.querySelector('[data-view="outside"]').click();
  document.querySelector("#outside-title").focus();
});
