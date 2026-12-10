"use strict";

const { date, offices, sections } = dashboardData;
const format = new Intl.NumberFormat("en-IN");
const division = document.querySelector("#division");
const search = document.querySelector("#search");
const totals = sections.reduce((sum, row) => ({
  records: sum.records + row.records,
  bridges: sum.bridges + row.bridges,
  completed: sum.completed + row.completed,
  culverts: sum.culverts + row.culverts,
  reporters: sum.reporters + Number(row.reporter),
}), { records: 0, bridges: 0, completed: 0, culverts: 0, reporters: 0 });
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
  [format.format(totals.records), "Bridge target"],
  [format.format(totals.bridges), "Bridges recorded"],
  [format.format(totals.culverts), "Culverts recorded"],
]) {
  const card = element("div", "", "metric");
  card.append(element("strong", value), element("span", label));
  document.querySelector("#metrics").append(card);
}
document.querySelector("#progress-summary").textContent =
  `${format.format(totals.completed)} bridges complete · ${percent.format(totals.completed / totals.records)} of target · Culvert target unavailable`;

for (const [label, value] of [
  ["Division Readers", `${offices.divisions.readers} / ${offices.divisions.listed}`],
  ["Sub Division Readers", `${offices.subdivisions.readers} / ${offices.subdivisions.listed}`],
  ["Section Reporters", `${totals.reporters} / ${sections.length}`],
]) {
  const row = element("div", "");
  row.append(element("dt", label), element("dd", value));
  document.querySelector("#access").append(row);
}

const counts = new Map();
for (const row of sections) {
  const count = counts.get(row.division) ?? { target: 0, completed: 0 };
  count.target += row.records;
  count.completed += row.completed;
  counts.set(row.division, count);
}
for (const name of [...counts.keys()].sort()) {
  division.add(new Option(name, name));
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
      element("td", format.format(row.records), "number"),
      element("td", format.format(row.bridges), "number"),
      element("td", format.format(row.completed), "number"),
      element("td", format.format(row.culverts), "number"),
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
