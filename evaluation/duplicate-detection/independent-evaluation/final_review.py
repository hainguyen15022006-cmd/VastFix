"""Final review consolidation. Private inputs and exports never enter Git trees.

Observation forms and benchmark scenarios are separate collections. Empty
assignments are coordination records, not evidence of a completed human review.
"""
from collections import Counter
from pathlib import Path
import argparse
import csv
import io
import json
import unicodedata
import shutil

from workflow import HERE, LABELS, adjudicate, agreement, aware, artifact_sha256, digest, dump, load, uid, validate

OBSERVATION_RANGES = ((1, 4, "Chúc"), (5, 8, "Dương"), (9, 12, "Sơn"),
                      (13, 16, "Thành Lê"), (17, 19, "Công Thành"),
                      (20, 22, "Hoàng Anh"), (23, 25, "Hải Anh"))
REVIEW_STATES = {"OK", "NEEDS_CORRECTION", "UNCERTAIN", "PENDING"}
LOCATION_SCOPE = {"A21": None, "2H": None,
                  "A10": {"8"}, "A30": {"1"}}
AREA_KINDS = {"ACADEMIC", "RESTROOM", "CORRIDOR", "TECHNICAL", "OTHER", "UNKNOWN"}


def person(value):
    return unicodedata.normalize("NFC", value.strip()).casefold()


def external_path(path, worktrees=()):
    """Resolve junctions and reject every ancestor Git checkout, not just this repo."""
    target = Path(path).expanduser().resolve()
    repo = HERE.parents[2].resolve()
    roots = [repo, *(Path(p).resolve() for p in worktrees)]
    if any(target == root or target.is_relative_to(root) for root in roots):
        raise ValueError("Private export must be outside every Git worktree")
    if any((parent / ".git").exists() for parent in (target, *target.parents)):
        raise ValueError("Private export has a Git worktree ancestor")
    return target


def observations():
    return [{"observation_id": f"VF-OBS-{number:03}", "assigned_reviewer": reviewer,
             "original_value": None, "proposed_correction": None, "reason": None,
             "actual_reviewer": None, "status": "PENDING", "decision_date": None,
             "building": None, "floor": None, "room": None, "area_kind": None, "equipment_id": None,
             "incident_at": None, "evidence": [], "firsthand_confirmation": None,
             "benchmark_cluster_id": None, "mapping_evidence": None}
            for first, last, reviewer in OBSERVATION_RANGES for number in range(first, last + 1)]


