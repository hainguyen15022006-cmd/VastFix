"""Check returned human exercise files without reading the AI answer key."""
import argparse
from collections import defaultdict
import csv
from datetime import datetime
import hashlib
import json
from pathlib import Path

from build_synthetic_pack import ROOT, FIELDS, build, write_json

LABELS = {"DUPLICATE", "NOT_DUPLICATE", "UNCERTAIN"}


def check(expected_rows, plan, files):
    expected = {r["pair_id"]: r for r in expected_rows}
    assignments = {r["case_id"]: r for r in plan}
    labels, errors = defaultdict(dict), []
    for filename, rows in files:
        reviewers = {(r.get("reviewer") or "").strip() for r in rows}
        if len(reviewers) > 1:
            errors.append({"file": str(filename), "error": "Keep each reviewer's original file separate."})
        for number, row in enumerate(rows, 2):
            pid, reviewer = (row.get("pair_id") or "").strip(), (row.get("reviewer") or "").strip()
            label = (row.get("label") or "").strip().upper()
            if not label:  # Planned/blank rows are never completed reviews.
                continue
            if (row.get("label_origin") or "").upper().startswith("AI_") or row.get("human_review_status") == "NOT_REVIEWED":
                errors.append({"file": str(filename), "line": number, "error": "AI-proposed draft is not an independent human reading."}); continue
            original = expected.get(pid)
            if original is None or any(row.get(k) != original[k] for k in FIELDS if k not in {"reviewer", "label", "reason", "needed_information", "reviewed_at"}):
                errors.append({"file": str(filename), "line": number, "error": "Unknown pair or changed source text/IDs."}); continue
            assignment = assignments[original["case_id"]]
            valid_time = False
            try:
                valid_time = datetime.fromisoformat((row.get("reviewed_at") or "").replace("Z", "+00:00")).tzinfo is not None
            except ValueError:
                pass
            if reviewer not in {assignment["reviewer_1"], assignment["reviewer_2"]} or label not in LABELS or not (row.get("reason") or "").strip() or not valid_time:
                errors.append({"file": str(filename), "line": number, "error": "Wrong reviewer/label or missing reason/timezone timestamp."}); continue
            if reviewer in labels[pid]:
                errors.append({"file": str(filename), "line": number, "error": "Same reviewer submitted a pair twice."}); continue
            labels[pid][reviewer] = {"label": label, "reason": row["reason"], "reviewed_at": row["reviewed_at"]}
    missing, disagreements = [], []
    for pid, row in expected.items():
        assignment = assignments[row["case_id"]]
        needed = {assignment["reviewer_1"], assignment["reviewer_2"]}
        received = set(labels[pid])
        if received != needed:
            missing.append({"pair_id": pid, "missing_reviewers": sorted(needed - received)})
        elif len({r["label"] for r in labels[pid].values()}) > 1:
            disagreements.append({"pair_id": pid, "raw_labels": labels[pid], "planned_adjudicator": assignment["adjudicator_if_needed"]})
    return {"status": "INVALID" if errors else "PENDING_REVIEWERS" if missing or not expected else "PENDING_ADJUDICATION" if disagreements else "COMPLETE_WITH_AGREEMENT",
            "origin": "SYNTHETIC_EXERCISE", "observed_records": 0, "expected_pairs": len(expected),
            "expected_individual_readings": 2 * len(expected), "received_valid_individual_readings": sum(len(r) for r in labels.values()),
            "missing_count": len(missing), "missing": missing, "disagreements": disagreements, "errors": errors,
            "notice": "Reviewer identities/times are supplied by the participants, not authenticated by this checker. No AI answer key was used. Do not overwrite raw files or call this observed campus data."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reviews-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--plan", type=Path, required=True)
    args = parser.parse_args()
    if not args.reviews_dir.is_dir():
        parser.error("Create a folder containing only the returned individual CSV files.")
    spec = json.loads((ROOT / "scenarios.json").read_text(encoding="utf-8"))
    _, _, _, rows = build(spec)
    with args.plan.open(encoding="utf-8-sig", newline="") as stream:
        plan = list(csv.DictReader(stream))
    files = []
    for path in sorted(args.reviews_dir.glob("*.csv")):
        if path.name == "index.csv":
            continue
        with path.open(encoding="utf-8-sig", newline="") as stream:
            files.append((path.name, list(csv.DictReader(stream))))
    result = check(rows, plan, files)
    result["input_sha256"] = {name: hashlib.sha256((args.reviews_dir / name).read_bytes()).hexdigest() for name, _ in files}
    write_json(args.output, result)
    print(json.dumps({k: result[k] for k in ["status", "expected_pairs", "received_valid_individual_readings", "missing_count"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
