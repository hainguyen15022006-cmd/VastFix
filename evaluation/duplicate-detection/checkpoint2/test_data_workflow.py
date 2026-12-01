"""Synthetic in-memory tests for CP2 data/label workflow; creates no pilot labels or files."""

import json
from pathlib import Path

from agreement import calculate, read_labels
from prepare_pilot import materialize, validate_rows
from validate_labels import read_csv, validate_assignments, validate_workflow

HERE = Path(__file__).resolve().parent


def contribution_rows(cluster_count=10):
    rows = []
    for c in range(cluster_count):
        for i in range(5):
            rows.append({
                "contributor": f"person-{c}", "cluster_id": f"cluster-{c}",
                "object_or_incident": f"scenario {c}", "category_code": "ELECTRICAL",
                "location_kind": "INDOOR", "building": "A1", "floor": "2",
                "area": "room", "exact_location": f"device {c}",
                "source_reference": f"in-memory scenario unit fixture {c}", "observed_at": "",
                "data_origin": "scenario", "report_id": f"report-{c}-{i}",
                "description": f"description {c}-{i}", "language": "en" if i == 0 else "vi",
                "author": f"person-{c}", "collection_status": "RECEIVED",
                "verification_status": "VERIFIED", "difficult_negative_cluster_id": f"cluster-{(c + 1) % cluster_count}",
            })
    return rows


def assignment(cid="cluster-0", author="Author"):
    return {"cluster_author": author, "cluster_id": cid, "reviewer_1": "Reviewer A",
            "reviewer_2": "Reviewer B", "adjudicator": "Adjudicator", "assignment_status": "ASSIGNED"}


def raw_row(reviewer, label):
    return {"cluster_id": "cluster-0", "case_id": "case-1", "query_id": "report-0-0",
            "candidate_id": "report-0-1", "label": label, "reason": "synthetic unit fixture",
            "needed_information": "", "reviewer": reviewer, "reviewed_at": "2026-11-28T10:00:00+07:00"}


def test_contribution_gate_enforces_count_language_and_hard_negative():
    rows = contribution_rows()
    result = validate_rows(rows)
    assert result["status"] == "VALID"
    assert (result["cluster_count"], result["report_count"]) == (10, 50)
    pilot = materialize(result, "test-fixture")
    assert len(pilot["clusters"]) == 10 and len(pilot["reports"]) == 50
    assert pilot["cases"] == []


def test_importer_output_uses_declared_schema_fields():
    schema = json.loads((HERE / "dataset" / "pilot.schema.json").read_text(encoding="utf-8"))
    pilot = materialize(validate_rows(contribution_rows()), "test-fixture")
    assert set(schema["required"]) <= set(pilot)
    for name, items in (("cluster", pilot["clusters"]), ("report", pilot["reports"])):
        allowed = set(schema["$defs"][name]["properties"])
        assert all(set(item) <= allowed for item in items)


def test_contribution_validator_reports_short_cluster_missing_english_and_bad_reference():
    rows = contribution_rows()
    rows = [row for row in rows if not (row["cluster_id"] == "cluster-0" and row["report_id"] in {"report-0-3", "report-0-4"})]
    for row in rows:
        if row["cluster_id"] == "cluster-1":
            row["language"] = "vi"
        if row["cluster_id"] == "cluster-2":
            row["difficult_negative_cluster_id"] = "missing-cluster"
        if row["cluster_id"] == "cluster-3":
            row["language"] = "en"
    result = validate_rows(rows, minimum_clusters=11)
    codes = {error["code"] for error in result["errors"]}
    assert {"INSUFFICIENT_CLUSTERS", "INSUFFICIENT_DESCRIPTIONS", "MISSING_ENGLISH_DESCRIPTION",
            "INSUFFICIENT_VIETNAMESE_DESCRIPTIONS", "INVALID_CLUSTER_REFERENCE"} <= codes


def test_synthetic_rows_cannot_enter_actual_pilot():
    rows = contribution_rows()
    rows[0]["data_origin"] = "synthetic"
    assert "SYNTHETIC_NOT_ALLOWED_IN_PILOT" in {e["code"] for e in validate_rows(rows)["errors"]}


