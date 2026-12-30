"""Rebuild the public aggregate snapshot from a downloaded QFieldCloud GeoPackage."""

import argparse
import json
import sqlite3
import struct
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


DROPDOWN_EXCLUSIONS = json.loads(Path(__file__).with_name("dropdown-exclusions.json").read_text(encoding="utf-8"))
EXCLUDED_STRUCTURES = {
    section_key(section): {clean(name) for names in entries if isinstance(names, list) for name in names}
    for section, entries in DROPDOWN_EXCLUSIONS.items()
}
EXACT_EXCLUDED_STRUCTURES = {
    section_key(section): {
        (entry["exactName"], clean(entry.get("bridgeId")))
        for entry in entries if isinstance(entry, dict)
    }
    for section, entries in DROPDOWN_EXCLUSIONS.items()
}
STRUCTURE_RENAMES = {
    "padinjarethara": {
        "koodalkkadavu bridge": "Koodalkkadavu Bridge – across Panamaram river",
    },
    "thrissur": {
        "akamala": "Akamala ROB",
        "avanoou rob": "Athani ROB",
        "avanoor rob": "Athani ROB",
    },
}
BASELINE_TRANSFERS = {
    ("i thiruvananthapuram", "choottayil bridge"): ("iii thiruvananthapuram", "Choottayil Bridge"),
}
# This culvert was filed under the catalog entry for a bridge 7 km away.
OUTSIDE_INVENTORY_IDS = {
    ("thakazhi", "culvert", "tha1_c_27"),
    # NOR_B_35 is the inventoried bridge. The central point belongs to a separate culvert.
    ("north paravur", "culvert", "nor_c_2"),
}


def structure_name(section, value):
    name = " ".join(str(value or "").split())
    return STRUCTURE_RENAMES.get(section, {}).get(clean(name), name)


def excluded_structure(section, name, bridge_id=""):
    exact_names = EXACT_EXCLUDED_STRUCTURES.get(section, ())
    exact_name = str(name or "").strip()
    return (
        clean(name) in EXCLUDED_STRUCTURES.get(section, ())
        or (exact_name, "") in exact_names
        or (exact_name, bridge_id) in exact_names
    )


def load_baseline(path):
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        baseline = []
        for row in workbook.worksheets[0].values:
            if row[0] != "Bridge" or not clean(row[2]):
                continue
            section = section_key(row[5])
            name = structure_name(section, row[2])
            section, name = BASELINE_TRANSFERS.get((section, clean(name)), (section, name))
            if not excluded_structure(section, name):
                baseline.append((section, name))
        return baseline
    finally:
        workbook.close()


THREE_ARM_BRIDGES = {
    ("thiruvambady", "bridge", "thi2_b_58", 1912): "Three-arm Y-bridge. One Start and two End points are valid.",
    ("kozhikkodu", "bridge", "koz_b_17", 1864): "Three-arm bridge. One start and two end points are required. All three points are valid.",
}


