"""Scenario fixtures below test software, never saved as human annotations."""
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from workflow import (HERE, Dataset, adjudicate, agreement, annotation_report, artifact_sha256, cluster_pairs, digest,
                      dump, load, make_split, prepare, validate, validate_annotations,
                      validate_assignments, validate_split, verification_update, mentioned_floors, natural_text, require_private)
from run_evaluation import (classification_metrics, classification_rows, duplicate_cases,
                            duplicate_evaluation, eligible, runtime)


@pytest.fixture
def data():
    if os.environ.get("VASTFIX_EVAL_DATA"):
        return deepcopy(load(os.environ["VASTFIX_EVAL_DATA"]))
    # Public software fixture only. No private test texts/answers are embedded.
    categories = load(HERE / "dev/classification.json")[0]["request"]["allowed_categories"]
    codes = ["ELECTRICAL", "ELECTRICAL", "PLUMBING", "PLUMBING"] + [c["code"] for c in categories for _ in range(3)]
    result = {"schema_version": 1, "dataset_version": "software-unit-fixture", "coordinator": "Unit Coordinator",
        "annotation_type": "SCENARIO_REFERENCE_NOT_HUMAN", "taxonomy_status": "PROVISIONAL_CP1_CODES_NOT_TEAM_APPROVAL",
        "simulation_notice": "Software tests only", "categories": categories, "clusters": [], "descriptions": [], "reference_pairs": [], "revision_history": []}
    verification = dict(human_status="PENDING_HUMAN_REVIEW", occurrence_status="UNVERIFIED", evidence=[])
    for i, code in enumerate(codes):
        key = f"unit-{i}"
        building = "A21" if i % 2 == 0 else "2H"
        start = "2026-12-01T00:00:00Z" if i == 0 else "2026-12-04T00:00:00Z"
        result["clusters"].append(dict(cluster_id=key, title_vi="Unit incident", title_en="Unit incident", category_code=code,
            building=building, floor="4", area="Unit area", object_vi="Unit asset", object_en="Unit asset", asset_id=key,
            failure_vi="Unit failure", episode_id=key, episode_note="Unit episode", simulated_start=start,
            simulated_repaired_at="2026-12-02T00:00:00Z" if i == 0 else None, source_type="SYNTHETIC", source_ids=["SRC-CP3-CONSTRUCTION"],
            authors=["Công Thành"], exposure="PREVIOUSLY_EXPOSED_DEV_ONLY" if i < 4 else "NEW_SCENARIO",
            location_status="SCENARIO_LOCATION_NOT_CAMPUS_INVENTORY", learning_area=True, **verification))
        for j in range(6):
            result["descriptions"].append(dict(description_id=f"{key}-{j}", cluster_id=key, text=f"Unit fault floor 4 asset {i} wording {j}",
                language="vi" if j < 4 else "en", category_code=code, style="UNIT", building=building, floor="4", area="Unit area", object_detail="Unit asset",
                simulated_created_at=start.replace("00:00:00", f"01:{j:02d}:00"), issue_status="CLOSED" if i == 0 else "SUBMITTED", merged_source=False,
                source_type="SYNTHETIC", source_ids=["SRC-CP3-CONSTRUCTION"], authors=["Công Thành"], source_description_id=None, fixed_split=None, **verification))
    for i in range(4):
        row = deepcopy(result["descriptions"][-1])
        row.update(description_id=f"unit-ambiguous-{i}", cluster_id=None, category_code=None, text="Unknown problem", language="vi" if i % 2 == 0 else "en", fixed_split="dev" if i < 2 else "test")
        result["descriptions"].append(row)
    return result


