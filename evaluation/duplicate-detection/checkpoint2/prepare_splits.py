"""Tạo manifest chia theo cụm; chỉ xuất ID, không đưa nhãn vào request mô hình."""

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
CP1 = HERE.parent
DEFAULT_DATA = CP1 / "dataset.ai-reviewed.json"
DEFAULT_OUTPUT = HERE / "splits" / "cp1-fixture-manifest.json"
SEED = "vastfix-cp2-cluster-split-v1"


def bucket(cluster_id, seed=SEED):
    value = int.from_bytes(hashlib.sha256((seed + cluster_id).encode("utf-8")).digest()[:4], "big") % 100
    if value < 60:
        return "train"
    if value < 80:
        return "tuning"
    return "evaluation"


def prepare(data, seed=SEED):
    report_by_id = {row["report_id"]: row for row in data["reports"]}
    clusters = sorted({row["incident_key"] for row in data["reports"]})
    cluster_split = {cluster: bucket(cluster, seed) for cluster in clusters}
    cases = []
    excluded_candidates = Counter()
    cases_by_split = Counter()
    cases_with_candidates = Counter()
    for case in data["cases"]:
        query = report_by_id[case["query_id"]]
        split = cluster_split[query["incident_key"]]
        keep = [cid for cid in case["candidate_ids"]
                if cluster_split[report_by_id[cid]["incident_key"]] == split]
        excluded_candidates[split] += len(case["candidate_ids"]) - len(keep)
        cases_by_split[split] += 1
        cases_with_candidates[split] += bool(keep)
        cases.append({
            "case_id": case["case_id"], "split": split,
            "query_id": case["query_id"], "candidate_ids": keep,
            "candidate_count": len(keep),
            "excluded_cross_split_candidate_count": len(case["candidate_ids"]) - len(keep),
        })
    assignments = {split: [cluster for cluster, assigned in cluster_split.items() if assigned == split]
                   for split in ("train", "tuning", "evaluation")}
    assert len(set().union(*(set(v) for v in assignments.values()))) == len(clusters)
    assert sum(len(v) for v in assignments.values()) == len(clusters)
    for entry in cases:
        q_cluster = report_by_id[entry["query_id"]]["incident_key"]
        assert cluster_split[q_cluster] == entry["split"]
        assert all(cluster_split[report_by_id[cid]["incident_key"]] == entry["split"]
                   for cid in entry["candidate_ids"])
    return {
        "schema_version": 1, "seed": seed,
        "algorithm": "sha256(seed + cluster_id), first 32 bits modulo 100; 0-59 train, 60-79 tuning, 80-99 evaluation",
        "source_notice": "CP1 fixture is synthetic and labels are AI-reviewed, not human-reviewed; this manifest is a split smoke test, not a pilot result.",
        "cluster_assignments": assignments,
        "cluster_counts": {key: len(value) for key, value in assignments.items()},
        "case_counts": dict(cases_by_split),
        "cases_with_candidates": dict(cases_with_candidates),
        "excluded_cross_split_candidate_counts": dict(excluded_candidates),
        "cases": cases,
        "model_input_fields": ["query description/category/location/time", "eligible candidate IDs/descriptions/category/location/time"],
        "forbidden_model_fields": ["incident_key", "cluster_id", "labels", "reviewer", "adjudication", "source provenance"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--seed", default=SEED)
    args = parser.parse_args()
    data = json.loads(args.data.read_text(encoding="utf-8"))
    result = prepare(data, args.seed)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: result[key] for key in (
        "cluster_counts", "case_counts", "cases_with_candidates", "excluded_cross_split_candidate_counts")},
        ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
