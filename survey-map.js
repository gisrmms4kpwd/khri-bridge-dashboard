"use strict";

{
  const tab = document.querySelector('[data-view="map"]');
  const canvas = document.querySelector("#survey-map");
  const results = document.querySelector("#map-results");
  const fitButton = document.querySelector("#fit-survey-map");
  const divisionFilter = document.querySelector("#map-division");
  const subdivisionFilter = document.querySelector("#map-subdivision");
  const sectionFilter = document.querySelector("#map-section");
  const typeFilter = document.querySelector("#map-point-type");
  const structureFilter = document.querySelector("#map-structure-type");
  const search = document.querySelector("#map-search");
  const colours = { start: "#08785f", end: "#245bc0", central: "#9b4d0a" };
  const labels = { start: "Start of bridge", end: "End of bridge", central: "Culvert" };
  let loading;
  let map;

  function loadLeaflet() {
    const base = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.";
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = base + "css";
    css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
    css.crossOrigin = "anonymous";
    document.head.append(css);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = base + "js";
      script.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
      script.crossOrigin = "anonymous";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  function setOptions(control, placeholder, values) {
    const selected = control.value;
    const options = [...new Set(values)].sort((a, b) => a.localeCompare(b));
    control.replaceChildren(new Option(placeholder, ""), ...options.map(value => new Option(value, value)));
    if (options.includes(selected)) control.value = selected;
  }

  function popup(points, location) {
    const container = element("div", "", "survey-popup");
    for (const point of points) {
      const card = document.createElement("section");
      card.append(
        element("h3", point.name),
        ...(point.estimated ? [element("strong", "Estimated from sheet length · Field verification pending")] : []),
        ...(point.bridgeId ? [element("p", "Bridge ID " + point.bridgeId)] : []),
        element("p", `${labels[point.pointType]} · ${point.status}`),
        element("p", `${point.section} / ${point.subdivision} / ${point.division}`),
        element("p", `Point ID ${point.pointId}`),
      );
      container.append(card);
    }
    const link = element("a", "Open location in Google Maps");
    link.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.join(","))}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    container.append(link);
    return container;
  }

  async function init() {
    results.textContent = "Loading survey map…";
    const [data] = await Promise.all([
      fetch(`survey-points.json?snapshot=${encodeURIComponent(snapshotAt ?? date)}`).then(response => {
        if (!response.ok) throw new Error("Survey point download failed");
        return response.json();
      }),
      loadLeaflet(),
    ]);
    if (snapshotAt !== data.snapshotAt) throw new Error("Map points and dashboard snapshot do not match");
    map = L.map(canvas, { scrollWheelZoom: false, maxZoom: 20 }).setView([10.55, 76.3], 7);
    const tileOptions = {
      attribution: 'Map data © <a href="https://www.google.com/maps">Google</a> · Selected bridge endpoints © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom: 20,
      noWrap: true,
    };
    const road = L.tileLayer("https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", tileOptions).addTo(map);
    const satellite = L.tileLayer("https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}", tileOptions);
    for (const tiles of [road, satellite]) {
      tiles.on("tileerror", () => { canvas.dataset.tilesUnavailable = "true"; });
      tiles.on("tileload", () => { delete canvas.dataset.tilesUnavailable; });
    }
    L.control.layers({ "Google Road": road, "Google Satellite": satellite }, null, { collapsed: false }).addTo(map);
    const markers = L.featureGroup().addTo(map);
    const points = data.features;

    function filterOffices() {
      const divisions = points.filter(({ properties }) => !divisionFilter.value || properties.division === divisionFilter.value);
      setOptions(subdivisionFilter, "All sub divisions", divisions.map(({ properties }) => properties.subdivision));
      setOptions(sectionFilter, "All sections", divisions.filter(({ properties }) =>
        !subdivisionFilter.value || properties.subdivision === subdivisionFilter.value
      ).map(({ properties }) => properties.section));
    }
    function fit() {
      const bounds = markers.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 17, animate: false });
    }
    function render() {
      const query = search.value.trim().toLowerCase();
      const locations = new Map();
      let count = 0;
      for (const { properties: point, geometry } of points) {
        if ((divisionFilter.value && point.division !== divisionFilter.value)
          || (subdivisionFilter.value && point.subdivision !== subdivisionFilter.value)
          || (sectionFilter.value && point.section !== sectionFilter.value)
          || (typeFilter.value && point.pointType !== typeFilter.value)
          || (structureFilter.value && point.type !== structureFilter.value)
          || !`${point.name} ${point.surveyName || ''} ${point.bridgeId || ''} ${point.pointId}`.toLowerCase().includes(query)) continue;
        const [lon, lat] = geometry.coordinates;
        const key = `${lat},${lon}`;
        if (!locations.has(key)) locations.set(key, { location: [lat, lon], items: [] });
        locations.get(key).items.push(point);
        count++;
      }
      markers.clearLayers();
      for (const { location, items } of locations.values()) {
        const point = items[0];
        const title = `${point.name} · ${labels[point.pointType]}`;
        const marker = L.circleMarker(location, {
          radius: 6, color: "#fff", weight: 1.5,
          fillColor: colours[point.pointType], fillOpacity: .95,
        }).addTo(markers);
        const path = marker.getElement();
        path.setAttribute("tabindex", "0");
        path.setAttribute("role", "button");
        path.setAttribute("aria-label", items.length > 1 ? `${title} and ${items.length - 1} more` : title);
        marker.bindPopup(() => popup(items, location), { maxHeight: 260 });
        path.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            marker.openPopup();
          }
        });
      }
      results.textContent = count ? `Showing ${format.format(count)} of ${format.format(points.length)} survey points` : "No survey points match the filters.";
      fitButton.disabled = !count;
      fit();
    }

    setOptions(divisionFilter, "All divisions", points.map(({ properties }) => properties.division));
    filterOffices();
    for (const control of [divisionFilter, subdivisionFilter]) {
      control.addEventListener("change", () => {
        if (control === divisionFilter) subdivisionFilter.value = "";
        sectionFilter.value = "";
        filterOffices();
        render();
      });
    }
    for (const control of [sectionFilter, typeFilter, structureFilter]) control.addEventListener("change", render);
    let searchTimer;
    search.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 150);
    });
    fitButton.addEventListener("click", fit);
    render();
  }

  tab.addEventListener("click", () => {
    if (map) map.invalidateSize({ pan: false });
    else if (!loading) loading = init().catch(() => {
      results.textContent = "The survey map could not load. Reload the dashboard to try again.";
    });
  });
}
