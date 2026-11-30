"""In-memory synthetic fixtures only: these are never human pilot records."""
from pathlib import Path

import pytest

from evaluate_pilot import evaluate, payload
from pilot_workflow import finalize, prepare
from prepare_pilot import materialize, validate_rows
from test_data_workflow import contribution_rows
from validate_labels import validate_workflow


def round_fixture():
    data = materialize(validate_rows(contribution_rows()), "unit-synthetic")
    roster = [{"cluster_author": f"person-{i}", "cluster_id": "draft", "reviewer_1": "Reader A",
               "reviewer_2": "Reader B", "adjudicator": "Resolver", "assignment_status": "DRAFT_ONLY"} for i in range(10)]
    cases, assignments, packets = prepare(data, roster)
    by_id = {r["report_id"]: r for r in cases["reports"]}
    rows = []
    for case in cases["cases"]:
        cid = by_id[case["query_id"]]["cluster_id"]
        for candidate in case["candidate_ids"]:
            rows.append({"cluster_id": cid, "case_id": case["case_id"], "query_id": case["query_id"], "candidate_id": candidate,
                         "label": "DUPLICATE" if cid == by_id[candidate]["cluster_id"] else "NOT_DUPLICATE",
                         "reason": "Synthetic unit fixture", "needed_information": "", "reviewed_at": "2026-11-23T12:00:00+07:00"})
    raw = [(Path("a.csv"), [dict(r, reviewer="Reader A") for r in rows]),
           (Path("b.csv"), [dict(r, reviewer="Reader B") for r in rows])]
    return cases, assignments, packets, raw


def test_packets_do_not_include_labels_or_candidate_cluster_metadata():
    cases, assignments, packets, _ = round_fixture()
    assert len(cases["cases"]) == 20
    assert len(assignments) == 10
    assert {p["query"]["language"] for p in packets["Reader A"]} == {"vi", "en"}
    for case in packets["Reader A"]:
        assert not {"cluster_id", "author", "expected_relationships", "label_status"} & set(case)
        assert all("cluster_id" not in r and "author" not in r for r in case["candidates"])


def test_raw_labels_can_be_finalized_and_evaluated_without_overwriting_source():
    cases, assignments, _, raw = round_fixture()
    checked = validate_workflow(assignments, cases, raw)
    resolved = finalize(cases, checked)
    assert all(c["label_status"] == "PENDING" for c in cases["cases"])
    confirmed = validate_workflow(assignments, resolved, raw)
    assert confirmed["readiness"] == "READY_FOR_EVALUATION"
    result = evaluate(resolved, confirmed)
    assert result["status"] == "COMPLETED"
    assert result["quality_acceptance"] == "INSUFFICIENT_SAMPLE"
    assert result["metrics"]["baseline-v1"]["positive_queries"] > 0
    req = payload(resolved, resolved["cases"][0], "2026-11-23T12:00:00+07:00")
    wire = req.model_dump_json()
    assert all(key not in wire for key in ["cluster_id", "reviewer", "expected_relationships", "label_status"])


def test_finalize_refuses_missing_labels_and_empty_pilot_stays_pending():
    cases, assignments, _, raw = round_fixture()
    raw[1][1].pop()
    checked = validate_workflow(assignments, cases, raw)
    with pytest.raises(ValueError, match="Missing/invalid"):
        finalize(cases, checked)
    empty = {"clusters": [], "reports": [], "cases": []}
    checked = validate_workflow([], empty)
    result = evaluate(empty, checked)
    assert result["status"] == "NOT_RUN" and result["metrics"] is None
    with pytest.raises(ValueError, match="No verified"):
        prepare(empty, [])
