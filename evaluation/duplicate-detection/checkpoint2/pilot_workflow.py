"""Pilot intake -> blind packets -> independently resolved labels -> evaluation.

No command invents observations, reviewers, timestamps or human labels.
"""
import argparse
import csv
from copy import deepcopy
import hashlib
import json
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from validate_labels import RAW_FIELDS, read_csv, validate_workflow

HERE = Path(__file__).resolve().parent


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def workflow(data, assignments, labels_dir, adjudications):
    files = [(p, read_csv(p)) for p in sorted(labels_dir.glob("*.csv"))
             if p.name != "assignments.csv" and "template" not in p.name]
    return validate_workflow(read_csv(assignments), data, files,
                             read_csv(adjudications) if adjudications.exists() else [])


def prepare(data, roster, queries_per_cluster=2):
    result = deepcopy(data)
    if not result["reports"]:
        raise ValueError("No verified pilot contributions. Import contributions first.")
    if result.get("cases"):
        raise ValueError("Input already has cases; never overwrite a labeling round.")
    if not 1 <= queries_per_cluster <= 5:
        raise ValueError("queries_per_cluster must be 1..5")
    assignments, packets = [], {}
    report_by_id = {r["report_id"]: r for r in result["reports"]}
    if len(report_by_id) != len(result["reports"]):
        raise ValueError("Duplicate report IDs")
    for cluster in result["clusters"]:
        if cluster.get("verification_status") != "VERIFIED" or cluster.get("data_origin") not in {"observed", "scenario"}:
            raise ValueError("Only verified observed/scenario contributions enter pilot packets")
        roles = next((r for r in roster if r["cluster_author"] == cluster["author"]), None)
        if not roles:
            raise ValueError(f"Assign independent reviewers for author {cluster['author']!r} first")
        roles = dict(roles, cluster_id=cluster["cluster_id"], assignment_status="ASSIGNED")
        assignments.append(roles)
        members = sorted((r for r in result["reports"] if r["cluster_id"] == cluster["cluster_id"]),
                         key=lambda r: (r["language"], r["report_id"]))
        # Prefer one query per language; remaining queries are deterministic.
        selected = []
        for language in ("vi", "en"):
            match = next((r for r in members if r["language"] == language), None)
            if match and len(selected) < queries_per_cluster:
                selected.append(match)
        selected += [r for r in members if r not in selected][:queries_per_cluster - len(selected)]
        for query in selected:
            candidates = sorted(set(report_by_id) - {query["report_id"]})
            case_id = str(uuid5(NAMESPACE_URL, "vastfix/pilot-case/" + query["report_id"]))
            result["cases"].append({"case_id": case_id, "query_id": query["report_id"],
                                    "candidate_ids": candidates, "label_status": "PENDING"})
            def packet_report(report):
                location = next(c["location"] for c in result["clusters"] if c["cluster_id"] == report["cluster_id"])
                return {k: report[k] for k in ("report_id", "description", "language", "category_code", "created_at")} | {"location": location}
            packet = {"case_id": case_id, "query": packet_report(query),
                      "candidates": [packet_report(report_by_id[c]) for c in candidates]}
            for reviewer in (roles["reviewer_1"], roles["reviewer_2"]):
                packets.setdefault(reviewer, []).append(packet)
    # Reviewer/author role checks run before writing any packets.
    checked = validate_workflow(assignments, result)
    if checked["errors"]:
        raise ValueError(json.dumps(checked["errors"], ensure_ascii=False))
    return result, assignments, packets


def finalize(data, checked):
    if checked["errors"] or checked["incomplete_independent_pairs"] or checked["unadjudicated_disagreements"] or not checked["resolved_pairs"] or checked["unassigned_pilot_clusters"]:
        raise ValueError("Missing/invalid independent labels or adjudications. See validate_labels output.")
    resolved = {(r["case_id"], r["candidate_id"]): r for r in checked["resolved_pairs"]}
    result = deepcopy(data)
    for case in result["cases"]:
        labels = [resolved[(case["case_id"], cid)] for cid in case["candidate_ids"]]
        case["expected_relationships"] = [{"candidate_id": r["candidate_id"], "label": r["label"], "reason": r["reason"]} for r in labels]
        case["label_status"] = "UNCERTAIN" if all(r["label"] == "UNCERTAIN" for r in labels) else "HUMAN_REVIEWED"
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["packets", "finalize"])
    parser.add_argument("--data", type=Path, default=HERE / "dataset/pilot.json")
    parser.add_argument("--assignments", type=Path, default=HERE / "labels-raw/assignments.csv")
    parser.add_argument("--labels-dir", type=Path, default=HERE / "labels-raw")
    parser.add_argument("--adjudications", type=Path, default=HERE / "adjudication/adjudication-template.csv")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--queries-per-cluster", type=int, default=2)
    args = parser.parse_args()
    data = json.loads(args.data.read_text(encoding="utf-8"))
    if args.output.exists():
        parser.error("Output exists; choose a new version instead of overwriting a labeling round.")
    try:
        if args.command == "packets":
            result, assignments, packets = prepare(data, read_csv(args.assignments), args.queries_per_cluster)
            dump(args.output / "pilot-cases.json", result)
            (args.output / "raw").mkdir()
            (args.output / "adjudication.csv").write_text((HERE / "adjudication/adjudication-template.csv").read_text(encoding="utf-8-sig"), encoding="utf-8")
            with (args.output / "assignments.csv").open("w", encoding="utf-8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=list(assignments[0]), lineterminator="\n"); writer.writeheader(); writer.writerows(assignments)
            for reviewer, cases in packets.items():
                slug = hashlib.sha256(reviewer.encode()).hexdigest()[:12]
                dump(args.output / "packets" / (slug + ".json"), {"reviewer": reviewer, "cases": cases,
                     "notice": "No labels or candidate cluster IDs. Use opaque report UUIDs in contributions."})
                folder = args.output / "raw-templates"; folder.mkdir(exist_ok=True)
                reports = {r["report_id"]: r for r in result["reports"]}
                with (folder / (slug + ".csv")).open("w", encoding="utf-8-sig", newline="") as stream:
                    writer = csv.DictWriter(stream, fieldnames=sorted(RAW_FIELDS), lineterminator="\n"); writer.writeheader()
                    for case in cases:
                        for candidate in case["candidates"]:
                            writer.writerow({"cluster_id": reports[case["query"]["report_id"]]["cluster_id"],
                                "case_id": case["case_id"], "query_id": case["query"]["report_id"], "candidate_id": candidate["report_id"],
                                "reviewer": reviewer, "label": "", "reason": "", "needed_information": "", "reviewed_at": ""})
            dump(args.output / "reviewer-index.json", {r: hashlib.sha256(r.encode()).hexdigest()[:12] + ".json" for r in packets})
            # Empty raw template: real reviewers must fill labels/reasons/timestamps themselves.
            with (args.output / "reviewer-template.csv").open("w", encoding="utf-8", newline="") as stream:
                csv.DictWriter(stream, fieldnames=sorted(RAW_FIELDS), lineterminator="\n").writeheader()
        else:
            checked = workflow(data, args.assignments, args.labels_dir, args.adjudications)
            result = finalize(data, checked)
            confirmed = workflow(result, args.assignments, args.labels_dir, args.adjudications)
            if confirmed["readiness"] != "READY_FOR_EVALUATION":
                raise ValueError("Resolved pilot failed independent label validation")
            dump(args.output, result)
        print("Written", args.output)
    except ValueError as error:
        parser.exit(2, str(error) + "\n")


if __name__ == "__main__":
    main()