def validate_observations(rows, cluster_ids=()):
    expected = {r["observation_id"]: r["assigned_reviewer"] for r in observations()}
    ids = [r.get("observation_id") for r in rows]
    if len(ids) != len(set(ids)) or set(ids) != set(expected):
        raise ValueError("Observation review must cover VF-OBS-001 through 025 exactly once")
    warnings = []
    for r in rows:
        if r.get("assigned_reviewer") != expected[r["observation_id"]]:
            raise ValueError("Invalid observation assignment")
        if r.get("status") not in REVIEW_STATES:
            raise ValueError("Invalid observation review state")
        if r["status"] != "PENDING":
            if not all(r.get(k) for k in ("original_value", "reason", "actual_reviewer", "decision_date")):
                raise ValueError("Completed review requires original content, reason, reviewer and date")
            if person(r["actual_reviewer"]) != person(r["assigned_reviewer"]):
                raise ValueError("Actual reviewer differs from assigned observation reviewer")
            aware(r["decision_date"])
        if r["status"] == "NEEDS_CORRECTION" and not r.get("proposed_correction"):
            raise ValueError("Correction requires proposed value")
        building, floor = r.get("building"), str(r.get("floor") or "")
        area_kind = r.get("area_kind")
        if area_kind is not None and area_kind not in AREA_KINDS:
            raise ValueError("Invalid observation area kind")
        if building and (building not in LOCATION_SCOPE or
                         LOCATION_SCOPE[building] is not None and floor not in LOCATION_SCOPE[building]):
            raise ValueError("Observation location outside the requested collection scope")
        # The leader-confirmed 4–8 restriction describes A21 academic space only.
        # Unknown area kinds need clarification, never automatic relocation.
        if building == "A21" and area_kind == "ACADEMIC" and floor not in {"4", "5", "6", "7", "8"}:
            raise ValueError("A21 academic learning-area floor must be 4–8")
        if building == "A21" and area_kind in (None, "UNKNOWN"):
            warnings.append({"observation_id": r["observation_id"], "reason": "AREA_KIND_MISSING_ACADEMIC_SCOPE_NOT_ASSESSED"})
        if r.get("incident_at"):
            aware(r["incident_at"])
        if r.get("firsthand_confirmation") is not None and type(r["firsthand_confirmation"]) is not bool:
            raise ValueError("Firsthand confirmation must be an explicit boolean or blank")
        if not isinstance(r.get("evidence", []), list) or any(not isinstance(e, str) or not e.strip() for e in r.get("evidence", [])):
            raise ValueError("Observation evidence must be a list of nonblank source references")
        if r.get("firsthand_confirmation") and not r.get("evidence"):
            raise ValueError("Firsthand confirmation requires supporting evidence")
        if r.get("firsthand_confirmation"):
            required = ("actual_reviewer", "decision_date", "incident_at", "building", "floor", "room", "equipment_id", "original_value")
            if any(not r.get(k) for k in required):
                raise ValueError("Firsthand confirmation requires a named dated witness, incident time, location and equipment")
            aware(r["decision_date"])
        if r.get("benchmark_cluster_id") and (r["benchmark_cluster_id"] not in cluster_ids or not r.get("mapping_evidence")):
            raise ValueError("Observation to benchmark mapping requires a valid cluster and explicit evidence")
    return {"forms": len(rows), "original_forms_available": sum(bool(r.get("original_value")) for r in rows),
            "status_counts": dict(Counter(r["status"] for r in rows)), "scope_warnings": warnings}


def quality_inventory(data, sources):
    counts = validate(data, sources)
    records = [*data["clusters"], *data["descriptions"]]
    issues = []
    registry = {r["source_id"] for r in sources["sources"]}
    for r in records:
        key = r.get("cluster_id") if "description_id" not in r else r["description_id"]
        missing = [k for k in ("evidence",) if not r.get(k)]
        if r["source_type"] == "SCENARIO":
            missing += ["physical_occurrence_evidence", "verified_incident_timestamp", "verified_equipment_identity", "verified_sublocation"]
        if not set(r["source_ids"]) <= registry:
            missing.append("unregistered_source")
        if missing:
            issues.append({"item_id": key, "missing": missing, "source_type": r["source_type"],
                           "review_origin": r.get("review_origin"), "occurrence_status": r["occurrence_status"]})
    import re
    hint = re.compile(r"\b(?:NON_DUPLICATE|DUPLICATE|UNCERTAIN|CP[3-5]-N\d+)\b", re.IGNORECASE)
    hints = [{"description_id": d["description_id"], "reason": "EXPLICIT_REFERENCE_TOKEN_IN_MODEL_TEXT"}
             for d in data["descriptions"] if hint.search(d["text"])]
    technical = {"status": "PASS_SCHEMA_METADATA_AND_REFERENCE_CONSISTENCY",
                 "clusters_checked": len(data["clusters"]), "descriptions_checked": len(data["descriptions"]),
                 "linked_descriptions_checked": sum(d["cluster_id"] is not None for d in data["descriptions"]),
                 "reference_pairs_checked": len(data["reference_pairs"]),
                 "reference_label_counts": dict(Counter(p["label"] for p in data["reference_pairs"])),
                 "explicit_reference_hint_count": len(hints), "explicit_reference_hints": hints,
                 "scope": "Automated structure, parent metadata, floor wording, provenance and construction-reference checks. Semantic plausibility, human review and physical verification are separate."}
    return {"dataset_version": data["dataset_version"], "dataset_sha256": digest(data),
            "counts": counts, "clusters": len(data["clusters"]), "descriptions": len(data["descriptions"]),
            "languages": dict(Counter(d["language"] for d in data["descriptions"])),
            "buildings": dict(Counter(c["building"] for c in data["clusters"])),
            "physically_verified_clusters": sum(c["occurrence_status"] == "VERIFIED_OBSERVATION" for c in data["clusters"]),
            "review_origins": dict(Counter(r.get("review_origin", "UNSPECIFIED") for r in records)),
            "source_availability": "Registry references available; physical evidence not supplied",
            "images": {"supplied": 0, "usage_permissions_verified": 0, "status": "N/A_NO_IMAGES_SUPPLIED"},
            "target_buildings": "3–5", "target_clusters": "20–25",
            "cluster_count_target_met": 20 <= len(data["clusters"]) <= 25,
            "building_count_target_met": 3 <= len({c["building"] for c in data["clusters"]}) <= 5,
            "technical_validation": technical, "issues": issues}