def survey_totals(database, baseline):
    estimated_ids = {row[0] for row in database.execute(
        "SELECT trim(point_id) FROM bridge_survey_points WHERE remarks LIKE '[Estimated endpoint]%'"
    )}
    records = database.execute("""
        SELECT p.section, p.structure_type, p.bridge_id, p.structure_name,
               p.point_type, l.structure_name, p.point_id, p.structure_catalog_id
        FROM bridge_survey_points AS p
        LEFT JOIN lookup_structure_name AS l ON p.structure_catalog_id = l.fid
        -- Synced empty forms may contain a generated point ID but no survey data.
        WHERE NOT (
            p.geom IS NULL AND p.section IS NULL AND p.structure_type IS NULL
            AND p.bridge_id IS NULL AND p.structure_name IS NULL
            AND p.structure_catalog_id IS NULL AND p.point_type IS NULL
        )
        ORDER BY p.fid
    """)
    points = []
    survey_names = {}
    names_by_id = defaultdict(set)
    baseline_names = set(baseline)
    by_folded_name = defaultdict(set)
    for section, name in baseline:
        by_folded_name[section, clean(name)].add(name)
    for section, kind, raw_id, name, point_type, catalog_name, point_id, catalog_id in records:
        section, kind = section_key(section), clean(kind)
        point_type = clean(point_type)
        structure_id = clean(raw_id)
        name = structure_name(section, name)
        catalog_name = structure_name(section, catalog_name)
        if excluded_structure(section, catalog_name or name, structure_id) or clean(name) in EXCLUDED_STRUCTURES.get(section, ()):
            continue
        if clean(name) in {"test", "test bridge", "test culvert"}:
            continue
        if not section or kind not in {"bridge", "culvert"} or not (structure_id or name or catalog_name):
            raise ValueError(f"Survey point has no usable structure identity: {section}, {kind}")
        name = catalog_name or name
        # The field team entered the name manually for this inventoried crossing.
        if (section, kind, structure_id, clean(name)) == ("chalakudy", "bridge", "cha1_b_48", "olipukazha bridge"):
            survey_names[section, kind, structure_id] = name
            name = "Olippookazha bridge"
        candidates = by_folded_name[section, clean(name)]
        if (section, name) not in baseline_names and len(candidates) == 1:
            name = next(iter(candidates))
        if (structure_id and (section, name) in baseline_names
                and (section, kind, structure_id) not in OUTSIDE_INVENTORY_IDS):
            names_by_id[section, kind, structure_id].add(name)
        points.append((section, kind, structure_id, name, point_type, str(point_id or "").strip(), str(raw_id or "").strip(), catalog_id))

    structures = defaultdict(set)
    point_details = defaultdict(lambda: defaultdict(list))
    labels = {}
    bridge_ids = {}
    listed_types = {}
    review_groups = {}
    remarks = {}
    for section, kind, structure_id, name, point_type, point_id, raw_id, catalog_id in points:
        linked = names_by_id.get((section, kind, structure_id), set())
        if (section, kind, structure_id) in OUTSIDE_INVENTORY_IDS:
            identity = ("new", structure_id)
        elif (section, name) in baseline_names:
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
        # Inventory matching can combine different catalog entries under one bridge ID.
        # Group the original points before that information is lost.
        review_key = (section, kind, structure_id, catalog_id)
        if not structure_id and catalog_id is None:
            review_key = (section, kind, None, clean(name))
        review = review_groups.setdefault(review_key, {
            "name": name or raw_id, "type": kind, "catalogId": catalog_id,
            "bridgeId": raw_id or None, "points": {},
        })
        if review_key in THREE_ARM_BRIDGES:
            remarks[section, kind, identity] = THREE_ARM_BRIDGES[review_key]
        ids = review["points"].setdefault(point_type, [])
        if point_id not in ids:
            ids.append(point_id)
        structures[section, kind, identity].add(point_type)
        point_details[section, kind, identity][point_type].append(point_id)
        labels.setdefault((section, kind, identity), name or structure_id)
        # Keep the ID on the first recorded required point with an ID.
        if raw_id:
            bridge_ids.setdefault((section, kind, identity), raw_id)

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
        bridge_id = bridge_ids.get((section, kind, identity))
        survey_name = survey_names.get((section, kind, clean(bridge_id)))
        remark = remarks.get((section, kind, identity))
        estimated = any(pid in estimated_ids for ids in point_details[section, kind, identity].values() for pid in ids)
        if estimated:
            remark = " ".join(filter(None, [remark, "Estimated coordinates based on the section sheet length and original survey alignment. Field verification pending."]))
        details[section].append({
            **({"estimated": True} if estimated else {}),
            **({"remarks": remark} if remark else {}),
            **({"surveyName": survey_name} if survey_name else {}),
            "name": identity[1] if identity[0] == "baseline" else labels[section, kind, identity],
            "type": kind,
            "bridgeId": bridge_id,
            "new": identity[0] == "new",
            "points": {point: point_details[section, kind, identity][point] for point in sorted(point_types & required)},
            "status": "Complete" if complete else "In progress",
        })
    for section, name in baseline:
        kind = listed_types.get((section, name), "unconfirmed")
        if (section, kind, ("baseline", name)) not in structures:
            details[section].append({
                "name": name, "type": kind, "bridgeId": None, "new": False, "points": {}, "status": "Not started",
            })
    duplicates = defaultdict(list)
    for key, group in review_groups.items():
        section = key[0]
        if key in THREE_ARM_BRIDGES:
            group["allowedEnds"] = 2
            if len(group["points"].get("start", [])) <= 1 and len(group["points"].get("end", [])) <= 2:
                continue
        if any(len(ids) > 1 for ids in group["points"].values()):
            duplicates[section].append(group)
    return totals, details, duplicates