def test_dataset_schema_counts_and_source_status(data):
    result = validate(data, load(HERE / "sources.json"))
    assert result["clusters"] == 16 and result["descriptions"] == 100
    expected = "ACCEPT_AS_REALISTIC_SCENARIO" if data["annotation_type"] == "HUMAN_REVIEWED_REFERENCE" else "PENDING_HUMAN_REVIEW"
    assert all(c["source_type"] in {"SCENARIO", "SYNTHETIC"} and c["human_status"] == expected for c in data["clusters"])
    assert load(HERE / "dataset.schema.json") == Dataset.model_json_schema()


@pytest.mark.parametrize("change,match", [
    (lambda d: d["descriptions"].append(deepcopy(d["descriptions"][0])), "Duplicate IDs"),
    (lambda d: d["clusters"][0].update(source_ids=["missing"]), "provenance"),
    (lambda d: d["clusters"][0].update(source_ids=[]), "at least 1"),
    (lambda d: d["clusters"][0].update(category_code="NEW_PRODUCTION_CODE"), "category"),
    (lambda d: d["descriptions"][0].update(cluster_id="bad"), "cluster reference"),
    (lambda d: d["clusters"][0].update(occurrence_status="VERIFIED_OBSERVATION"), "evidence"),
    (lambda d: d["clusters"][0].update(human_status="HUMAN_VERIFIED_AUTOMATICALLY"), "literal"),
])
def test_reject_invalid_dataset(data, change, match):
    change(data)
    with pytest.raises(ValueError, match=match):
        validate(data, load(HERE / "sources.json"))


def test_blind_package_has_no_reference_keys_or_ids(data, tmp_path):
    prepare(data, tmp_path)
    packet = {"items": [item for path in sorted((tmp_path / "annotations").glob("blind-*.json")) for item in load(path)["items"]]}
    assert len(packet["items"]) == 100
    allowed = {"blind_id", "text", "language", "building", "floor", "area", "simulated_created_at"}
    assert all(set(item) == allowed for item in packet["items"])
    serialized = json.dumps(packet)
    assert all(c["cluster_id"] not in serialized for c in data["clusters"])
    assert all(d["description_id"] not in serialized for d in data["descriptions"])


def annotation_rows(data, reviewer="TEST_REVIEWER_1"):
    mapping = {"opaque-a": data["descriptions"][0]["description_id"], "opaque-b": data["descriptions"][1]["description_id"], "opaque-c": data["descriptions"][2]["description_id"]}
    rows = [{"blind_id": key, "dataset_sha256": digest(data), "group_id": "local-A", "decision": "GROUPED", "reason": "Synthetic unit test only", "reviewer_id": reviewer, "reviewed_at": "2026-12-11T10:00:00+07:00", "blindness_confirmation": "NO_REFERENCE_ACCESS"} for key in mapping]
    return mapping, rows


def test_author_cannot_label_own_records(data):
    mapping, rows = annotation_rows(data, "Công Thành")
    with pytest.raises(ValueError, match="Author"):
        validate_annotations(data, mapping, rows)


def test_missing_annotations_remain_missing(data):
    mapping, rows = annotation_rows(data)
    parsed, _, missing = validate_annotations(data, mapping, rows[:1])
    assert len(missing) == 2 and cluster_pairs(parsed) == {}


def test_uncertain_is_not_negative_and_local_group_names_irrelevant(data):
    mapping, a = annotation_rows(data)
    b = deepcopy(a)
    for r in b:
        r["group_id"] = "totally-different-label"
        r["reviewer_id"] = "TEST_REVIEWER_2"
    a[-1].update(decision="UNCERTAIN", group_id="")
    b[-1].update(decision="UNCERTAIN", group_id="")
    left = cluster_pairs(validate_annotations(data, mapping, a)[0])
    right = cluster_pairs(validate_annotations(data, mapping, b)[0])
    assert left == right and set(left.values()) == {"DUPLICATE", "UNCERTAIN"}
    assert agreement(left, right)["cohens_kappa"] == 1