def blind_pairs(data):
    """Only pair text and visible metadata; no cluster/reference ID, label or reason."""
    descriptions = {d["description_id"]: d for d in data["descriptions"]}
    packet, mapping = [], {}
    for p in data["reference_pairs"]:
        key = uid("final-pair/" + p["case_id"])
        a, b = (descriptions[p[k]] for k in ("left", "right"))
        packet.append({"pair_id": key, "left_text": a["text"], "right_text": b["text"],
                       "languages": a["language"] + "-" + b["language"],
                       "left_location": [a["building"], a["floor"], a["area"], a["object_detail"]],
                       "right_location": [b["building"], b["floor"], b["area"], b["object_detail"]]})
        mapping[key] = {"left": p["left"], "right": p["right"], "case_id": p["case_id"],
                        "authors": sorted(set(a["authors"] + b["authors"] + [data["coordinator"]]))}
    return packet, mapping


def pair_agreement(packet_ids, left, right):
    if not set(left) <= set(packet_ids) or not set(right) <= set(packet_ids):
        raise ValueError("Unknown pair reference")
    if any(v not in LABELS for v in [*left.values(), *right.values()]):
        raise ValueError("Invalid annotation label")
    result = agreement(left, right)
    shared = sorted(left.keys() & right.keys())
    labels = sorted(LABELS)
    result.update({"unit": "explicit blinded comparison pair, before adjudication",
                   "expected_pairs": len(packet_ids), "valid_paired_annotations": len(shared),
                   "missing_valid_pairs": len(set(packet_ids) - set(shared)),
                   "missing_left": len(set(packet_ids) - set(left)), "missing_right": len(set(packet_ids) - set(right)),
                   "agreement_labels": labels,
                   "agreement_matrix": [[sum(left[k] == a and right[k] == b for k in shared) for b in labels] for a in labels],
                   "disagreements": [{"pair_id": k, "left": left[k], "right": right[k]} for k in shared if left[k] != right[k]],
                   "status": "N/A_MISSING_VALID_PAIRS" if not shared else "N/A_UNDEFINED_KAPPA" if result["cohens_kappa"] is None else "CALCULATED"})
    return result


def validate_pair_labels(rows, mapping, dataset_sha, assigned_reviewer, exposure):
    result = {}
    seen = set()
    for r in rows:
        key = r.get("pair_id")
        if key not in mapping or key in seen:
            raise ValueError("Unknown or duplicate pair ID")
        seen.add(key)
        if r.get("dataset_sha256") != dataset_sha:
            raise ValueError("Dataset checksum mismatch")
        if not any(r.get(k) for k in ("label", "reason", "reviewer", "reviewed_at", "blindness_confirmation")):
            continue
        who = r.get("reviewer", "")
        if person(who) != person(assigned_reviewer) or person(who) in {person(x) for x in mapping[key]["authors"]}:
            raise ValueError("Unassigned reviewer or author/coordinator")
        known = exposure.get(person(who), {})
        if known.get("reference_access") != "NO" or known.get("authorship_checked") is not True or key in known.get("seen_pairs", []):
            raise ValueError("Reference exposure unknown or already exposed")
        aware(known.get("attested_at"))
        if r.get("blindness_confirmation") != "NO_REFERENCE_ACCESS":
            raise ValueError("Reviewer must explicitly confirm blindness")
        if r.get("label") not in LABELS or not r.get("reason", "").strip():
            raise ValueError("Label and reason required")
        aware(r.get("reviewed_at"))
        if aware(r["reviewed_at"]) < aware(known["attested_at"]):
            raise ValueError("Exposure attestation must precede annotation")
        result[key] = r["label"]
    return result