def map_features(database, sections, details):
    geometry = database.execute("""
        SELECT geometry_type_name, srs_id, z, m FROM gpkg_geometry_columns
        WHERE table_name = 'bridge_survey_points' AND column_name = 'geom'
    """).fetchone()
    if geometry != ("POINT", 4326, 0, 0):
        raise ValueError("Survey map expects two-dimensional WGS 84 points")
    by_id = {
        point_id: (section, item, point_type)
        for section, structures in details.items()
        for item in structures
        for point_type, ids in item["points"].items()
        for point_id in ids if point_id
    }
    for point_id, blob, estimated in database.execute(
        "SELECT trim(point_id), geom, remarks LIKE '[Estimated endpoint]%' FROM bridge_survey_points WHERE geom IS NOT NULL"
    ):
        if point_id not in by_id:
            continue
        if len(blob) < 29 or blob[:3] != b"GP\0":
            raise ValueError(f"Invalid GeoPackage geometry for {point_id}")
        flags = blob[3]
        if flags & 16:
            continue
        envelope = (flags >> 1) & 7
        if envelope > 4:
            raise ValueError(f"Invalid geometry envelope for {point_id}")
        offset = 8 + (0, 32, 48, 48, 64)[envelope]
        if len(blob) != offset + 21 or blob[offset] not in (0, 1):
            raise ValueError(f"Invalid point geometry for {point_id}")
        kind, lon, lat = struct.unpack_from(("<" if blob[offset] else ">") + "Idd", blob, offset + 1)
        if kind != 1 or not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError(f"Invalid coordinates for {point_id}")
        key, item, point_type = by_id[point_id]
        office = sections[key]
        yield {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(lon, 7), round(lat, 7)]},
            "properties": {
                "pointId": point_id, "name": item["name"], "bridgeId": item["bridgeId"], "type": item["type"],
                **({"surveyName": item["surveyName"]} if "surveyName" in item else {}),
                "pointType": point_type, "status": item["status"],
                **({"estimated": True} if estimated else {}),
                **{field: office[field] for field in ("division", "subdivision", "section")},
            },
        }


def section_completion_dates(database, details):
    captured = {
        point_id: datetime.fromisoformat(timestamp).astimezone(ZoneInfo("Asia/Kolkata"))
        for point_id, timestamp in database.execute(
            "SELECT trim(point_id), survey_timestamp FROM bridge_survey_points WHERE survey_timestamp IS NOT NULL"
        )
        if point_id and timestamp
    }
    for section, structures in details.items():
        if not structures or any(item["status"] != "Complete" for item in structures):
            continue
        first_points = [
            min((captured[point] for point in ids if point in captured), default=None)
            for item in structures for ids in item["points"].values()
        ]
        if first_points and all(first_points):
            yield section, max(first_points).isoformat()


def refresh(survey, inventory, output, snapshot_at=None):
    baseline = load_baseline(inventory)
    targets = Counter(section for section, _ in baseline)
    data = json.loads(output.read_text(encoding="utf-8").strip().removeprefix("const dashboardData = ").removesuffix(";"))
    sections = {section_key(row["section"]): row for row in data["sections"]}
    if sections.keys() != targets.keys():
        raise ValueError("The inventory and dashboard section lists differ")
    with closing(sqlite3.connect(survey.resolve().as_uri() + "?mode=ro", uri=True)) as database:
        totals, details, duplicates = survey_totals(database, baseline)
        if totals.keys() - sections.keys():
            raise ValueError(f"Survey records have unknown sections: {totals.keys() - sections.keys()}")
        features = list(map_features(database, sections, details))
        completion_dates = dict(section_completion_dates(database, details))
    for key, row in sections.items():
        row["records"] = targets[key]
        row["duplicateStructures"] = duplicates[key]
        row["completedAt"] = completion_dates.get(key)
        for field in ("bridges", "completed", "culverts", "culvertsCompleted", "newBridges", "newCulverts"):
            row[field] = totals[key][field]
        row["structures"] = sorted(details[key], key=lambda item: (item["name"].casefold(), item["type"]))
    snapshot = snapshot_at or datetime.now(ZoneInfo("Asia/Kolkata"))
    data["date"] = snapshot.date().isoformat()
    data["snapshotAt"] = snapshot.isoformat(timespec="seconds")
    data["dropdownExclusions"] = DROPDOWN_EXCLUSIONS
    map_data = {"type": "FeatureCollection", "snapshotAt": data["snapshotAt"], "features": features}
    output.with_name("survey-points.json").write_text(
        json.dumps(map_data, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8",
    )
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
