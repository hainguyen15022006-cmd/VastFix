"""Validate reviewer allocation, isolated raw labels, timestamps, and adjudication."""

import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path

LABELS = {"DUPLICATE", "NOT_DUPLICATE", "UNCERTAIN"}
RAW_FIELDS = {"cluster_id", "case_id", "query_id", "candidate_id", "label", "reason", "needed_information", "reviewer", "reviewed_at"}
ADJ_FIELDS = {"cluster_id", "case_id", "query_id", "candidate_id", "reviewer_1", "label_1", "reason_1",
              "reviewer_2", "label_2", "reason_2", "adjudicator", "final_label", "reason",
              "needed_information", "adjudicated_at"}


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def timestamp_ok(value):
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except (AttributeError, ValueError):
        return False
    return parsed.tzinfo is not None


def validate_assignments(rows):
    errors, assignments = [], {}
    for line, row in enumerate(rows, 2):
        cid = (row.get("cluster_id") or "").strip()
        if not cid:
            errors.append({"line": line, "code": "MISSING_CLUSTER_ID"})
            continue
        if cid in assignments:
            errors.append({"line": line, "code": "DUPLICATE_ASSIGNMENT", "cluster_id": cid})
            continue
        author = (row.get("cluster_author") or "").strip().casefold()
        r1, r2 = (row.get("reviewer_1") or "").strip(), (row.get("reviewer_2") or "").strip()
        adjudicator = (row.get("adjudicator") or "").strip()
        people = [r1.casefold(), r2.casefold(), adjudicator.casefold()]
        if not r1 or not r2 or not adjudicator:
            errors.append({"line": line, "code": "INCOMPLETE_ASSIGNMENT", "cluster_id": cid})
        if len(set(people)) != 3:
            errors.append({"line": line, "code": "ASSIGNED_ROLES_MUST_BE_DISTINCT", "cluster_id": cid})
        if author and author in people:
            errors.append({"line": line, "code": "AUTHOR_CANNOT_REVIEW_OR_ADJUDICATE", "cluster_id": cid})
        assignments[cid] = {
            "author": row.get("cluster_author", "").strip(),
            "reviewers": {r1, r2} if r1 and r2 else set(),
            "adjudicator": adjudicator, "status": (row.get("assignment_status") or "").strip(),
        }
    return assignments, errors


