"""Calculate nominal Cohen's kappa only for adequate independent raw labels."""

import argparse
import csv
import json
from collections import Counter
from datetime import datetime
from pathlib import Path

LABELS = {"DUPLICATE", "NOT_DUPLICATE", "UNCERTAIN"}
KEYS = ("cluster_id", "case_id", "query_id", "candidate_id")
MIN_PAIRS = 20
MIN_PER_OBSERVED_CLASS = 2


def timestamp_ok(value):
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except (AttributeError, ValueError):
        return False
    return parsed.tzinfo is not None


def read_labels(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        required = set(KEYS) | {"label", "reviewer", "reviewed_at"}
        missing = required - set(reader.fieldnames or [])
        if missing:
            raise ValueError(f"{path}: missing columns {sorted(missing)}")
        rows = list(reader)
    output, reviewers = {}, set()
    for line, row in enumerate(rows, 2):
        key = tuple((row[name] or "").strip() for name in KEYS)
        label = (row["label"] or "").strip().upper()
        reviewer = (row["reviewer"] or "").strip()
        if not all(key) or not reviewer:
            raise ValueError(f"{path}:{line}: missing pair key or reviewer")
        if label not in LABELS:
            raise ValueError(f"{path}:{line}: invalid label {label!r}")
        if not timestamp_ok(row["reviewed_at"]):
            raise ValueError(f"{path}:{line}: reviewed_at must be ISO-8601 with timezone")
        if key in output:
            raise ValueError(f"{path}:{line}: duplicate pair {key}")
        output[key] = label
        reviewers.add(reviewer)
    if len(reviewers) != 1:
        raise ValueError(f"{path}: raw file must identify exactly one reviewer")
    return output, next(iter(reviewers))


def calculate(left, right, left_reviewer, right_reviewer):
    if not left_reviewer.strip() or not right_reviewer.strip() or left_reviewer.casefold() == right_reviewer.casefold():
        raise ValueError("Two different named reviewers are required.")
    if set(left) != set(right):
        raise ValueError("Reviewer files must contain exactly the same pair keys.")
    if not set(left.values()) <= LABELS or not set(right.values()) <= LABELS:
        raise ValueError("Unsupported label.")
    n = len(left)
    counts_left, counts_right = Counter(left.values()), Counter(right.values())
    observed = sum(left[key] == right[key] for key in left) / n if n else None
    expected = sum(counts_left[label] * counts_right[label] for label in LABELS) / (n * n) if n else None
    kappa = (observed - expected) / (1 - expected) if n and expected != 1 else None
    pooled_counts = counts_left + counts_right
    enough = (n >= MIN_PAIRS and len(counts_left) >= 2 and len(counts_right) >= 2
              and all(count >= MIN_PER_OBSERVED_CLASS for count in pooled_counts.values()))
    status = "CALCULATED" if enough and kappa is not None else "NOT_CALCULATED"
    return {
        "status": status, "metric": "Cohen's kappa (nominal; UNCERTAIN is a separate class)",
        "reviewer_1": left_reviewer, "reviewer_2": right_reviewer,
        "paired_items": n, "minimum_pairs": MIN_PAIRS,
        "labels_reviewer_1": dict(counts_left), "labels_reviewer_2": dict(counts_right),
        "observed_agreement": round(observed, 4) if observed is not None else None,
        "expected_agreement": round(expected, 4) if expected is not None else None,
        "cohens_kappa": round(kappa, 4) if status == "CALCULATED" else None,
        "reason": None if status == "CALCULATED" else
            "Insufficient sample size or label variation; do not interpret kappa as reliable.",
        "adjudication": "NOT_APPLIED; calculate agreement before adjudication",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--left", required=True, type=Path)
    parser.add_argument("--right", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    left, reviewer_left = read_labels(args.left)
    right, reviewer_right = read_labels(args.right)
    result = calculate(left, right, reviewer_left, reviewer_right)
    encoded = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.write_text(encoded, encoding="utf-8")
    print(encoded, end="")


if __name__ == "__main__":
    main()