def test_kappa_known_example_and_constant_case():
    left = {str(i): ("DUPLICATE" if i < 5 else "NON_DUPLICATE") for i in range(10)}
    right = dict(left, **{"4": "NON_DUPLICATE", "5": "DUPLICATE"})
    result = agreement(left, right)
    assert result["observed_agreement"] == .8
    assert result["cohens_kappa"] == pytest.approx(.6)
    assert agreement({}, {})["status"] == "NOT_RUN"
    assert agreement({"a": "DUPLICATE"}, {"a": "DUPLICATE"})["cohens_kappa"] is None


def test_two_independent_reviewers_assignment_required(data):
    assignments = [{"cluster_id": c["cluster_id"], "reviewer_1": "A", "reviewer_2": "A", "adjudicator": "C"} for c in data["clusters"]]
    with pytest.raises(ValueError, match="different"):
        validate_assignments(data, assignments, ["A", "A"])


def test_adjudication_preserves_raw_and_requires_disagreement_reason():
    left, right = {("a", "b"): "DUPLICATE"}, {("a", "b"): "UNCERTAIN"}
    row = dict(left="a", right="b", label="DUPLICATE", reason="Synthetic unit fixture only", adjudicator="C", adjudicated_at="2026-12-11T10:00:00Z")
    resolved, pending = adjudicate(left, right, [row], {"A", "B"}, {"Author"})
    assert resolved["a", "b"] == "DUPLICATE" and not pending and right["a", "b"] == "UNCERTAIN"
    with pytest.raises(ValueError, match="disagreement"):
        adjudicate(left, left, [row], {"A", "B"}, {"Author"})
    with pytest.raises(ValueError, match="reason"):
        adjudicate(left, right, [dict(row, reason="")], {"A", "B"}, {"Author"})
    with pytest.raises(ValueError, match="independent"):
        adjudicate(left, right, [dict(row, adjudicator="A")], {"A", "B"}, {"Author"})


def test_split_reproducible_and_old_data_dev_only(data):
    splits = make_split(data)
    assert splits == make_split(data)
    assert len(splits["clusters"]["test"]) == 8
    assert all(c["cluster_id"] in splits["clusters"]["dev"] for c in data["clusters"] if c["exposure"] == "PREVIOUSLY_EXPOSED_DEV_ONLY")
    splits["clusters"]["test"].append(splits["clusters"]["dev"][0])
    with pytest.raises(ValueError, match="leakage"):
        validate_split(data, splits)


def test_dataset_checksum_detects_content_change(data):
    splits = make_split(data)
    data["descriptions"][0]["text"] += " changed"
    with pytest.raises(ValueError, match="checksum"):
        validate_split(data, splits)


def test_candidate_eligibility_and_no_reference_model_features(data):
    clusters = {c["cluster_id"]: c for c in data["clusters"]}
    q = data["descriptions"][6]
    candidate = deepcopy(data["descriptions"][7])
    assert eligible(q, q, clusters) == "SELF_MATCH"
    assert eligible(q, dict(candidate, simulated_created_at="2099-01-01T00:00:00Z"), clusters) == "FUTURE_CANDIDATE"
    assert eligible(q, dict(candidate, simulated_created_at="2026-12-01T01:00:00Z", merged_source=True), clusters) == "ACTIVE_MERGED_SOURCE"
    assert eligible(q, data["descriptions"][0], clusters) == "CLOSED_ISSUE"
    cases = duplicate_cases(data, make_split(data), "test")
    forbidden = {"cluster_id", "reference_label", "source_type", "expected_category", "episode_id", "human_status"}
    def keys(x):
        if isinstance(x, dict):
            return set(x) | set().union(*(keys(v) for v in x.values()))
        if isinstance(x, list):
            return set().union(*(keys(v) for v in x)) if x else set()
        return set()
    assert all(not (keys(c["request"]) & forbidden) for c in cases)


