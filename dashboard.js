"use strict";

const { date, offices, sections } = dashboardData;
const format = new Intl.NumberFormat("en-IN");
const division = document.querySelector("#division");
const search = document.querySelector("#search");
const totals = sections.reduce((sum, row) => ({
  records: sum.records + row.records,
  choices: sum.choices + row.choices,
  reporters: sum.reporters + Number(row.reporter),
}), { records: 0, choices: 0, reporters: 0 });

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
  [format.format(totals.records), "Bridge records"],
  [format.format(totals.choices), "QField dropdown choices"],
  [`${totals.reporters} / ${sections.length}`, "Section Reporters"],
]) {
  const card = element("div", "", "metric");
  card.append(element("strong", value), element("span", label));
  document.querySelector("#metrics").append(card);
}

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
  counts.set(row.division, (counts.get(row.division) ?? 0) + row.records);
}
for (const name of [...counts.keys()].sort()) {
  division.add(new Option(name, name));
}
const max = Math.max(...counts.values());
for (const [name, count] of [...counts].sort((a, b) => b[1] - a[1])) {
  const button = element("button", "", "bar");
  button.type = "button";
  button.dataset.division = name;
  const track = element("span", "", "track");
  const fill = element("span", "", "fill");
  fill.style.width = `${100 * count / max}%`;
  track.append(fill);
  button.append(element("span", name), track, element("span", format.format(count), "number"));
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
      element("td", format.format(row.choices), "number"),
      element("td", row.reporter ? "Reporter" : "Pending"),
    );
    body.append(tr);
  }
  document.querySelector("#results").textContent =
    `Showing ${shown.length} of ${sections.length} sections · ${format.format(shown.reduce((sum, row) => sum + row.records, 0))} bridge records`;
  for (const button of document.querySelectorAll(".bar")) {
    button.setAttribute("aria-pressed", String(button.dataset.division === division.value));
  }
}

division.addEventListener("change", render);
search.addEventListener("input", render);
render();