def manager_trials(rows):
    """Measure human trial decisions only. Integration fixtures are ineligible."""
    seen, errors, eligible = set(), [], []
    for row in rows:
        key = row.get("trial_id")
        if not key or key in seen:
            raise ValueError("Missing/duplicate trial ID")
        seen.add(key)
        needed = ("manager", "decided_at", "reason", "expected_reason", "evidence", "source_issue", "target_issue")
        if row.get("data_kind") != "HUMAN_TRIAL" or any(not row.get(k) for k in needed) or row.get("expected") not in LABELS or row.get("decision") not in {"MERGE", "KEEP_SEPARATE", "DEFER"}:
            errors.append({"trial_id": key, "reason": "Missing genuine trial outcome, identity, time, expected relation/reason or evidence"})
            continue
        aware(row["decided_at"])
        if row.get("reversed_at"):
            if aware(row["reversed_at"]) < aware(row["decided_at"]) or not row.get("reversal_reason") or row["decision"] != "MERGE":
                raise ValueError("Reverse trial requires an earlier merge and a dated reason")
        elif row.get("reversal_reason"):
            raise ValueError("Reverse reason requires a reversal timestamp")
        if row["source_issue"] == row["target_issue"]:
            raise ValueError("Self merge is not an eligible trial")
        eligible.append(row)
    merges = [r for r in eligible if r["decision"] == "MERGE" and r["expected"] != "UNCERTAIN"]
    wrong = [r for r in merges if r["expected"] == "NON_DUPLICATE"]
    return {"status": "CALCULATED" if merges else "N/A_NO_ELIGIBLE_HUMAN_MERGES", "submitted_trials": len(rows),
            "eligible_trials": len(eligible), "known_expected_merges": len(merges), "false_merges": len(wrong),
            "false_merge_rate": len(wrong) / len(merges) if merges else None,
            "uncertain_merges_excluded": sum(r["decision"] == "MERGE" and r["expected"] == "UNCERTAIN" for r in eligible),
            "excluded_trials": errors, "definition": "MERGE decisions with NON_DUPLICATE expected outcome / MERGE decisions with known expected outcome"}