def test_abstention_is_false_negative_and_confusion_column_present():
    metrics = classification_metrics(["A", "A", "B", None], ["A", None, "A", None], ["A", "B"])
    assert metrics["n"] == 4 and metrics["accuracy"] == .5 and metrics["coverage"] == .5
    assert metrics["per_category"]["A"]["recall"] == .5
    assert metrics["confusion_matrix"][0][-1] == 1


def test_dev_export_contains_no_heldout_clusters(data):
    splits = make_split(data)
    rows = classification_rows(data, splits, "dev")
    assert not ({r["cluster_id"] for r in rows} & set(splits["clusters"]["test"]))
    assert all(r["split"] == "dev" for r in rows)


def test_precise_verification_update_preserves_provenance_and_ids(data):
    item = data["descriptions"][0]
    changed = verification_update(data, [{"item_id": item["description_id"], "human_status": "ACCEPT_AS_REALISTIC_SCENARIO"}], "TEST_REVIEWER", "2026-12-11T10:00:00Z", "unit-test-v2")
    assert changed["descriptions"][0]["source_type"] == item["source_type"]
    assert changed["descriptions"][0]["occurrence_status"] == "UNVERIFIED"
    assert changed["descriptions"][0]["description_id"] == item["description_id"]
    assert changed["revision_history"][-1]["previous_sha256"] == digest(data)
    with pytest.raises(ValueError, match="evidence"):
        verification_update(data, [{"item_id": item["description_id"], "occurrence_status": "VERIFIED_OBSERVATION"}], "TEST_REVIEWER", "2026-12-11T10:00:00Z", "unit-test-v2")


def test_results_same_candidates_and_real_run_e5():
    result = load(HERE / "results/metrics.json")
    assert result["label_source"] == "HUMAN_REVIEWED_REFERENCE"
    values = result["duplicates"]["all"]
    expected = values["tfidf"]["candidate_total"]
    for method in values.values():
        if "candidate_total" in method:
            assert method["candidate_total"] == expected and method["queries"] == values["tfidf"]["queries"]
    assert all("details" not in method for method in values.values())
    assert result["human_agreement"]["status"] == "NOT_RUN"


def test_existing_raw_decisions_are_not_overwritten_on_new_data(data, tmp_path):
    prepare(data, tmp_path)
    path = tmp_path / "annotations/reviewer-A21-1.csv"
    before = path.read_text(encoding="utf-8")
    path.write_text(before.replace(",,,,,", ",example-group,GROUPED,unit fixture only,TEST_REVIEWER,2026-12-11T10:00:00Z", 1), encoding="utf-8")
    original_bytes = path.read_bytes()
    data["descriptions"][0]["text"] += " fixture revision"
    with pytest.raises(ValueError, match="Existing annotation round"):
        prepare(data, tmp_path)
    assert path.read_bytes() == original_bytes


def test_naive_annotation_timestamp_rejected(data):
    mapping, rows = annotation_rows(data)
    rows[0]["reviewed_at"] = "2026-12-11T10:00:00"
    with pytest.raises(ValueError, match="timezone"):
        validate_annotations(data, mapping, rows)
    rows[0]["dataset_sha256"] = "old-package"
    with pytest.raises(ValueError, match="checksum"):
        validate_annotations(data, mapping, rows)


def test_verification_cannot_change_source_type(data):
    with pytest.raises(ValueError, match="source provenance"):
        verification_update(data, [{"item_id": data["clusters"][0]["cluster_id"], "source_type": "OBSERVED"}],
                            "TEST_REVIEWER", "2026-12-11T10:00:00Z", "unit-v2")


def test_generated_pairs_trace_to_original_description_ids(data):
    mapping, rows = annotation_rows(data)
    parsed, reviewer, _ = validate_annotations(data, mapping, rows)
    pairs = cluster_pairs(parsed)
    assert len(pairs) == 3
    assert all(a in mapping and b in mapping for a, b in pairs)
    assert reviewer == "TEST_REVIEWER_1"