def test_contribution_validator_reports_missing_fields_and_location():
    rows = contribution_rows()
    rows[0]["description"] = ""
    rows[0]["location_kind"] = "UNKNOWN"
    errors = validate_rows(rows)["errors"]
    assert any(e["code"] == "MISSING_FIELDS" and "description" in e["fields"] for e in errors)
    assert any(e["code"] == "INVALID_LOCATION_KIND" for e in errors)


def test_assignment_rejects_author_as_reviewer():
    row = assignment(author="Reviewer A")
    _, errors = validate_assignments([row])
    assert "AUTHOR_CANNOT_REVIEW_OR_ADJUDICATE" in {e["code"] for e in errors}


def test_team_assignment_roster_has_ten_planned_clusters_and_no_self_review():
    assignments = read_csv(HERE / "labels-raw" / "assignments.csv")
    _, errors = validate_assignments(assignments)
    assert errors == []
    planned = read_csv(HERE / "dataset" / "contribution-status.csv")
    assert sum(int(row["planned_clusters"]) for row in planned) == 10
    assert next(row for row in planned if row["contributor"] == "Công Thành")["planned_clusters"] == "4"


def test_raw_label_requires_timezone_timestamp(tmp_path):
    path = tmp_path / "raw.csv"
    path.write_text(
        "cluster_id,case_id,query_id,candidate_id,label,reason,needed_information,reviewer,reviewed_at\n"
        "cluster-0,case-1,q,c,DUPLICATE,reason,,Reviewer A,2026-11-28T10:00:00\n",
        encoding="utf-8",
    )
    try:
        read_labels(path)
    except ValueError as error:
        assert "timezone" in str(error)
    else:
        raise AssertionError("naive timestamp should be rejected")


def test_two_raw_labels_are_independent_and_uncertain_stays_distinct():
    pilot = {"clusters": [{"cluster_id": "cluster-0"}],
             "reports": [{"report_id": "report-0-0", "cluster_id": "cluster-0"},
                         {"report_id": "report-0-1", "cluster_id": "cluster-0"}],
             "cases": [{"case_id": "case-1", "query_id": "report-0-0", "candidate_ids": ["report-0-1"]}]}
    result = validate_workflow([assignment()], pilot, [
        (Path("reviewer-a.csv"), [raw_row("Reviewer A", "UNCERTAIN")]),
        (Path("reviewer-b.csv"), [raw_row("Reviewer B", "DUPLICATE")]),
    ])
    assert result["status"] == "VALID"
    assert result["unadjudicated_disagreements"]
    assert result["raw_label_distribution"] == {"UNCERTAIN": 1, "DUPLICATE": 1}


def test_adjudication_of_agreement_is_rejected():
    pilot = {"clusters": [{"cluster_id": "cluster-0"}],
             "reports": [{"report_id": "report-0-0", "cluster_id": "cluster-0"},
                         {"report_id": "report-0-1", "cluster_id": "cluster-0"}],
             "cases": [{"case_id": "case-1", "query_id": "report-0-0", "candidate_ids": ["report-0-1"]}]}
    first, second = raw_row("Reviewer A", "DUPLICATE"), raw_row("Reviewer B", "DUPLICATE")
    adjudication = {
        "cluster_id": "cluster-0", "case_id": "case-1", "query_id": "report-0-0",
        "candidate_id": "report-0-1", "reviewer_1": "Reviewer A", "label_1": "DUPLICATE",
        "reason_1": "r1", "reviewer_2": "Reviewer B", "label_2": "DUPLICATE", "reason_2": "r2",
        "adjudicator": "Adjudicator", "final_label": "DUPLICATE", "reason": "test",
        "needed_information": "", "adjudicated_at": "2026-11-29T10:00:00+07:00",
    }
    result = validate_workflow([assignment()], pilot, [
        (Path("a.csv"), [first]), (Path("b.csv"), [second]),
    ], [adjudication])
    assert "ADJUDICATION_WITHOUT_DISAGREEMENT" in {e["code"] for e in result["errors"]}


