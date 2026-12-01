"""Checks for the generated exercise; never materializes human labels."""
from collections import Counter
import json

import pytest

from build_synthetic_pack import ROOT, build
from benchmark_synthetic import run
from pilot_workflow import prepare


def exercise():
    return build(json.loads((ROOT / "scenarios.json").read_text(encoding="utf-8")))


def test_synthetic_exercise_is_complete_and_explicitly_not_human_pilot():
    data, challenges, reference, rows = exercise()
    assert (len(data["clusters"]), len(data["reports"]), len(data["cases"]), len(challenges)) == (10, 50, 20, 3)
    assert Counter(r["language"] for r in data["reports"]) == {"vi": 40, "en": 10}
    assert len(rows) == 132
    assert all(not row["label"] and not row["reviewed_at"] and not row["reviewer"] for row in rows)
    assert all(c["data_origin"] == "synthetic" and c["verification_status"] == "NOT_VERIFIED" for c in data["clusters"])
    assert all(c["label_status"] == "PENDING" for c in data["cases"])
    assert reference["human_reviewed_cases"] == 0
    with pytest.raises(ValueError, match="Only verified"):
        prepare(dict(data, cases=[]), [])


def test_reference_preserves_recurrence_and_uncertainty():
    data, challenges, reference, _ = exercise()
    reports = {r["report_id"]: r for r in data["reports"]}
    cases = {c["case_id"]: c for c in data["cases"]}
    counts = Counter(r["label"] for c in reference["cases"] for r in c["relationships"])
    assert counts == {"DUPLICATE": 40, "NOT_DUPLICATE": 84, "UNCERTAIN": 8}
    for proposed in reference["cases"]:
        if proposed["case_id"] not in cases:
            continue
        case = cases[proposed["case_id"]]
        qcluster = reports[case["query_id"]]["cluster_id"]
        assert len(set(case["candidate_ids"])) == 6 and case["query_id"] not in case["candidate_ids"]
        for relation in proposed["relationships"]:
            ccluster = reports[relation["candidate_id"]]["cluster_id"]
            if {qcluster, ccluster} == {"S01", "S03"}:
                assert relation["label"] == "NOT_DUPLICATE"


def test_synthetic_benchmark_does_not_claim_human_accuracy():
    data, challenges, reference, _ = exercise()
    result = run(data, challenges, reference)
    assert result["human_reviewed_cases"] == 0 and result["observed_records"] == 0
    assert result["status"] == "COMPLETED_SYNTHETIC_EXERCISE"
    assert all(v["queries"] == 20 for v in result["ranking"].values())
    assert result["uncertain_challenges"] == 3


def test_checker_does_not_count_blank_planned_rows_as_readings():
    from check_synthetic_reviews import check
    _, _, _, rows = exercise()
    row = rows[0]
    plan = [{"case_id": row["case_id"], "reviewer_1": "Reader A", "reviewer_2": "Reader B", "adjudicator_if_needed": "Resolver"}]
    result = check([row], plan, [("a.csv", [dict(row, reviewer="Reader A")])])
    assert result["status"] == "PENDING_REVIEWERS"
    assert result["received_valid_individual_readings"] == 0


def test_checker_preserves_disagreement_and_rejects_missing_timestamp():
    from check_synthetic_reviews import check
    _, _, _, rows = exercise()
    row = rows[0]
    plan = [{"case_id": row["case_id"], "reviewer_1": "Reader A", "reviewer_2": "Reader B", "adjudicator_if_needed": "Resolver"}]
    left = dict(row, reviewer="Reader A", label="DUPLICATE", reason="In-memory unit fixture", reviewed_at="2026-12-01T10:00:00+07:00")
    right = dict(left, reviewer="Reader B", label="UNCERTAIN")
    result = check([row], plan, [("a.csv", [left]), ("b.csv", [right])])
    assert result["status"] == "PENDING_ADJUDICATION"
    assert result["disagreements"][0]["raw_labels"]["Reader B"]["label"] == "UNCERTAIN"
    invalid = check([row], plan, [("a.csv", [dict(left, reviewed_at="")])])
    assert invalid["status"] == "INVALID"


def test_filled_ai_drafts_cover_all_assignments_without_human_authorship(tmp_path):
    import hashlib
    from fill_synthetic_proposals import generate
    from build_synthetic_pack import PEOPLE
    from zipfile import ZipFile
    protected = list((ROOT / "generated/blind-review").glob("*")) + [ROOT.parent / "dataset/pilot.json"]
    before = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in protected}
    result = generate(ROOT / "generated", tmp_path, "2026-12-01T15:44:59Z")
    assert [p["recipient"] for p in result["people"]] == PEOPLE
    assert [len(p["rows"]) for p in result["people"]] == [36, 38, 38, 40, 40, 36, 36]
    rows = [r for p in result["people"] for r in p["rows"]]
    assert len(rows) == 264 and len({r["pair_id"] for r in rows}) == 132
    assert all(r["label"] and r["reason"] and r["reviewer"] == "AI assistant" and not r["reviewed_at"] for r in rows)
    assert all(r["human_review_status"] == "NOT_REVIEWED" for r in rows)
    assert all(r["needed_information"] for r in rows if r["label"] == "UNCERTAIN")
    assert result["manifest"]["unique_pair_label_counts"] == {"DUPLICATE": 40, "NOT_DUPLICATE": 84, "UNCERTAIN": 8}
    assert result["manifest"]["received_valid_individual_human_readings"] == 0
    assert before == {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in protected}
    with ZipFile(tmp_path / "VastFix_CP2_7_Ban_nhap_AI_da_dien.zip") as archive:
        assert archive.testzip() is None
        assert len([n for n in archive.namelist() if n.endswith("_AI_DRAFT.csv")]) == 7


def test_ai_draft_is_not_counted_even_if_reviewer_and_time_are_changed(tmp_path):
    from fill_synthetic_proposals import generate, read_csv
    from check_synthetic_reviews import check
    result = generate(ROOT / "generated", tmp_path, "2026-12-01T15:44:59Z")
    person = result["people"][0]
    forged = [dict(r, reviewer=person["recipient"], reviewed_at="2026-12-01T23:00:00+07:00") for r in person["rows"]]
    _, _, _, rows = exercise()
    plan = read_csv(ROOT / "generated/review-plan.csv")
    checked = check(rows, plan, [(person["file"], forged)])
    assert checked["status"] == "INVALID"
    assert checked["received_valid_individual_readings"] == 0
    assert len(checked["errors"]) == len(forged)