def prepare_final(source, destination):
    """Create a new private package, preserving all original CP4 files byte for byte."""
    source, destination = external_path(source), external_path(destination)
    if destination.exists():
        raise ValueError("Destination already exists; preserve prior human review")
    data, sources = load(source / "dataset.json"), load(source / "sources.json")
    inventory = quality_inventory(data, sources)
    historical = load(source / "results/checksums.json")
    for name, expected in historical["files"].items():
        file = (source / name).resolve()
        if not file.is_relative_to(source) or artifact_sha256(file) != expected:
            raise ValueError("Historical CP4 artifact checksum mismatch: " + name)
    shutil.copytree(source, destination / "benchmark")
    original_hashes = {p.relative_to(source).as_posix(): artifact_sha256(p) for p in source.rglob("*") if p.is_file()}
    dump(destination / "historical-preservation.json", {"dataset_sha256": digest(data), "files": original_hashes})
    dump(destination / "review/observations.json", observations())
    dump(destination / "review/manager-trials.json", [])
    dump(destination / "review/quality-inventory.json", inventory)
    packet, mapping = blind_pairs(data)
    dump(destination / "annotations/private-map.json", mapping)
    dump(destination / "annotations/blind-pairs.json", packet)
    dump(destination / "annotations/status.json", pair_agreement(mapping, {}, {}))
    dump(destination / "annotations/exposure.json", {person(name): {"reference_access": "YES" if name == data["coordinator"] else "UNKNOWN",
           "attested_at": None, "authorship_checked": False, "seen_pairs": [], "note": "Coordinator constructed/reviewed reference" if name == data["coordinator"] else "Eligibility requires actual author/access history and prior attestation"}
           for _, _, name in OBSERVATION_RANGES})
    fields = ["pair_id", "dataset_sha256", "label", "reason", "reviewer", "reviewed_at", "blindness_confirmation"]
    for slot in ("A", "B"):
        path = destination / "annotations" / ("reviewer-" + slot + ".csv")
        with path.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=fields)
            writer.writeheader()
            writer.writerows({"pair_id": r["pair_id"], "dataset_sha256": digest(data)} for r in packet)
    return {"inventory": {k: v for k, v in inventory.items() if k != "issues"},
            "observation_review": validate_observations(observations()), "independent_pairs": len(mapping)}


def consolidate(package, left_path, right_path, reviewer_1, reviewer_2, exposure, adjudication=()):
    """Preserve submitted bytes by digest; raw labels and adjudication stay separate."""
    import hashlib
    package = external_path(package)
    data = load(package / "benchmark/dataset.json")
    _, mapping = blind_pairs(data)
    if person(reviewer_1) == person(reviewer_2):
        raise ValueError("Two independent reviewers required")
    labels, hashes, submissions = [], {}, []
    for slot, file, reviewer in (("left", left_path, reviewer_1), ("right", right_path, reviewer_2)):
        file = external_path(file)
        raw = file.read_bytes()
        sha = hashlib.sha256(raw).hexdigest()
        archive = package / "annotations/raw" / (sha + file.suffix)
        if archive.exists() and archive.read_bytes() != raw:
            raise ValueError("Raw archive collision")
        submissions.append((archive, raw))
        rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline="")))
        labels.append(validate_pair_labels(rows, mapping, digest(data), reviewer, exposure))
        hashes[slot] = sha
    before = pair_agreement(mapping, *labels)
    # Reuse tested equivalence and third-reviewer validation on description pairs.
    pairs = {k: tuple(sorted((r["left"], r["right"]))) for k, r in mapping.items()}
    if len(set(pairs.values())) != len(pairs):
        raise ValueError("Duplicate comparison pairs")
    left = {pairs[k]: v for k, v in labels[0].items()}
    right = {pairs[k]: v for k, v in labels[1].items()}
    decisions = [{**r, "left": pairs[r["pair_id"]][0], "right": pairs[r["pair_id"]][1]} for r in adjudication]
    authors = {a for row in mapping.values() for a in row["authors"]}
    resolved, pending = adjudicate(left, right, decisions, {reviewer_1, reviewer_2}, authors)
    report = {"dataset_sha256": digest(data), "pre_adjudication": before, "raw_sha256": hashes,
              "raw_labels": {"left": labels[0], "right": labels[1]},
              "adjudication": list(adjudication), "resolved": {k: resolved[p] for k, p in pairs.items() if p in resolved},
              "pending_disagreements": [k for k, p in pairs.items() if p in pending]}
    path = package / "annotations/agreement.json"
    if path.exists():
        prior = load(path)
        if prior == report:
            return report
        for slot in ("left", "right"):
            for key, value in prior.get("raw_labels", {}).get(slot, {}).items():
                if report["raw_labels"][slot].get(key) != value:
                    raise ValueError("Prior reviewer decisions are immutable; use a new review package version")
        if any(row not in report["adjudication"] for row in prior.get("adjudication", [])):
            raise ValueError("Prior adjudication is immutable; use a new review package version")
        dump(package / "annotations/history" / (digest(prior) + ".json"), prior)
    for archive, raw in submissions:
        archive.parent.mkdir(parents=True, exist_ok=True)
        if not archive.exists():
            archive.write_bytes(raw)
    dump(package / "annotations/history" / (digest(report) + ".json"), report)
    dump(path, report)
    return report