def test_checked_in_results_pin_the_actual_dataset_and_split(data):
    result = load(HERE / "results/metrics.json")
    review = load(HERE / "annotations/reference-review.json")
    assert result["dataset_sha256"] == review["dataset_sha256"]
    if os.environ.get("VASTFIX_EVAL_DATA"):
        assert result["dataset_sha256"] == digest(data)
        assert result["split_sha256"] == digest(make_split(data))
    frozen = load(HERE / "results/frozen-classifier.json")
    assert frozen["fingerprint"]["dataset_sha256"] == result["dataset_sha256"]
    assert result["e5_execution"]["status"] in {"RUN", "NOT_RUN"}


def test_revision_annotations_use_the_selected_dataset_directory(data, tmp_path):
    data["dataset_version"] = "unit-test-version-isolation"
    path = tmp_path / "dataset.json"
    dump(path, data)
    subprocess.run([sys.executable, "-B", str(HERE / "workflow.py"), "prepare", "--data", str(path)],
                   check=True, capture_output=True, encoding="utf-8")
    original = (HERE / "annotations/reference-review.json").read_bytes()
    result = subprocess.run([sys.executable, "-B", str(HERE / "workflow.py"), "annotations", "--data", str(path)],
                            check=True, capture_output=True, encoding="utf-8")
    report = json.loads(result.stdout)
    assert report["dataset_sha256"] == digest(data)
    assert report["missing_descriptions"] == [100, 100]
    assert (HERE / "annotations/reference-review.json").read_bytes() == original


def test_artifact_hash_survives_git_line_endings_but_detects_content(tmp_path):
    path = tmp_path / "source.py"
    path.write_bytes(b"alpha\nbeta\n")
    expected = artifact_sha256(path)
    path.write_bytes(b"alpha\r\nbeta\r\n")
    assert artifact_sha256(path) == expected
    path.write_bytes(b"changed\r\nbeta\r\n")
    assert artifact_sha256(path) != expected


def test_completed_reference_review_is_separate_from_independent_labels():
    review = load(HERE / "annotations/reference-review.json")
    assert review["reviewer"] == review["dataset_owner"] == review["data_coordinator"] == "Công Thành"
    assert review["reviewer_type"] == "HUMAN" and review["review_date"] == "2026-12-11"
    assert review["outcome"] == "ACCEPTED_WITH_CORRECTIONS" and not review["independent_double_annotation"]
    status = load(HERE / "results/human-annotation-status.json")
    assert status["annotation_type"] == "PENDING_INDEPENDENT_ANNOTATION"
    assert status["missing_descriptions"] == [100, 100] and status["human_agreement"]["status"] == "NOT_RUN"


def test_a21_learning_floor_constraint_keeps_nonlearning_areas_valid(data):
    c = next(c for c in data["clusters"] if c["building"] == "A21" and c.get("learning_area"))
    c["floor"] = "3"
    with pytest.raises(ValueError, match="A21 learning-area floor"):
        validate(data, load(HERE / "sources.json"))


@pytest.mark.parametrize("language,text", [("vi", "Đèn tầng 2 không sáng"), ("vi", "den tang 2 ko sang"), ("en", "The second-floor light is out")])
def test_floor_text_consistency_in_both_languages(data, language, text):
    row = next(r for r in data["descriptions"] if r["language"] == language)
    row.update(text=text)
    with pytest.raises(ValueError, match="floor wording"):
        validate(data, load(HERE / "sources.json"))


def test_description_location_matches_parent_cluster(data):
    data["descriptions"][0]["area"] = "Wrong area"
    with pytest.raises(ValueError, match="parent"):
        validate(data, load(HERE / "sources.json"))