def test_agreement_keeps_uncertain_as_nominal_class():
    left = {str(i): ("UNCERTAIN" if i % 3 == 0 else "DUPLICATE") for i in range(30)}
    right = dict(left)
    result = calculate(left, right, "Reviewer A", "Reviewer B")
    assert result["status"] == "CALCULATED"
    assert result["labels_reviewer_1"]["UNCERTAIN"] == 10
    assert result["cohens_kappa"] == 1.0


def test_disagreement_can_be_adjudicated_without_overwriting_raw_labels():
    pilot = {"clusters": [{"cluster_id": "cluster-0"}],
             "reports": [{"report_id": "report-0-0", "cluster_id": "cluster-0"},
                         {"report_id": "report-0-1", "cluster_id": "cluster-0"}],
             "cases": [{"case_id": "case-1", "query_id": "report-0-0",
                        "candidate_ids": ["report-0-1"], "label_status": "UNCERTAIN",
                        "expected_relationships": [{"candidate_id": "report-0-1", "label": "UNCERTAIN", "reason": "not enough occurrence evidence"}]}]}
    first = raw_row("Reviewer A", "UNCERTAIN")
    second = raw_row("Reviewer B", "DUPLICATE")
    adjudication = {
        "cluster_id": "cluster-0", "case_id": "case-1", "query_id": "report-0-0",
        "candidate_id": "report-0-1", "reviewer_1": "Reviewer A", "label_1": "UNCERTAIN",
        "reason_1": "ambiguous source", "reviewer_2": "Reviewer B", "label_2": "DUPLICATE",
        "reason_2": "same asset", "adjudicator": "Adjudicator", "final_label": "UNCERTAIN",
        "reason": "not enough occurrence evidence", "needed_information": "repair history",
        "adjudicated_at": "2026-11-29T10:00:00+07:00",
    }
    result = validate_workflow([assignment()], pilot, [
        (Path("a.csv"), [first]), (Path("b.csv"), [second]),
    ], [adjudication])
    assert result["status"] == "VALID"
    assert result["readiness"] == "READY_FOR_EVALUATION"
    assert result["raw_label_distribution"] == {"UNCERTAIN": 1, "DUPLICATE": 1}
    assert result["unadjudicated_disagreements"] == []


def test_entirely_unlabeled_pair_and_case_cannot_be_ready():
    pilot = {"clusters": [{"cluster_id": "cluster-0"}],
             "reports": [{"report_id": f"report-0-{i}", "cluster_id": "cluster-0"} for i in range(3)],
             "cases": [{"case_id": "case-1", "query_id": "report-0-0", "candidate_ids": ["report-0-1", "report-0-2"], "label_status": "PENDING"},
                       {"case_id": "case-2", "query_id": "report-0-1", "candidate_ids": ["report-0-2"], "label_status": "PENDING"}]}
    result = validate_workflow([assignment()], pilot, [(Path("a.csv"), [raw_row("Reviewer A", "DUPLICATE")]), (Path("b.csv"), [raw_row("Reviewer B", "DUPLICATE")])])
    assert result["readiness"] == "PENDING"
    assert result["expected_pair_count"] == 3
    assert len(result["incomplete_independent_pairs"]) == 2
    assert all(not row["received_reviewers"] for row in result["incomplete_independent_pairs"])


def test_claiming_human_review_does_not_replace_missing_raw_labels():
    pilot = {"clusters": [{"cluster_id": "cluster-0"}],
             "reports": [{"report_id": f"report-0-{i}", "cluster_id": "cluster-0"} for i in range(3)],
             "cases": [{"case_id": "case-1", "query_id": "report-0-0", "candidate_ids": ["report-0-1", "report-0-2"], "label_status": "HUMAN_REVIEWED",
                        "expected_relationships": [{"candidate_id": f"report-0-{i}", "label": "DUPLICATE", "reason": "unit fixture"} for i in (1, 2)]}]}
    result = validate_workflow([assignment()], pilot, [(Path("a.csv"), [raw_row("Reviewer A", "DUPLICATE")]), (Path("b.csv"), [raw_row("Reviewer B", "DUPLICATE")])])
    assert result["readiness"] == "PENDING"
    assert "FINAL_LABEL_MISMATCH" in {e["code"] for e in result["errors"]}