def workbook_cells(workbook, sheet_name):
    """Read typed OOXML cells without depending on a desktop Office installation."""
    import posixpath
    import xml.etree.ElementTree as ET
    import zipfile
    workbook = external_path(workbook)
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(workbook) as archive:
        shared = ["".join(n.itertext()) for n in ET.fromstring(archive.read("xl/sharedStrings.xml"))] if "xl/sharedStrings.xml" in archive.namelist() else []
        book = ET.fromstring(archive.read("xl/workbook.xml"))
        rels = {r.attrib["Id"]: r.attrib["Target"] for r in ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))}
        sheet = next((s for s in book.find("m:sheets", ns) if s.attrib["name"] == sheet_name), None)
        if sheet is None:
            raise ValueError("Review worksheet missing: " + sheet_name)
        target = rels[sheet.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]]
        target = target.lstrip("/") if target.startswith("/") else posixpath.normpath("xl/" + target)
        cells = {}
        for cell in ET.fromstring(archive.read(target)).findall("m:sheetData/m:row/m:c", ns):
            if cell.find("m:f", ns) is not None:
                raise ValueError("Human review input must contain explicit values, not formulas")
            value = cell.find("m:v", ns)
            text = value.text if value is not None and value.text else ""
            if cell.attrib.get("t") == "s": text = shared[int(text)]
            if cell.attrib.get("t") == "inlineStr": text = "".join(cell.find("m:is", ns).itertext())
            cells[cell.attrib["r"]] = text
    return cells


def import_observation_workbook(package, workbook):
    """Import explicit cells, keep original content immutable and archive raw bytes."""
    import hashlib
    package, workbook = external_path(package), external_path(workbook)
    cells = workbook_cells(workbook, "Observation_Review")
    original = load(package / "review/observations.json")
    by_id = {r["observation_id"]: r for r in original}
    result = []
    columns = dict(B="observation_id", C="assigned_reviewer", D="original_value", E="building", F="floor", G="room", H="equipment_id",
                   I="incident_at", J="evidence", K="status", L="proposed_correction", M="reason", N="actual_reviewer", O="decision_date",
                   P="firsthand_confirmation", Q="benchmark_cluster_id", R="mapping_evidence", S="area_kind")
    for row in range(6, 31):
        record = {name: cells.get(c + str(row), "").strip() or None for c, name in columns.items()}
        confirmation = record["firsthand_confirmation"]
        if confirmation not in (None, "YES_WITH_EVIDENCE", "NO", "UNCERTAIN"):
            raise ValueError("Invalid firsthand confirmation")
        record["firsthand_confirmation"] = True if confirmation == "YES_WITH_EVIDENCE" else False if confirmation == "NO" else None
        record["evidence"] = (record["evidence"] or "").splitlines()
        prior = by_id.get(record["observation_id"])
        if not prior or prior.get("original_value") and prior["original_value"] != record["original_value"]:
            raise ValueError("Original content is immutable; record a proposed correction")
        if prior.get("status") != "PENDING" and prior != record:
            raise ValueError("Prior observation decisions are immutable; use a new review package version")
        result.append(record)
    data = load(package / "benchmark/dataset.json")
    summary = validate_observations(result, {c["cluster_id"] for c in data["clusters"]})
    if result == original:
        return summary
    sha = hashlib.sha256(workbook.read_bytes()).hexdigest()
    raw = package / "review/raw" / (sha + ".xlsx")
    raw.parent.mkdir(parents=True, exist_ok=True)
    if not raw.exists(): raw.write_bytes(workbook.read_bytes())
    revision = {"raw_workbook_sha256": sha, "previous_review_sha256": digest(original),
                "observation_review_sha256": digest(result), "summary": summary,
                "change_decisions": [{k: r[k] for k in ("observation_id", "original_value", "proposed_correction", "reason", "actual_reviewer", "status", "decision_date")} for r in result]}
    dump(package / "review/history" / (digest(original) + ".json"), original)
    dump(package / "review/history" / (digest(result) + ".json"), result)
    dump(package / "review/revisions" / (sha + ".json"), revision)
    dump(package / "review/observations.json", result)
    return summary


