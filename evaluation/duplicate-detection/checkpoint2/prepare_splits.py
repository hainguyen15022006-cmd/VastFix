"""Tạo split ổn định theo cluster, báo rõ query/candidate bị loại và mức đủ dữ liệu."""

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from reference_fixture import load_fixture

HERE = Path(__file__).resolve().parent
CP1 = HERE.parent
DEFAULT_DATA = CP1 / "dataset.json"
DEFAULT_OUTPUT = HERE / "splits" / "cp1-fixture-manifest.json"
SEED = "vastfix-cp2-cluster-split-v1"
MIN_EVALUATION_QUERIES = 20


def bucket(cluster_id, seed=SEED):
    value = int.from_bytes(hashlib.sha256((seed + cluster_id).encode("utf-8")).digest()[:4], "big") % 100
    if value < 60:
        return "train"
    if value < 80:
        return "tuning"
    return "evaluation"


def prepare(data, seed=SEED, minimum_evaluation_queries=MIN_EVALUATION_QUERIES):
    report_by_id = {row["report_id"]: row for row in data["reports"]}
    if len(report_by_id) != len(data["reports"]):
        raise ValueError("Duplicate report_id in input.")
    cluster_key = "incident_key" if data["reports"] and "incident_key" in data["reports"][0] else "cluster_id"
    if data["reports"] and any(cluster_key not in row for row in data["reports"]):
        raise ValueError("Every report must have a cluster grouping key.")
    clusters = sorted({row[cluster_key] for row in data["reports"]})
    cluster_split = {cluster: bucket(cluster, seed) for cluster in clusters}
    assignments = {name: sorted(c for c, split in cluster_split.items() if split == name)
                   for name in ("train", "tuning", "evaluation")}
    if len(set(assignments["train"]) & set(assignments["tuning"])) or any(
        set(assignments[left]) & set(assignments[right])
        for left, right in (("train", "evaluation"), ("tuning", "evaluation"))
    ):
        raise ValueError("Cluster leakage across splits.")
    cases, totals, excluded = [], defaultdict(Counter), defaultdict(Counter)
    for case in data["cases"]:
        if case["query_id"] not in report_by_id:
            raise ValueError(f"Unknown query_id in {case.get('case_id')}.")
        unknown = set(case.get("candidate_ids", [])) - set(report_by_id)
        if unknown:
            raise ValueError(f"Unknown candidate IDs in {case.get('case_id')}: {sorted(unknown)}")
        query = report_by_id[case["query_id"]]
        split = cluster_split[query[cluster_key]]
        original = list(dict.fromkeys(case.get("candidate_ids", [])))
        kept = [cid for cid in original if cluster_split[report_by_id[cid][cluster_key]] == split]
        removed = [cid for cid in original if cid not in set(kept)]
        if "expected_relevant_ids" in case:
            relevant = set(case.get("expected_relevant_ids", []))
        else:
            relevant = {item["candidate_id"] for item in case.get("expected_relationships", [])
                        if item.get("label") == "DUPLICATE"}
        status = case.get("review_status", case.get("label_status", "UNREVIEWED"))
        scorable_relevant = set() if status == "UNCERTAIN" else relevant
        kept_relevant = scorable_relevant & set(kept)
        removed_relevant = scorable_relevant & set(removed)
        if status == "UNCERTAIN":
            reason = "UNCERTAIN_EXCLUDED"
        elif relevant and not kept_relevant and removed_relevant:
            reason = "ALL_RELEVANT_CANDIDATES_CROSS_SPLIT"
        elif relevant and not kept_relevant:
            reason = "NO_RELEVANT_CANDIDATE_IN_CASE"
        elif not kept:
            reason = "NO_CANDIDATES_AFTER_SPLIT"
        elif not relevant:
            reason = "NEGATIVE_ONLY_NO_POSITIVE_RANKING_METRIC"
        else:
            reason = None

        totals[split]["cases"] += 1
        totals[split]["candidate_count_after_split"] += len(kept)
        totals[split]["candidate_count_before_split"] += len(original)
        totals[split]["cross_split_candidate_count"] += len(removed)
        totals[split]["positive_queries_with_candidates"] += bool(kept_relevant)
        totals[split]["positive_candidate_count"] += len(kept_relevant)
        totals[split][f"label_status_{status}"] += 1
        totals[split]["human_reviewed_eligible_queries"] += 0
        totals[split]["human_reviewed_eligible_candidates"] += 0
        if status == "HUMAN_REVIEWED" and kept_relevant:
            totals[split]["human_reviewed_eligible_queries"] += 1
            totals[split]["human_reviewed_eligible_candidates"] += len(kept)
        if reason:
            excluded[split][reason] += 1

        cases.append({
            "case_id": case["case_id"], "split": split, "query_id": case["query_id"],
            "candidate_ids": kept, "candidate_count": len(kept),
            "excluded_candidate_ids": removed, "exclusion_reason": reason,
            "label_status": status, "eligible_positive_query": bool(kept_relevant),
        })

    eval_count = totals["evaluation"]["human_reviewed_eligible_queries"]
    warnings = []
    if eval_count < minimum_evaluation_queries:
        warnings.append(
            f"Insufficient human-labeled evaluation queries: {eval_count} < {minimum_evaluation_queries}."
        )
    if totals["evaluation"]["cases"] and totals["evaluation"]["candidate_count_after_split"] == 0:
        warnings.append("Evaluation split contains cases but no candidates after cluster filtering.")
    return {
        "schema_version": 2, "seed": seed,
        "algorithm": "sha256(seed + cluster_id), first 32 bits modulo 100; 0-59 train, 60-79 tuning, 80-99 evaluation",
        "minimum_evaluation_human_queries": minimum_evaluation_queries,
        "source_notice": "Split by cluster. CP1 is synthetic reference; a pilot split is valid only with independent HUMAN_REVIEWED cases.",
        "cluster_grouping_field": cluster_key,
        "cluster_assignments": assignments,
        "cluster_counts": {split: len(values) for split, values in assignments.items()},
        "split_summary": {split: dict(totals[split]) for split in ("train", "tuning", "evaluation")},
        "excluded_case_counts_by_reason": {split: dict(excluded[split]) for split in ("train", "tuning", "evaluation")},
        "evaluation_sufficient": not warnings,
        "warnings": warnings,
        "cases": cases,
        "model_input_fields": ["query description/category/location/time", "eligible candidate IDs/descriptions/category/location/time"],
        "forbidden_model_fields": ["incident_key", "cluster_id", "labels", "reviewer", "adjudication", "source provenance"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--seed", default=SEED)
    parser.add_argument("--minimum-evaluation-queries", type=int, default=MIN_EVALUATION_QUERIES)
    args = parser.parse_args()
    data = load_fixture(args.data) if args.data == DEFAULT_DATA else json.loads(args.data.read_text(encoding="utf-8"))
    result = prepare(data, args.seed, args.minimum_evaluation_queries)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: result[key] for key in (
        "cluster_counts", "split_summary", "excluded_case_counts_by_reason",
        "evaluation_sufficient", "warnings")}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