def validate_workflow(assignments_rows, pilot, raw_files=(), adjudication_rows=()):
    assignments, errors = validate_assignments(assignments_rows)
    cluster_ids = {cluster["cluster_id"] for cluster in pilot.get("clusters", [])}
    report_ids = {report["report_id"] for report in pilot.get("reports", [])}
    report_cluster = {report["report_id"]: report["cluster_id"] for report in pilot.get("reports", [])}
    case_map = {case["case_id"]: case for case in pilot.get("cases", [])}
    for cid, assignment in assignments.items():
        if assignment["status"] == "ASSIGNED" and cid not in cluster_ids:
            errors.append({"code": "ASSIGNED_CLUSTER_NOT_IN_PILOT", "cluster_id": cid})
    unassigned_pilot_clusters = sorted(cluster_ids - {
        cid for cid, assignment in assignments.items() if assignment["status"] == "ASSIGNED"
    })
    expected_pairs = set()
    if len(case_map) != len(pilot.get("cases", [])):
        errors.append({"code": "DUPLICATE_CASE_ID"})
    for case_id, case in case_map.items():
        qid = case.get("query_id")
        cid = report_cluster.get(qid)
        candidates = case.get("candidate_ids", [])
        if cid is None or len(candidates) != len(set(candidates)) or qid in candidates or not candidates or any(c not in report_ids for c in candidates):
            errors.append({"code": "INVALID_CASE_REFERENCES", "case_id": case_id})
            continue
        expected_pairs.update((cid, case_id, qid, candidate) for candidate in candidates)
    raw_by_pair = defaultdict(dict)
    label_counts = defaultdict(int)
    incomplete_pairs = []
    final_labels = {}
    raw_count = 0

    for path, rows in raw_files:
        if not rows:
            continue
        if not RAW_FIELDS.issubset(rows[0].keys()):
            errors.append({"code": "RAW_LABEL_MISSING_COLUMNS", "file": str(path),
                           "fields": sorted(RAW_FIELDS - set(rows[0].keys()))})
            continue
        seen_in_file = set()
        file_reviewers = set()
        for line, row in enumerate(rows, 2):
            cid, case_id = row["cluster_id"].strip(), row["case_id"].strip()
            qid, candidate_id = row["query_id"].strip(), row["candidate_id"].strip()
            reviewer, label = row["reviewer"].strip(), row["label"].strip().upper()
            key = (cid, case_id, qid, candidate_id)
            if not all(key) or not reviewer:
                errors.append({"file": str(path), "line": line, "code": "MISSING_KEY_OR_REVIEWER"})
                continue
            if key in seen_in_file:
                errors.append({"file": str(path), "line": line, "code": "DUPLICATE_RAW_LABEL", "key": key})
                continue
            seen_in_file.add(key)
            file_reviewers.add(reviewer)
            raw_count += 1
            if not timestamp_ok(row["reviewed_at"]):
                errors.append({"file": str(path), "line": line, "code": "INVALID_REVIEW_TIMESTAMP"})
            if not row["reason"].strip():
                errors.append({"file": str(path), "line": line, "code": "LABEL_REASON_REQUIRED"})
            if label not in LABELS:
                errors.append({"file": str(path), "line": line, "code": "INVALID_LABEL", "label": label})
            assignment = assignments.get(cid)
            if cid not in cluster_ids or assignment is None or assignment["status"] == "DRAFT_ONLY":
                errors.append({"file": str(path), "line": line, "code": "LABEL_CLUSTER_NOT_IN_PILOT", "cluster_id": cid})
            elif reviewer not in assignment["reviewers"]:
                errors.append({"file": str(path), "line": line, "code": "REVIEWER_NOT_ASSIGNED", "cluster_id": cid, "reviewer": reviewer})
            if case_id not in case_map:
                errors.append({"file": str(path), "line": line, "code": "UNKNOWN_CASE_ID", "case_id": case_id})
            else:
                case = case_map[case_id]
                if case.get("query_id") != qid or candidate_id not in case.get("candidate_ids", []):
                    errors.append({"file": str(path), "line": line, "code": "PAIR_NOT_IN_CASE", "case_id": case_id})
                if report_cluster.get(qid) != cid or report_cluster.get(candidate_id) is None:
                    errors.append({"file": str(path), "line": line, "code": "PAIR_CLUSTER_REFERENCE_MISMATCH", "case_id": case_id})
            if qid not in report_ids or candidate_id not in report_ids:
                errors.append({"file": str(path), "line": line, "code": "UNKNOWN_REPORT_ID"})
            if label in LABELS:
                label_counts[label] += 1
                if reviewer in raw_by_pair[key]:
                    errors.append({"file": str(path), "line": line, "code": "DUPLICATE_REVIEWER_PAIR_LABEL", "key": key})
                raw_by_pair[key][reviewer] = {"label": label, "reason": row["reason"].strip()}
        if len(file_reviewers) > 1:
            errors.append({"file": str(path), "code": "RAW_FILE_MUST_HAVE_ONE_REVIEWER"})

    disagreements = {}
    for key, labels in raw_by_pair.items():
        cid = key[0]
        assignment = assignments.get(cid)
        if assignment and set(labels) == assignment["reviewers"]:
            r1, r2 = sorted(labels)
            if labels[r1]["label"] != labels[r2]["label"]:
                disagreements[key] = {"reviewers": {r1, r2}, "labels": {r1: labels[r1]["label"], r2: labels[r2]["label"]}}
            else:
                final_labels[key] = {"label": labels[r1]["label"], "reason": labels[r1]["reason"], "reviewers": [r1, r2]}
    # Cover every declared pair, including pairs/cases absent from ALL raw files.
    for key in sorted(expected_pairs):
        assignment = assignments.get(key[0])
        received = set(raw_by_pair.get(key, {}))
        required = assignment["reviewers"] if assignment else set()
        if not required or received != required:
            incomplete_pairs.append({"key": key, "received_reviewers": sorted(received), "required_reviewers": sorted(required)})

    adjudicated = set()
    for line, row in enumerate(adjudication_rows, 2):
        if not any((value or "").strip() for value in row.values()):
            continue
        missing = ADJ_FIELDS - set(row)
        key = tuple((row.get(name) or "").strip() for name in ("cluster_id", "case_id", "query_id", "candidate_id"))
        if missing or not all(key):
            errors.append({"line": line, "code": "INCOMPLETE_ADJUDICATION", "fields": sorted(missing)})
            continue
        key = tuple(key)
        dispute = disagreements.get(key)
        cid = key[0]
        assignment = assignments.get(cid)
        r1, r2 = row["reviewer_1"].strip(), row["reviewer_2"].strip()
        if dispute is None:
            errors.append({"line": line, "code": "ADJUDICATION_WITHOUT_DISAGREEMENT", "key": key})
        elif {r1, r2} != dispute["reviewers"] or row["label_1"].strip().upper() != dispute["labels"].get(r1) or row["label_2"].strip().upper() != dispute["labels"].get(r2):
            errors.append({"line": line, "code": "ADJUDICATION_RAW_LABEL_MISMATCH", "key": key})
        if not assignment or row["adjudicator"].strip() != assignment["adjudicator"]:
            errors.append({"line": line, "code": "WRONG_ADJUDICATOR", "key": key})
        if row["final_label"].strip().upper() not in LABELS:
            errors.append({"line": line, "code": "INVALID_ADJUDICATED_LABEL", "key": key})
        if not timestamp_ok(row["adjudicated_at"]):
            errors.append({"line": line, "code": "INVALID_ADJUDICATION_TIMESTAMP", "key": key})
        if key in adjudicated:
            errors.append({"line": line, "code": "DUPLICATE_ADJUDICATION", "key": key})
        adjudicated.add(key)
        final_labels[key] = {"label": row["final_label"].strip().upper(), "reason": row["reason"].strip(), "reviewers": [r1, r2]}
        if not row["reason"].strip():
            errors.append({"line": line, "code": "ADJUDICATION_REASON_REQUIRED", "key": key})

    pending = [key for key in disagreements if key not in adjudicated]
    unreviewed_cases = sorted(case_id for case_id, case in case_map.items()
                              if case.get("label_status") not in {"HUMAN_REVIEWED", "UNCERTAIN"})
    for case_id, case in case_map.items():
        if case.get("label_status") not in {"HUMAN_REVIEWED", "UNCERTAIN"}:
            continue
        declared = case.get("expected_relationships", [])
        mapping = {row["candidate_id"]: row.get("label") for row in declared}
        if len(mapping) != len(declared) or set(mapping) != set(case.get("candidate_ids", [])):
            errors.append({"code": "FINAL_RELATIONSHIPS_INCOMPLETE", "case_id": case_id})
        for candidate_id, label in mapping.items():
            key = (report_cluster.get(case.get("query_id")), case_id, case.get("query_id"), candidate_id)
            resolved = final_labels.get(key)
            if resolved is None or resolved["label"] != label:
                errors.append({"code": "FINAL_LABEL_MISMATCH", "case_id": case_id, "candidate_id": candidate_id})
    readiness = "READY_FOR_EVALUATION"
    if (errors or not cluster_ids or not case_map or unassigned_pilot_clusters or not raw_by_pair
        or incomplete_pairs or pending or unreviewed_cases):
        readiness = "PENDING"
    return {
        "status": "VALID" if not errors else "INVALID",
        "readiness": readiness,
        "assignment_count": len(assignments), "pilot_cluster_count": len(cluster_ids),
        "raw_label_count": raw_count, "expected_pair_count": len(expected_pairs),
        "resolved_pairs": [dict(cluster_id=k[0], case_id=k[1], query_id=k[2], candidate_id=k[3], **value) for k, value in sorted(final_labels.items())], "raw_label_distribution": dict(label_counts),
        "unassigned_pilot_clusters": unassigned_pilot_clusters,
        "unreviewed_or_unresolved_cases": unreviewed_cases,
        "incomplete_independent_pairs": incomplete_pairs,
        "unadjudicated_disagreements": [list(key) for key in pending],
        "adjudicated_disagreement_count": len(adjudicated),
        "errors": errors,
        "note": "UNCERTAIN is preserved as a distinct label and is never converted to NOT_DUPLICATE.",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pilot", type=Path, default=Path(__file__).parent / "dataset" / "pilot.json")
    parser.add_argument("--assignments", type=Path, default=Path(__file__).parent / "labels-raw" / "assignments.csv")
    parser.add_argument("--labels-dir", type=Path, default=Path(__file__).parent / "labels-raw")
    parser.add_argument("--adjudications", type=Path, default=Path(__file__).parent / "adjudication" / "adjudication-template.csv")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    assignments = read_csv(args.assignments)
    pilot = json.loads(args.pilot.read_text(encoding="utf-8"))
    raw_files = [(p, read_csv(p)) for p in sorted(args.labels_dir.glob("*.csv")) if p.name != "assignments.csv" and "template" not in p.name]
    adjudications = read_csv(args.adjudications)
    result = validate_workflow(assignments, pilot, raw_files, adjudications)
    encoded = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.write_text(encoded, encoding="utf-8")
    print(encoded, end="")
    if result["status"] != "VALID":
        raise SystemExit(2)


if __name__ == "__main__":
    main()
