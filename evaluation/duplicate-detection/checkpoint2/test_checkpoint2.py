import json
from pathlib import Path

import pytest

from agreement import calculate
from build_examples import CASE_IDS, build
from compare_methods import run, tfidf_scores
from prepare_splits import DEFAULT_DATA, SEED, prepare
from reference_fixture import load_fixture


@pytest.fixture
def cp1_data():
    return load_fixture(DEFAULT_DATA)


def test_cluster_split_is_deterministic_and_leak_free(cp1_data):
    first = prepare(cp1_data, SEED)
    second = prepare(cp1_data, SEED)
    assert first == second
    split_of_cluster = {cluster: split for split, clusters in first["cluster_assignments"].items() for cluster in clusters}
    report_by_id = {row["report_id"]: row for row in cp1_data["reports"]}
    for case in first["cases"]:
        assert split_of_cluster[report_by_id[case["query_id"]]["incident_key"]] == case["split"]
        assert all(split_of_cluster[report_by_id[cid]["incident_key"]] == case["split"]
                   for cid in case["candidate_ids"])
        assert "incident_key" not in case and "labels" not in case


def test_split_keeps_clusters_disjoint(cp1_data):
    result = prepare(cp1_data)
    groups = [set(values) for values in result["cluster_assignments"].values()]
    assert all(not (groups[i] & groups[j]) for i in range(len(groups)) for j in range(i + 1, len(groups)))
    assert sum(len(group) for group in groups) == len({row["incident_key"] for row in cp1_data["reports"]})


def test_split_reports_eligibility_exclusions_and_insufficient_evaluation(cp1_data):
    result = prepare(cp1_data)
    summary = result["split_summary"]["evaluation"]
    assert summary["cases"] == 2
    assert summary["positive_queries_with_candidates"] == 1
    assert summary["human_reviewed_eligible_queries"] == 0
    assert result["evaluation_sufficient"] is False
    assert result["warnings"]
    reasons = result["excluded_case_counts_by_reason"]["evaluation"]
    assert sum(reasons.values()) >= 1


def test_split_accepts_pilot_cluster_ids_and_keeps_uncertain_out_of_positive_counts():
    pilot = {
        "reports": [
            {"report_id": "q", "cluster_id": "c1"},
            {"report_id": "p", "cluster_id": "c1"},
        ],
        "cases": [{"case_id": "case-u", "query_id": "q", "candidate_ids": ["p"],
                   "label_status": "UNCERTAIN",
                   "expected_relationships": [{"candidate_id": "p", "label": "DUPLICATE", "reason": "synthetic unit fixture"}]}],
    }
    result = prepare(pilot)
    split = result["cases"][0]["split"]
    assert result["cluster_grouping_field"] == "cluster_id"
    assert result["split_summary"][split]["positive_queries_with_candidates"] == 0
    assert result["cases"][0]["exclusion_reason"] == "UNCERTAIN_EXCLUDED"


def test_agreement_not_claimed_for_small_or_constant_sample():
    left = {("c1", "q", "a"): "DUPLICATE", ("c2", "q", "b"): "DUPLICATE"}
    right = dict(left)
    result = calculate(left, right, "reviewer A", "reviewer B")
    assert result["status"] == "NOT_CALCULATED"
    assert result["cohens_kappa"] is None


def test_agreement_rejects_same_reviewer():
    with pytest.raises(ValueError):
        calculate({}, {}, "reviewer A", "Reviewer A")


def test_tfidf_is_deterministic_and_rewards_shared_terms():
    scores = tfidf_scores("light H2-03 is out", ["H2-03 light is out", "tap leaks in restroom"])
    assert scores == tfidf_scores("light H2-03 is out", ["H2-03 light is out", "tap leaks in restroom"])
    assert scores[0] > scores[1]


def test_example_packets_hide_labels_and_cluster_keys(cp1_data):
    result = build(cp1_data)
    assert {row["case_id"] for row in result["examples"]} == set(CASE_IDS)
    def keys(value):
        if isinstance(value, dict):
            return set(value) | set().union(*(keys(item) for item in value.values()))
        if isinstance(value, list):
            return set().union(*(keys(item) for item in value)) if value else set()
        return set()
    assert "incident_key" not in keys(result)
    assert "expected_relevant_ids" not in keys(result)


def test_methods_share_same_cp1_candidate_cases(cp1_data):
    raw = json.dumps(cp1_data, ensure_ascii=False).encode("utf-8")
    result = run(cp1_data, raw, run_api=False)
    assert result["positive_queries"] == 9
    assert result["ranking"]["tfidf"]["queries"] == 9
    assert result["ranking"]["baseline-v1"]["queries"] == 9
    assert result["precision_at_threshold"]["status"] == "NOT_REPORTED"
    assert result["e5_runtime"]["status"] == "NOT_RUN"