def test_review_assignments_are_complete_eligible_and_still_blank(data, tmp_path):
    import csv
    prepare(data, tmp_path)
    with (tmp_path / "annotations/assignments.csv").open(encoding="utf-8") as stream:
        assignments = list(csv.DictReader(stream))
    validate_assignments(data, assignments)
    assert len(assignments) == 16 and {a["status"] for a in assignments} == {"ASSIGNED_PENDING_ANNOTATION"}
    report = annotation_report(data, tmp_path)
    assert report["missing_descriptions"] == [100, 100] and not report["resolved_relations"]
    assert all(b["received_reviewers"] == [None, None] for b in report["batches"].values())
    assignments[0]["reviewer_1"] = data["coordinator"]
    with pytest.raises(ValueError, match="Author/coordinator"):
        validate_assignments(data, assignments)


def test_public_results_and_dev_exports_do_not_contain_private_answers():
    for name in ("dataset.json", "splits.json", "annotations/private-map.json", "annotations/blind-package.json", "results/classification-predictions.csv"):
        assert not (HERE / name).exists()
    def keys(value):
        if isinstance(value, dict):
            return set(value) | set().union(*(keys(v) for v in value.values()))
        if isinstance(value, list):
            return set().union(*(keys(v) for v in value)) if value else set()
        return set()
    assert not keys(load(HERE / "results/metrics.json")) & {"details", "query_id", "candidate_ids", "reference_relations", "description_id"}
    dev = load(HERE / "dev/classification.json")
    assert len(dev) == 50 and all(r["split"] == "dev" for r in dev)
    if os.environ.get("VASTFIX_EVAL_DATA"):
        private = load(os.environ["VASTFIX_EVAL_DATA"])
        split = make_split(private)
        assert {r["description_id"] for r in dev} == set(split["descriptions"]["dev"])
        assert not {r["description_id"] for r in dev} & set(split["descriptions"]["test"])
        public_text = (HERE / "README.md").read_text(encoding="utf-8")
        handoff = HERE.parents[2] / "docs/Checkpoint3_Data_Evaluation.md"
        public_text += handoff.read_text(encoding="utf-8")
        assert all(cid not in public_text for cid in split["clusters"]["test"])


def test_private_material_cannot_be_written_inside_shared_repo():
    with pytest.raises(ValueError, match="outside"):
        require_private(HERE / "dataset.json")


def test_natural_report_text_retains_separate_provenance(data):
    assert not natural_text("Nhà vệ sinh giả lập")
    assert not natural_text("The simulated classroom has a broken lamp")
    assert natural_text("Nhà vệ sinh tầng 3")
    assert mentioned_floors("A21 t8; the eighth-floor door") == {8}
    assert all(natural_text(c[k]) for c in data["clusters"] for k in ("title_vi", "title_en", "area", "failure_vi", "episode_note"))


def test_review_date_does_not_fabricate_a_signature_timestamp(data):
    updated = verification_update(data, [{"item_id": data["descriptions"][0]["description_id"], "human_status": "NEEDS_CORRECTION"}],
                                  "UNIT_REVIEWER", "2026-12-11", "unit-date-only")
    record = updated["revision_history"][-1]
    assert record["review_date"] == "2026-12-11" and "reviewed_at" not in record


def test_no_candidates_are_unassessable_not_negative():
    from types import SimpleNamespace
    request = {"query": {"description": "Unit report"}, "candidates": []}
    schema = SimpleNamespace(model_validate=lambda value: SimpleNamespace(query=SimpleNamespace(description=value["query"]["description"]), candidates=[]))
    api = {"DuplicateRequest": schema, "tfidf": lambda q, candidates: []}
    result = duplicate_evaluation([{"query_id": "unit", "request": request, "relations": {}, "excluded": {"SELF_MATCH": 1}}], None, "tfidf", api)
    assert result["queries_without_candidates"] == result["unassessable_queries"] == 1
    assert result["negative_only_queries"] == 0 and result["mrr_at_5"] is None


def test_independent_annotation_requires_real_blindness_confirmation(data):
    mapping, rows = annotation_rows(data)
    rows[0]["blindness_confirmation"] = ""
    with pytest.raises(ValueError, match="no-reference-access"):
        validate_annotations(data, mapping, rows)