def import_manager_workbook(package, workbook):
    """Import actual trial rows; preserve prior trials and exact submitted bytes."""
    import hashlib
    import re
    package, workbook = external_path(package), external_path(workbook)
    cells = workbook_cells(workbook, "Manager_Trials")
    columns = dict(B="trial_id", C="data_kind", D="source_issue", E="target_issue", F="expected",
                   G="expected_reason", H="decision", I="reason", J="manager", K="decided_at",
                   L="evidence", M="reversed_at", N="reversal_reason")
    numbers = sorted({int(re.search(r"\d+$", key)[0]) for key in cells if re.search(r"\d+$", key)})
    rows = []
    for number in numbers:
        if number < 6:
            continue
        row = {name: cells.get(c + str(number), "").strip() or None for c, name in columns.items()}
        if any(row.values()):
            rows.append(row)
    report = manager_trials(rows)
    if report["excluded_trials"]:
        raise ValueError("Submitted manager rows are incomplete or synthetic; keep them outside human trial measurements")
    path = package / "review/manager-trials.json"
    prior = load(path)
    by_id = {r["trial_id"]: r for r in prior}
    for row in rows:
        prior_row = by_id.get(row["trial_id"])
        if prior_row is not None and any(prior_row.get(k) != v for k, v in row.items()):
            raise ValueError("Existing trial is immutable; preserve it and submit a new trial ID")
        if prior_row is None:
            by_id[row["trial_id"]] = row
    combined = list(by_id.values())
    report = manager_trials(combined)
    if combined == prior:
        return report
    raw = workbook.read_bytes()
    sha = hashlib.sha256(raw).hexdigest()
    archive = package / "review/raw" / (sha + ".xlsx")
    archive.parent.mkdir(parents=True, exist_ok=True)
    if not archive.exists():
        archive.write_bytes(raw)
    dump(package / "review/manager-revisions" / (sha + ".json"),
         {"raw_workbook_sha256": sha, "previous_trials_sha256": digest(prior), "summary": report})
    dump(path, combined)
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--package", type=Path, required=True)
    p.add_argument("--benchmark-source", type=Path, help="Prepare a NEW private package from an intact CP4 package")
    p.add_argument("--review-workbook", type=Path, help="Validate and import only Observation_Review, preserving raw workbook")
    p.add_argument("--manager-workbook", type=Path, help="Import genuine Manager_Trials with immutable history and raw workbook archive")
    p.add_argument("--left", type=Path)
    p.add_argument("--right", type=Path)
    p.add_argument("--reviewer-1")
    p.add_argument("--reviewer-2")
    p.add_argument("--exposure", type=Path)
    p.add_argument("--adjudication", type=Path)
    args = p.parse_args()
    if args.manager_workbook:
        print(json.dumps(import_manager_workbook(args.package, args.manager_workbook), ensure_ascii=False, indent=2))
        return
    if args.review_workbook:
        print(json.dumps(import_observation_workbook(args.package, args.review_workbook), ensure_ascii=False, indent=2))
        return
    if args.benchmark_source:
        print(json.dumps(prepare_final(args.benchmark_source, args.package), ensure_ascii=False, indent=2))
        return
    if not all((args.left, args.right, args.reviewer_1, args.reviewer_2, args.exposure)):
        p.error("Consolidation requires two raw files, two reviewers and actual exposure attestations")
    result = consolidate(args.package, args.left, args.right, args.reviewer_1, args.reviewer_2,
                         load(args.exposure), load(args.adjudication) if args.adjudication else [])
    print(json.dumps(result["pre_adjudication"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
