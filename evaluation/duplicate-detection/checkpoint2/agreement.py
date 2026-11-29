"""Tính Cohen's kappa từ hai file nhãn độc lập, nếu cỡ mẫu đủ."""

import argparse
import csv
import json
from collections import Counter
from pathlib import Path

LABELS = {"DUPLICATE", "NOT_DUPLICATE", "UNCERTAIN"}
KEYS = ("case_id", "query_id", "candidate_id")
MIN_PAIRS = 20
MIN_PER_OBSERVED_CLASS = 2


def read_labels(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    output = {}
    reviewers = set()
    for row in rows:
        key = tuple(row[name].strip() for name in KEYS)
        label = row["label"].strip().upper()
        assert all(key), f"Missing pair key in {path}"
        assert label in LABELS, f"Invalid label {label!r} in {path}"
        assert key not in output, f"Duplicate pair {key} in {path}"
        output[key] = label
        if row.get("reviewer", "").strip():
            reviewers.add(row["reviewer"].strip())
    assert len(reviewers) <= 1, f"One raw file must contain one reviewer: {path}"
    return output, next(iter(reviewers), "UNSPECIFIED")


def calculate(left, right, left_reviewer="REVIEWER_A", right_reviewer="REVIEWER_B"):
    assert left_reviewer.casefold() != right_reviewer.casefold(), "Reviewers must be independent people"
    assert set(left) == set(right), "Reviewer files must contain the same pair keys"
    n = len(left)
    counts_left, counts_right = Counter(left.values()), Counter(right.values())
    observed = sum(left[key] == right[key] for key in left) / n if n else None
    labels = sorted(LABELS)
    expected = sum(counts_left[label] * counts_right[label] for label in labels) / (n * n) if n else None
    kappa = (observed - expected) / (1 - expected) if n and expected != 1 else None
    class_counts = Counter(left.values()) + Counter(right.values())
    enough = (n >= MIN_PAIRS and len(counts_left) >= 2 and len(counts_right) >= 2
              and all(class_counts[label] >= MIN_PER_OBSERVED_CLASS for label in class_counts))
    status = "CALCULATED" if enough and kappa is not None else "NOT_CALCULATED"
    return {
        "status": status, "metric": "Cohen's kappa (nominal; includes UNCERTAIN as a separate category)",
        "reviewer_1": left_reviewer, "reviewer_2": right_reviewer,
        "paired_items": n, "minimum_pairs": MIN_PAIRS,
        "labels_reviewer_1": dict(counts_left), "labels_reviewer_2": dict(counts_right),
        "observed_agreement": round(observed, 4) if observed is not None else None,
        "expected_agreement": round(expected, 4) if expected is not None else None,
        "cohens_kappa": round(kappa, 4) if status == "CALCULATED" else None,
        "reason": None if status == "CALCULATED" else "Cỡ mẫu nhỏ, phân bố một lớp, hoặc không đủ biến thiên; không báo kappa như một ước lượng đáng tin.",
        "adjudication": "NOT_APPLIED; agreement must be computed before adjudication",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--left", required=True, type=Path)
    parser.add_argument("--right", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    left, name_left = read_labels(args.left)
    right, name_right = read_labels(args.right)
    result = calculate(left, right, name_left, name_right)
    encoded = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.write_text(encoded, encoding="utf-8")
    print(encoded, end="")


if __name__ == "__main__":
    main()
