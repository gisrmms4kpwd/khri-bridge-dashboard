"""Rebuild the public aggregate snapshot from a downloaded QFieldCloud GeoPackage."""

import argparse
import json
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import openpyxl


def clean(value):
    return " ".join(str(value or "").casefold().split())


def section_key(value):
    return clean(value).removeprefix("bridges section ").replace("kasaragod", "kasargod")


def load_baseline(path):
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        return [
            (section_key(row[5]), " ".join(str(row[2]).split()))
            for row in workbook.worksheets[0].values
            if row[0] == "Bridge" and clean(row[2])
        ]
    finally:
        workbook.close()


def survey_totals(database, baseline):
    records = database.execute("""
        SELECT p.section, p.structure_type, p.bridge_id, p.structure_name,
               p.point_type, l.structure_name, p.point_id
        FROM bridge_survey_points AS p
        LEFT JOIN lookup_structure_name AS l ON p.structure_catalog_id = l.fid
        -- Synced empty forms may contain a generated point ID but no survey data.
        WHERE NOT (
            p.geom IS NULL AND p.section IS NULL AND p.structure_type IS NULL
            AND p.bridge_id IS NULL AND p.structure_name IS NULL
            AND p.structure_catalog_id IS NULL AND p.point_type IS NULL
        )
    """)
    points = []
    names_by_id = defaultdict(set)
    baseline_names = set(baseline)
    by_folded_name = defaultdict(set)
    for section, name in baseline:
        by_folded_name[section, clean(name)].add(name)
    for section, kind, structure_id, name, point_type, catalog_name, point_id in records:
        section, kind = section_key(section), clean(kind)
        point_type = clean(point_type)
        structure_id = clean(structure_id)
        name = " ".join(str(name or "").split())
        catalog_name = " ".join(str(catalog_name or "").split())
        if clean(name) in {"test", "test bridge", "test culvert"}:
            continue
        if not section or kind not in {"bridge", "culvert"} or not (structure_id or name or catalog_name):
            raise ValueError(f"Survey point has no usable structure identity: {section}, {kind}")
        name = catalog_name or name
        candidates = by_folded_name[section, clean(name)]
        if (section, name) not in baseline_names and len(candidates) == 1:
            name = next(iter(candidates))
        if structure_id and (section, name) in baseline_names:
            names_by_id[section, kind, structure_id].add(name)
        points.append((section, kind, structure_id, name, point_type, str(point_id or "").strip()))

    structures = defaultdict(set)
    point_details = defaultdict(lambda: defaultdict(list))
    labels = {}
    listed_types = {}
    for section, kind, structure_id, name, point_type, point_id in points:
        linked = names_by_id.get((section, kind, structure_id), set())
        if (section, name) in baseline_names:
            identity = ("baseline", name)
        elif len(linked) == 1:
            identity = ("baseline", next(iter(linked)))
        else:
            identity = ("new", structure_id or clean(name))
        if identity[0] == "baseline":
            key = section, identity[1]
            if listed_types.setdefault(key, kind) != kind:
                raise ValueError(f"Conflicting QField types for {identity[1]} in {section}")
        required_types = {"start", "end"} if kind == "bridge" else {"central"}
        if point_type not in required_types:
            continue
        structures[section, kind, identity].add(point_type)
        point_details[section, kind, identity][point_type].append(point_id)
        labels.setdefault((section, kind, identity), name or structure_id)

    totals = defaultdict(Counter)
    details = defaultdict(list)
    for (section, kind, identity), point_types in structures.items():
        required = {"start", "end"} if kind == "bridge" else {"central"}
        complete = required <= point_types
        if kind == "bridge":
            totals[section]["bridges"] += 1
            totals[section]["completed"] += complete
        else:
            totals[section]["culverts"] += 1
            totals[section]["culvertsCompleted"] += complete
        if identity[0] == "new":
            totals[section]["newBridges" if kind == "bridge" else "newCulverts"] += 1
        details[section].append({
            "name": identity[1] if identity[0] == "baseline" else labels[section, kind, identity],
            "type": kind,
            "new": identity[0] == "new",
            "points": {point: point_details[section, kind, identity][point] for point in sorted(point_types & required)},
            "status": "Complete" if complete else "In progress",
        })
    for section, name in baseline:
        kind = listed_types.get((section, name), "unconfirmed")
        if (section, kind, ("baseline", name)) not in structures:
            details[section].append({
                "name": name, "type": kind, "new": False, "points": {}, "status": "Not started",
            })
    return totals, details


def refresh(survey, inventory, output, snapshot_at=None):
    baseline = load_baseline(inventory)
    targets = Counter(section for section, _ in baseline)
    data = json.loads(output.read_text(encoding="utf-8").strip().removeprefix("const dashboardData = ").removesuffix(";"))
    sections = {section_key(row["section"]): row for row in data["sections"]}
    if sections.keys() != targets.keys():
        raise ValueError("The inventory and dashboard section lists differ")
    with closing(sqlite3.connect(survey.resolve().as_uri() + "?mode=ro", uri=True)) as database:
        totals, details = survey_totals(database, baseline)
    if totals.keys() - sections.keys():
        raise ValueError(f"Survey records have unknown sections: {totals.keys() - sections.keys()}")
    for key, row in sections.items():
        row["records"] = targets[key]
        for field in ("bridges", "completed", "culverts", "culvertsCompleted", "newBridges", "newCulverts"):
            row[field] = totals[key][field]
        row["structures"] = sorted(details[key], key=lambda item: (item["name"].casefold(), item["type"]))
    snapshot = snapshot_at or datetime.now(ZoneInfo("Asia/Kolkata"))
    data["date"] = snapshot.date().isoformat()
    data["snapshotAt"] = snapshot.isoformat(timespec="seconds")
    output.write_text("const dashboardData = " + json.dumps(data, indent=2) + ";\n", encoding="utf-8")
    additions = sum(row["newBridges"] + row["newCulverts"] for row in sections.values())
    print(f"Baseline: {len(baseline)}. New structures: {additions}. Revised target: {len(baseline) + additions}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("survey", type=Path, help="Current QFieldCloud project GeoPackage")
    parser.add_argument("inventory", type=Path, help="Updated unique bridge inventory workbook")
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("data.js"))
    parser.add_argument("--snapshot-at", type=datetime.fromisoformat, help="Timestamp when reprocessing an existing snapshot")
    args = parser.parse_args()
    refresh(args.survey, args.inventory, args.output, args.snapshot_at)
