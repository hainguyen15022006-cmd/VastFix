"""Scenario fixtures below test software, never saved as human annotations."""
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from workflow import (aware, HERE, Dataset, adjudicate, agreement, annotation_report, artifact_sha256, cluster_pairs, digest,
                      dump, load, make_split, prepare, reference_relation, validate, validate_annotations,
                      validate_assignments, validate_split, verification_update, mentioned_floors, natural_text, require_private)
from run_evaluation import (classification_metrics, classification_rows, duplicate_cases,
                            duplicate_evaluation, eligible, runtime)


def test_final_observation_assignments_and_empty_content():
    from final_review import observations, validate_observations
    rows = observations()
    assert validate_observations(rows)["original_forms_available"] == 0
    assert [r["observation_id"] for r in rows if r["assigned_reviewer"] == "Công Thành"] == ["VF-OBS-017", "VF-OBS-018", "VF-OBS-019"]
    assert all(r["firsthand_confirmation"] is None for r in rows)


@pytest.mark.parametrize("change", ["duplicate", "assignment", "status", "unsubstantiated_review", "firsthand", "mapping", "location"])
def test_final_invalid_observation_review(change):
    from final_review import observations, validate_observations
    rows = observations()
    if change == "duplicate": rows[1] = deepcopy(rows[0])
    if change == "assignment": rows[0]["assigned_reviewer"] = "Unit stranger"
    if change == "status": rows[0]["status"] = "DONE"
    if change == "unsubstantiated_review": rows[0]["status"] = "OK"
    if change == "firsthand": rows[0]["firsthand_confirmation"] = True
    if change == "mapping": rows[0]["benchmark_cluster_id"] = "unit-cluster"
    if change == "location": rows[0].update(building="A10", floor="7")
    with pytest.raises(ValueError): validate_observations(rows)


def test_final_observation_correction_requires_provenance():
    from final_review import observations, validate_observations
    rows = observations()
    rows[0].update(status="NEEDS_CORRECTION", original_value="Unit fixture old", proposed_correction="Unit fixture new",
                   reason="Unit reason", actual_reviewer="Chúc", decision_date="2026-12-21T01:00:00Z", building="A10", floor="8")
    assert validate_observations(rows)["original_forms_available"] == 1
    rows[0]["proposed_correction"] = None
    with pytest.raises(ValueError): validate_observations(rows)


def test_final_pair_agreement_missing_uncertain_and_constant():
    from final_review import pair_agreement
    assert pair_agreement(["a", "b"], {}, {})["missing_valid_pairs"] == 2
    result = pair_agreement(["a", "b", "c"], {"a": "UNCERTAIN", "b": "DUPLICATE"}, {"a": "NON_DUPLICATE", "b": "DUPLICATE"})
    assert result["valid_paired_annotations"] == 2 and result["missing_valid_pairs"] == 1
    assert result["observed_agreement"] == .5 and len(result["disagreements"]) == 1
    assert sum(map(sum, result["agreement_matrix"])) == 2
    assert pair_agreement(["a"], {"a": "DUPLICATE"}, {"a": "DUPLICATE"})["status"] == "N/A_UNDEFINED_KAPPA"
    with pytest.raises(ValueError): pair_agreement(["a"], {"b": "DUPLICATE"}, {})


@pytest.mark.parametrize("change", ["unknown_exposure", "seen", "author", "checksum", "timestamp", "blindness", "duplicate", "label"])
def test_final_pair_eligibility(change):
    from final_review import validate_pair_labels
    mapping = {"unit-pair": {"authors": ["Unit author"]}}
    row = dict(pair_id="unit-pair", dataset_sha256="unit-hash", label="UNCERTAIN", reason="Unit reason", reviewer="Unit reviewer",
               reviewed_at="2026-12-21T02:00:00Z", blindness_confirmation="NO_REFERENCE_ACCESS")
    exposure = {"unit reviewer": {"reference_access": "NO", "authorship_checked": True, "seen_pairs": [], "attested_at": "2026-12-21T01:00:00Z"}}
    if change == "unknown_exposure": exposure = {}
    if change == "seen": exposure["unit reviewer"]["seen_pairs"] = ["unit-pair"]
    if change == "author": mapping["unit-pair"]["authors"] = ["Unit reviewer"]
    if change == "checksum": row["dataset_sha256"] = "wrong"
    if change == "timestamp": row["reviewed_at"] = "2026-12-20T00:00:00Z"
    if change == "blindness": row["blindness_confirmation"] = ""
    if change == "label": row["label"] = "NEGATIVE"
    rows = [row, deepcopy(row)] if change == "duplicate" else [row]
    with pytest.raises(ValueError): validate_pair_labels(rows, mapping, "unit-hash", "Unit reviewer", exposure)


def test_final_valid_pair_labels_are_separate_from_missing():
    from final_review import validate_pair_labels
    mapping = {"unit-pair": {"authors": ["Unit author"]}, "unit-blank": {"authors": []}}
    row = dict(pair_id="unit-pair", dataset_sha256="unit-hash", label="UNCERTAIN", reason="Unit fixture", reviewer="Unit reviewer",
               reviewed_at="2026-12-21T02:00:00Z", blindness_confirmation="NO_REFERENCE_ACCESS")
    exposure = {"unit reviewer": {"reference_access": "NO", "authorship_checked": True, "attested_at": "2026-12-21T01:00:00Z"}}
    assert validate_pair_labels([row, dict(pair_id="unit-blank", dataset_sha256="unit-hash")], mapping, "unit-hash", "Unit reviewer", exposure) == {"unit-pair": "UNCERTAIN"}


def test_final_blind_packet_excludes_answers(data):
    from final_review import blind_pairs
    a, b = data["descriptions"][:2]
    data["reference_pairs"] = [dict(case_id="unit-case", left=a["description_id"], right=b["description_id"], label="DUPLICATE", reason="SECRET_UNIT_ANSWER", focus="unit")]
    packet, mapping = blind_pairs(data)
    serialized = json.dumps(packet)
    assert len(packet) == 1 and "SECRET_UNIT_ANSWER" not in serialized
    assert "cluster_id" not in serialized and "label" not in serialized and a["description_id"] not in serialized
    assert mapping[packet[0]["pair_id"]]["left"] == a["description_id"]


def test_final_external_exports_reject_checkout_and_junction(tmp_path):
    from final_review import external_path
    checkout = tmp_path / "checkout"
    checkout.mkdir(); (checkout / ".git").write_text("gitdir: unit", encoding="utf-8")
    with pytest.raises(ValueError): external_path(checkout / "private.xlsx")
    with pytest.raises(ValueError): external_path(HERE / "private.xlsx")
    with pytest.raises(ValueError): external_path(tmp_path / "other/private.xlsx", [tmp_path / "other"])
    assert external_path(tmp_path / "outside.xlsx") == (tmp_path / "outside.xlsx").resolve()


def test_final_manager_trials_exclude_fixtures_and_unknown():
    from final_review import manager_trials
    assert manager_trials([])["false_merge_rate"] is None
    common = dict(manager="Unit manager", decided_at="2026-12-21T02:00:00Z", reason="Unit decision", expected_reason="Unit reference", evidence="Unit fixture evidence",
                  source_issue="source", target_issue="target", decision="MERGE", data_kind="HUMAN_TRIAL")
    rows = [{**common, "trial_id": "unit-a", "expected": "NON_DUPLICATE"}, {**common, "trial_id": "unit-b", "expected": "DUPLICATE"},
            {**common, "trial_id": "unit-c", "expected": "UNCERTAIN"}, {**common, "trial_id": "unit-d", "expected": "NON_DUPLICATE", "data_kind": "SYNTHETIC_TEST"}]
    result = manager_trials(rows)
    assert result["false_merge_rate"] == .5 and result["known_expected_merges"] == 2
    assert result["uncertain_merges_excluded"] == 1 and len(result["excluded_trials"]) == 1
    with pytest.raises(ValueError): manager_trials(rows + [rows[0]])


def test_final_caps_preserve_original_and_report_exclusions(data):
    from final_benchmark import bounded_snapshot
    from snapshot_protocol import snapshot_cases
    split = make_split(data)
    events = {"events": []}
    cases = snapshot_cases(data, split, events)
    base = max(cases, key=lambda c: len(c["relations"]))
    before = deepcopy(base)
    result = bounded_snapshot(base, data, events, issue_limit=2, source_limit=1)
    assert base == before
    assert len(result["relations"]) <= 2 and len(result["request"]["candidates"]) <= 2
    assert any(r["reason"] == "ISSUE_LIMIT" for r in result["excluded"])
    assert result["snapshot_sha256"] == digest(result["request"])
    with pytest.raises(ValueError): bounded_snapshot(base, data, events, issue_limit=51)


def test_final_kappa_three_class_hand_calculation():
    from final_review import pair_agreement
    left = dict(a="DUPLICATE", b="DUPLICATE", c="NON_DUPLICATE", d="UNCERTAIN")
    right = dict(a="DUPLICATE", b="NON_DUPLICATE", c="NON_DUPLICATE", d="UNCERTAIN")
    result = pair_agreement(left, left, right)
    assert result["observed_agreement"] == .75
    assert result["cohens_kappa"] == pytest.approx(7/11)


def test_final_agreement_serialization_is_stable_across_hash_seeds():
    code = "import json,sys;sys.path.insert(0,sys.argv[1]);from final_review import pair_agreement;print(json.dumps(pair_agreement(['a','b','c'],{'a':'DUPLICATE','b':'NON_DUPLICATE','c':'UNCERTAIN'},{'a':'DUPLICATE','b':'UNCERTAIN','c':'UNCERTAIN'}),sort_keys=True))"
    outputs = [subprocess.check_output([sys.executable, "-B", "-c", code, str(HERE)],
               env={**os.environ, "PYTHONHASHSEED": seed}, text=True) for seed in ["1", "2", "99"]]
    assert len(set(outputs)) == 1
    assert json.loads(outputs[0])["agreement_labels"] == ["DUPLICATE", "NON_DUPLICATE", "UNCERTAIN"]


def test_final_structured_location_exclusions_are_explicit(data):
    from final_benchmark import structured_location_cases
    from snapshot_protocol import snapshot_cases
    split = make_split(data)
    cases = snapshot_cases(data, split, {"events": []})
    key = cases[-1]["query_id"]
    row = next(r for r in data["descriptions"] if r["description_id"] == key)
    row["area"] = ""
    usable, excluded = structured_location_cases(cases, data)
    assert excluded == [{"query_id": key, "reason": "MISSING_REQUIRED_BACKEND_LOCATION"}]
    assert all(c["query_id"] != key for c in usable)
    assert all(source["report_id"] != key for c in usable for source in c["request"]["candidates"])
    assert all(c["snapshot_sha256"] == digest(c["request"]) for c in usable)


def test_final_pair_unknown_authorship_is_ineligible():
    from final_review import validate_pair_labels
    row = dict(pair_id="unit", dataset_sha256="hash", label="DUPLICATE", reason="unit fixture", reviewer="Unit reviewer",
               reviewed_at="2026-12-21T02:00:00Z", blindness_confirmation="NO_REFERENCE_ACCESS")
    with pytest.raises(ValueError, match="exposure"):
        validate_pair_labels([row], {"unit": {"authors": []}}, "hash", "Unit reviewer",
                             {"unit reviewer": {"reference_access": "NO", "attested_at": "2026-12-21T01:00:00Z"}})


def test_final_firsthand_requires_named_dated_witness():
    from final_review import observations, validate_observations
    rows = observations()
    rows[0].update(firsthand_confirmation=True, evidence=["Unit fixture evidence"])
    with pytest.raises(ValueError, match="named dated witness"):
        validate_observations(rows)
    rows[0].update(actual_reviewer="Chúc", decision_date="2026-12-21T02:00:00Z", incident_at="2026-12-21T01:00:00Z",
                   building="A10", floor="8", room="Unit room", equipment_id="Unit equipment", original_value="Unit observation")
    assert validate_observations(rows)["original_forms_available"] == 1


def test_final_consolidation_preserves_raw_and_pre_adjudication(data, tmp_path):
    import csv
    from final_review import blind_pairs, consolidate
    data["reference_pairs"] = [dict(case_id=f"unit-pair-{i}", left=data["descriptions"][i*6]["description_id"],
        right=data["descriptions"][i*6+1]["description_id"], label="DUPLICATE", reason="Unit fixture", focus="unit") for i in range(3)]
    package = tmp_path / "external-review"
    dump(package / "benchmark/dataset.json", data)
    packet, _ = blind_pairs(data)
    fields = ["pair_id", "dataset_sha256", "label", "reason", "reviewer", "reviewed_at", "blindness_confirmation"]
    paths = []
    for slot, labels in (("A", ["DUPLICATE", "NON_DUPLICATE", "UNCERTAIN"]), ("B", ["DUPLICATE", "DUPLICATE", "UNCERTAIN"])):
        file = tmp_path / ("unit-" + slot + ".csv")
        with file.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=fields); writer.writeheader()
            writer.writerows(dict(pair_id=p["pair_id"], dataset_sha256=digest(data), label=label, reason="Unit fixture reason", reviewer="Unit " + slot,
                reviewed_at="2026-12-21T02:00:00Z", blindness_confirmation="NO_REFERENCE_ACCESS") for p, label in zip(packet, labels))
        paths.append(file)
    originals = [f.read_bytes() for f in paths]
    exposure = {"unit " + slot.lower(): dict(reference_access="NO", authorship_checked=True, attested_at="2026-12-21T01:00:00Z") for slot in ("A", "B")}
    decision = dict(pair_id=packet[1]["pair_id"], label="NON_DUPLICATE", reason="Unit adjudication", adjudicator="Unit C", adjudicated_at="2026-12-21T03:00:00Z")
    result = consolidate(package, *paths, "Unit A", "Unit B", exposure, [decision])
    assert result["pre_adjudication"]["cohens_kappa"] == pytest.approx(.5)
    assert result["raw_labels"]["right"][packet[1]["pair_id"]] == "DUPLICATE"
    assert result["resolved"][packet[1]["pair_id"]] == "NON_DUPLICATE"
    assert [f.read_bytes() for f in paths] == originals
    assert sorted(f.read_bytes() for f in (package / "annotations/raw").iterdir()) == sorted(originals)
    saved = (package / "annotations/agreement.json").read_bytes()
    assert consolidate(package, *paths, "Unit A", "Unit B", exposure, [decision]) == result
    assert (package / "annotations/agreement.json").read_bytes() == saved
    changed = paths[0].read_text(encoding="utf-8").replace(",UNCERTAIN,", ",NON_DUPLICATE,")
    paths[0].write_text(changed, encoding="utf-8", newline="\n")
    with pytest.raises(ValueError, match="immutable"):
        consolidate(package, *paths, "Unit A", "Unit B", exposure, [decision])
    assert (package / "annotations/agreement.json").read_bytes() == saved
    paths[0].write_bytes(originals[0])
    with pytest.raises(ValueError, match="actual disagreement"):
        consolidate(package, *paths, "Unit A", "Unit B", exposure, [{**decision, "pair_id": packet[0]["pair_id"]}])


@pytest.mark.parametrize("mutation", ["csv_id", "number", "missing_row", "extra_row", "config_id", "config_hash", "dataset"])
def test_final_csv_rejects_stale_metadata_and_numeric_mismatch(mutation):
    from final_benchmark import RANKING_KEYS, ranking_csv, validate_ranking_csv
    config = {"experiment_id": "unit-current", "dataset_sha256": "unit-data"}
    value = {key: 1 for key in RANKING_KEYS}
    metrics = dict(experiment_id="unit-current", configuration_sha256=digest(config), dataset_sha256="unit-data",
                   duplicates={"all": {"e5_max": value}}, compatibility_all={"e5_max": value})
    text = ranking_csv(metrics, config)
    assert validate_ranking_csv(text, metrics, config)["rows"] == 2
    if mutation == "csv_id": text = text.replace("unit-current", "unit-historical")
    if mutation == "number": text = text.replace(",1,1,1,", ",99,1,1,")
    if mutation == "missing_row": text = "\n".join(text.splitlines()[:-1]) + "\n"
    if mutation == "extra_row": text += text.splitlines()[-1] + "\n"
    if mutation == "config_id": config["experiment_id"] = "unit-historical"
    if mutation == "config_hash": metrics["configuration_sha256"] = "stale"
    if mutation == "dataset": metrics["dataset_sha256"] = "stale"
    with pytest.raises(ValueError): validate_ranking_csv(text, metrics, config)


def test_final_classification_gate_counts_and_boundary():
    from final_benchmark import classification_diagnostics
    rows = []
    for best, second in [( .85, .75), (.84, .70), (.90, .87), (.80, .79)]:
        rows.append(dict(best_score=best, margin=best-second, ranked_category_scores=[(best,"A"),(second,"B")],
                         predicted="A" if best >= .85 and best-second >= .08 else None))
    result = classification_diagnostics(rows, .85, .08)
    assert result["rejection_counts"] == dict(threshold_only=1, margin_only=1, both=1, accepted=1,
                                               missing_or_invalid_input=0, implementation_errors=0)
    assert result["top_one_similarity"]["mean"] == pytest.approx(.8475)
    assert result["top_two_margin"]["max"] == pytest.approx(.14)
    boundary = dict(best_score=.85, margin=.85-.75, ranked_category_scores=[(.85,"A"),(.75,"B")], predicted="A")
    assert classification_diagnostics([boundary], .85, .85-.75)["rejection_counts"]["accepted"] == 1
    rows[2]["predicted"] = "A"
    with pytest.raises(ValueError, match="gate/prediction"): classification_diagnostics(rows, .85, .08)


def test_final_table_export_cli_and_output_preservation(tmp_path):
    from final_benchmark import RANKING_KEYS, validate_ranking_csv
    config = {"experiment_id": "unit-export", "dataset_sha256": "unit-data"}
    metrics = dict(experiment_id=config["experiment_id"], configuration_sha256=digest(config), dataset_sha256="unit-data",
                   duplicates={"all": {"e5_max": {key: 1 for key in RANKING_KEYS}}}, compatibility_all={})
    dump(tmp_path / "metrics.json", metrics)
    dump(tmp_path / "frozen.json", config)
    output = tmp_path / "comparison.csv"
    command = [sys.executable, "-B", str(HERE / "final_benchmark.py"), "--export-metrics", str(tmp_path / "metrics.json"),
               "--frozen-config", str(tmp_path / "frozen.json"), "--table-output", str(output)]
    subprocess.run(command, check=True, capture_output=True)
    assert validate_ranking_csv(output.read_text(encoding="utf-8"), metrics, config)["rows"] == 1
    before = output.read_bytes()
    assert subprocess.run(command, capture_output=True).returncode != 0
    assert output.read_bytes() == before


@pytest.mark.parametrize("name", ["../old", "CP5", "a/b", "a--b"])
def test_final_experiment_id_cannot_escape_result_directory(name):
    from types import SimpleNamespace
    from final_benchmark import run
    with pytest.raises(ValueError, match="stable lowercase"):
        run(SimpleNamespace(experiment_id=name))


def test_final_observation_reimport_preserves_decisions(tmp_path, monkeypatch):
    import final_review as final
    package = tmp_path / "review"
    rows = final.observations()
    rows[0].update(status="OK", original_value="Unit scenario only", reason="Unit reason",
                   actual_reviewer=rows[0]["assigned_reviewer"], decision_date="2026-12-21T01:00:00Z")
    dump(package / "review/observations.json", rows)
    dump(package / "benchmark/dataset.json", {"clusters": []})
    columns = dict(B="observation_id", C="assigned_reviewer", D="original_value", E="building", F="floor", G="room", H="equipment_id",
                   I="incident_at", J="evidence", K="status", L="proposed_correction", M="reason", N="actual_reviewer", O="decision_date",
                   P="firsthand_confirmation", Q="benchmark_cluster_id", R="mapping_evidence", S="area_kind")
    cells = {c+str(i): ("\n".join(row[k]) if isinstance(row[k],list) else row[k] or "")
             for i,row in enumerate(rows,6) for c,k in columns.items()}
    workbook = tmp_path / "unit.xlsx"
    workbook.write_bytes(b"Unit fixture: reader mocked")
    monkeypatch.setattr(final, "workbook_cells", lambda *args: cells)
    before = (package / "review/observations.json").read_bytes()
    final.import_observation_workbook(package, workbook)
    assert (package / "review/observations.json").read_bytes() == before
    cells["K6"] = "UNCERTAIN"
    with pytest.raises(ValueError, match="immutable"): final.import_observation_workbook(package, workbook)
    assert (package / "review/observations.json").read_bytes() == before


@pytest.mark.parametrize("kind", ["RESTROOM", "CORRIDOR", "TECHNICAL", "OTHER", None, "UNKNOWN"])
def test_final_a21_nonacademic_floor_is_preserved(kind):
    from final_review import observations, validate_observations
    rows = observations()
    rows[0].update(building="A21", floor="3", room="Unit restroom", area_kind=kind)
    before = deepcopy(rows)
    report = validate_observations(rows)
    assert rows == before
    assert len(report["scope_warnings"]) == int(kind in (None, "UNKNOWN"))
    rows[0]["area_kind"] = "ACADEMIC"
    with pytest.raises(ValueError, match="academic"):
        validate_observations(rows)


@pytest.mark.parametrize("change", [{"firsthand_confirmation": 1}, {"evidence": "unit"},
                                    {"evidence": [""]}, {"area_kind": "MADE_UP"}])
def test_final_observation_input_types_are_explicit(change):
    from final_review import observations, validate_observations
    rows = observations(); rows[0].update(change)
    with pytest.raises(ValueError): validate_observations(rows)


def test_final_technical_validation_is_not_human_review(data):
    from final_review import quality_inventory
    before = deepcopy(data)
    result = quality_inventory(data, load(HERE / "sources.json"))
    assert result["technical_validation"]["clusters_checked"] == len(data["clusters"])
    assert result["physically_verified_clusters"] == 0 and data == before
    data["descriptions"][0]["text"] += " DUPLICATE"
    result = quality_inventory(data, load(HERE / "sources.json"))
    assert result["technical_validation"]["explicit_reference_hint_count"] == 1


@pytest.mark.parametrize("change", [
    {"reversed_at": "2026-12-20T01:00:00Z", "reversal_reason": "unit"},
    {"reversed_at": "2026-12-22T01:00:00Z"}, {"reversal_reason": "unit"},
    {"decision": "KEEP_SEPARATE", "reversed_at": "2026-12-22T01:00:00Z", "reversal_reason": "unit"}])
def test_final_trial_reverse_requires_actual_merge_and_chronology(change):
    from final_review import manager_trials
    row = dict(trial_id="unit", data_kind="HUMAN_TRIAL", manager="Unit manager",
               decided_at="2026-12-21T01:00:00Z", reason="unit", expected_reason="unit", evidence="unit",
               source_issue="a", target_issue="b", expected="NON_DUPLICATE", decision="MERGE")
    row.update(change)
    with pytest.raises(ValueError): manager_trials([row])


def test_final_manager_workbook_import_preserves_raw_and_prior(tmp_path, monkeypatch):
    import final_review as final
    package = tmp_path / "private"; dump(package / "review/manager-trials.json", [])
    workbook = tmp_path / "unit.xlsx"; workbook.write_bytes(b"Unit software input, never a research submission")
    cells = dict(B7="unit-trial", C7="HUMAN_TRIAL", D7="a", E7="b", F7="NON_DUPLICATE",
                 G7="unit expected", H7="MERGE", I7="unit decision", J7="Unit manager",
                 K7="2026-12-21T01:00:00Z", L7="Unit fixture evidence")
    monkeypatch.setattr(final, "workbook_cells", lambda *_: cells)
    result = final.import_manager_workbook(package, workbook)
    assert result["false_merge_rate"] == 1 and result["eligible_trials"] == 1
    assert final.import_manager_workbook(package, workbook)["eligible_trials"] == 1
    assert next((package / "review/raw").iterdir()).read_bytes() == workbook.read_bytes()
    prior = (package / "review/manager-trials.json").read_bytes()
    cells["I7"] = "changed decision reason"
    with pytest.raises(ValueError, match="immutable"): final.import_manager_workbook(package, workbook)
    assert (package / "review/manager-trials.json").read_bytes() == prior
    cells["B7"] = "unit-new"; cells["C7"] = "SYNTHETIC_TEST"
    with pytest.raises(ValueError, match="synthetic"): final.import_manager_workbook(package, workbook)


def test_final_review_input_rejects_formulas(tmp_path):
    import zipfile
    from final_review import workbook_cells
    workbook = tmp_path / "unit-formula.xlsx"
    with zipfile.ZipFile(workbook, "w") as archive:
        archive.writestr("xl/workbook.xml", '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Observation_Review" r:id="rId1"/></sheets></workbook>')
        archive.writestr("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        archive.writestr("xl/worksheets/sheet1.xml", '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row><c r="N6"><f>"Unit reviewer"</f><v>Unit reviewer</v></c></row></sheetData></worksheet>')
    with pytest.raises(ValueError, match="explicit values"): workbook_cells(workbook, "Observation_Review")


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
    # CP4 legitimately moves all previously exposed CP3 data into development.
    assert len(dev) >= 50 and all(r["split"] == "dev" for r in dev)
    if os.environ.get("VASTFIX_EVAL_DATA"):
        private = load(os.environ["VASTFIX_EVAL_DATA"])
        split = make_split(private)
        excluded = set((private.get("classification_policy") or {}).get("excluded_from_supervised_classification", []))
        assert {r["description_id"] for r in dev} == set(split["descriptions"]["dev"]) - excluded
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


# CP4 regression data are software fixtures, never private holdout examples.
@pytest.fixture
def cp4(data):
    from workflow import uid
    data["evaluation_phase"] = "CP4"
    data["dataset_version"] = "unit-cp4"
    data["annotation_type"] = "SCENARIO_REFERENCE_NOT_HUMAN"
    data["simulation_notice"] = "Scenario software test; no actual observation"
    for i,c in enumerate(data["clusters"]):
        c.update(exposure="PREVIOUSLY_EXPOSED_DEV_ONLY" if i<12 else "NEW_SCENARIO",review_origin="CP4_PENDING",human_status="PENDING_HUMAN_REVIEW")
    for d in data["descriptions"]:
        d.update(review_origin="CP4_PENDING",human_status="PENDING_HUMAN_REVIEW",description_id=uid("fixture/"+d["description_id"]))
        d["object_detail"]="Asset floor "+d["floor"]
        if d["cluster_id"]:
            # Exercise queries on both sides of merge/reverse boundaries.
            number = int(d["simulated_created_at"][14:16])
            d["simulated_created_at"] = d["simulated_created_at"][:14] + f"{number * 10:02d}" + d["simulated_created_at"][16:]
    data["reference_pairs"]=[]
    return data


def test_cp4_all_previously_exposed_data_dev_and_new_holdout(cp4):
    split=make_split(cp4)
    assert len(split["clusters"]["dev"])==12 and len(split["clusters"]["test"])==4
    assert split["seed"]==4012026 and split==make_split(cp4)
    validate(cp4,load(HERE/"sources.json"))


def test_cp4_corrected_metadata_guards(cp4):
    cp4["descriptions"][0]["object_detail"]="Unit lamp floor 2"
    with pytest.raises(ValueError,match="Object detail floor"):
        validate(cp4,load(HERE/"sources.json"))
    cp4["descriptions"][0]["object_detail"]="Unit lamp floor 4"
    cp4["simulation_notice"]="No physical observation or human review is claimed."
    with pytest.raises(ValueError,match="Outdated"):
        validate(cp4,load(HERE/"sources.json"))


def test_cp4_does_not_forge_review_or_provenance(cp4):
    cp4["clusters"][-1]["human_status"]="ACCEPT_AS_REALISTIC_SCENARIO"
    with pytest.raises(ValueError,match="actual human review"):
        validate(cp4,load(HERE/"sources.json"))


@pytest.mark.parametrize("field",["asset_id","episode_id"])
def test_cp4_equipment_and_recurrence_stay_in_one_split(cp4,field):
    cp4["clusters"][-1][field]=cp4["clusters"][0][field]
    with pytest.raises(ValueError,match="Related equipment"):
        make_split(cp4)


def cp4_events(cp4):
    from workflow import uid
    ids=make_split(cp4)["descriptions"]["test"]
    rows=[r for r in cp4["descriptions"] if r["description_id"] in ids and r["cluster_id"]]
    a=rows[0];b=next(r for r in rows if r["cluster_id"]==a["cluster_id"] and r["description_id"]!=a["description_id"])
    return {"events":[dict(event_id=uid("unit-merge"),kind="MERGE",source=b["description_id"],target=a["description_id"],at="2026-12-04T01:10:00Z",reversed_at="2026-12-04T01:20:00Z",evidence_type="SCENARIO")],"trial_merges":[]}


def test_snapshot_self_future_and_scope_exclusions(cp4):
    from snapshot_protocol import snapshot_cases
    cases=snapshot_cases(cp4,make_split(cp4),{"events":[]})
    for case in cases:
        ids={c["report_id"] for c in case["request"]["candidates"]}
        assert case["query_id"] not in ids
        assert all(aware(c["created_at"])<=aware(case["request"]["query_time"]) for c in case["request"]["candidates"])
        assert any(r["reason"]=="SELF_MATCH" for r in case["excluded"])
    assert any(r["reason"]=="FUTURE_CANDIDATE" for c in cases for r in c["excluded"])


def test_snapshot_merge_reverse_preserves_text_and_mapping(cp4):
    from snapshot_protocol import snapshot_cases
    from workflow import uid
    before=deepcopy(cp4)
    events=cp4_events(cp4);edge=events["events"][0]
    cases=snapshot_cases(cp4,make_split(cp4),events)
    active=[c for c in cases if edge["event_id"] in c["active_merge_ids"] and edge["source"] in c["source_mapping"]]
    after=[c for c in cases if aware(c["request"]["query_time"])>=aware(edge["reversed_at"]) and edge["source"] in c["source_mapping"]]
    assert active and after
    assert all(c["source_mapping"][edge["source"]]["effective_issue_id"]==uid("effective-issue/"+edge["target"]) for c in active)
    assert all(c["source_mapping"][edge["source"]]["effective_issue_id"]==uid("effective-issue/"+edge["source"]) for c in after)
    assert cp4==before


def test_snapshot_closed_semantic_match_is_excluded_not_negative(cp4):
    from snapshot_protocol import snapshot_cases
    events=cp4_events(cp4);edge=events["events"][0]
    events["events"]=[dict(event_id="unit-close",kind="STATUS",report=edge["target"],status="CLOSED",at="2026-12-04T01:10:00Z",evidence_type="SCENARIO")]
    cases=snapshot_cases(cp4,make_split(cp4),events)
    closed=[r for c in cases for r in c["excluded"] if r["reason"]=="CLOSED_EFFECTIVE_ISSUE"]
    assert any(r["semantic_relation"]=="DUPLICATE" for r in closed)
    assert all(r["report_id"] not in {x["report_id"] for x in c["request"]["candidates"]} for c in cases for r in c["excluded"])


def test_snapshot_reopen_restores_same_episode(cp4):
    from snapshot_protocol import snapshot_cases
    edge=cp4_events(cp4)["events"][0]
    events={"events":[dict(event_id="close",kind="STATUS",report=edge["target"],status="CLOSED",at="2026-12-04T01:10:00Z",evidence_type="SCENARIO"),dict(event_id="reopen",kind="STATUS",report=edge["target"],status="TRIAGED",at="2026-12-04T01:20:00Z",evidence_type="SCENARIO")]}
    cases=snapshot_cases(cp4,make_split(cp4),events)
    assert any(aware(c["request"]["query_time"])>=aware("2026-12-04T01:20:00Z") and edge["target"] in c["source_mapping"] for c in cases)


@pytest.mark.parametrize("mutation,match",[
    (lambda e:e["events"][0].update(target=e["events"][0]["source"]),"Self merge"),
    (lambda e:e["events"][0].update(at="2020-01-01T00:00:00Z"),"predates"),
    (lambda e:e["events"][0].update(reversed_at="2026-12-04T01:00:00Z"),"Reverse"),
])
def test_invalid_event_snapshots_rejected(cp4,mutation,match):
    from snapshot_protocol import validate_events
    events=cp4_events(cp4);mutation(events)
    with pytest.raises(ValueError,match=match): validate_events(cp4,make_split(cp4),events)


def test_cp4_metric_denominators_and_uncertain(cp4,monkeypatch):
    import snapshot_protocol as protocol
    case={"query_id":"unit", "eligible_positive_issue_ids":["a","b"],"relations":{"a":"DUPLICATE","b":"DUPLICATE","c":"NON_DUPLICATE","d":"UNCERTAIN"},"request":{"candidates":[]},"excluded":[],"snapshot_sha256":"unit"}
    monkeypatch.setattr(protocol,"ranking_scores",lambda *args:(["c","a","d","b"],dict(a=.7,b=.6,c=.8,d=.65)))
    result=protocol.evaluate_snapshots([case],"unit",None,{})
    assert result["recall_at_3"]==.5 and result["recall_at_5"]==1 and result["mrr_at_5"]==.5
    assert result["scenario_precision_at_threshold"]==pytest.approx(2/3) and result["uncertain_selected"]==1
    assert result["human_precision"] is None
    case["eligible_positive_issue_ids"]=[];case["relations"]={}
    monkeypatch.setattr(protocol,"ranking_scores",lambda *args:([],{}))
    result=protocol.evaluate_snapshots([case],"unit",None,{})
    assert result["unassessable_queries"]==1 and result["recall_at_5"] is None


def test_incorrect_merge_rate_counts_only_confirmed_incorrect_reversals():
    from snapshot_protocol import incorrect_merge_rate
    base=dict(merged_at="2026-12-01T00:00:00Z",reversed_at="2026-12-02T00:00:00Z",reversal_reason="unit reason")
    rows=[dict(base,merge_id="one",confirmed_incorrect=True,confirmed_by="UNIT_REVIEWER",confirmation_evidence="software fixture only"),dict(base,merge_id="two",confirmed_incorrect=False),dict(merge_id="three",merged_at=base["merged_at"],confirmed_incorrect=False)]
    assert incorrect_merge_rate(rows)["incorrect_merge_rate"]==pytest.approx(1/3)
    assert incorrect_merge_rate([])["incorrect_merge_rate"] is None
    with pytest.raises(ValueError,match="confirmation"):
        incorrect_merge_rate([dict(base,merge_id="unverified",confirmed_incorrect=True)])
    with pytest.raises(ValueError,match="Duplicate"):
        incorrect_merge_rate(rows+rows)


def test_cp4_public_aggregate_has_no_holdout_answers():
    path=HERE/"results/multisource/metrics.json"
    if not path.exists(): pytest.skip("Run CP4 evaluator to publish aggregate")
    def keys(v):
        if isinstance(v,dict): return set(v)|set().union(*(keys(x) for x in v.values()))
        if isinstance(v,list): return set().union(*(keys(x) for x in v)) if v else set()
        return set()
    assert not keys(load(path)) & {"query_id","description_id","relations","details","eligible_positive_issue_ids","candidate_issue_ids"}



def test_cp4_real_owner_multisource_interface_and_top_five(cp4):
    source=os.environ.get("VASTFIX_AI_SOURCE")
    if not source: pytest.skip("Set VASTFIX_AI_SOURCE to the pinned owner checkout for interface integration")
    if os.environ.get("VASTFIX_OWNER_TEST_CHILD") != "1":
        # Legacy CP1 tests import the main branch's older `app` package. Use an
        # isolated interpreter, matching the evaluator CLI, for the pinned API.
        code = "import json,sys; sys.path.insert(0,sys.argv[1]); from test_independent import test_cp4_real_owner_multisource_interface_and_top_five as check; check(json.load(sys.stdin))"
        subprocess.run([sys.executable, "-B", "-c", code, str(HERE)], input=json.dumps(cp4),
                       text=True, check=True, env={**os.environ, "VASTFIX_OWNER_TEST_CHILD":"1"})
        return
    from snapshot_protocol import snapshot_cases, ranking_scores
    api=runtime(source)
    case=max(snapshot_cases(cp4,make_split(cp4),{"events":[]}),key=lambda c:len(c["request"]["candidates"]))
    assert len(case["request"]["candidates"])>5
    sources=case["request"]["candidates"]
    sources[1]["issue_id"]=sources[0]["issue_id"]
    case["relations"]={c["issue_id"]:"UNCERTAIN" for c in sources}
    class Scorer:
        reason_threshold=.8
        def similarities(self,q,texts): return [.81 if "asset" in t else .7 for t in texts]
        def centroid_similarities(self,q,groups): return [.81 for g in groups]
    for method in ("e5_max","e5_single","e5_centroid","semantic","semantic_location","semantic_time","without_location","without_time"):
        order,scores=ranking_scores(case,method,Scorer(),api)
        assert len(order)==5 and len(set(order))==5
        assert set(order)<=case["relations"].keys() and all(0<=scores[k]<=1 for k in order)


def test_cp4_annotation_assignments_and_pending_review_can_be_imported(cp4,tmp_path):
    prepare(cp4,tmp_path)
    status=annotation_report(cp4,tmp_path)
    assert status["annotation_type"]=="PENDING_INDEPENDENT_ANNOTATION"
    assert status["human_agreement"]["status"]=="NOT_RUN"
    target=cp4["descriptions"][-1]
    revised=verification_update(cp4,[dict(item_id=target["description_id"],human_status="ACCEPT_AS_REALISTIC_SCENARIO")],"UNIT_COORDINATOR","2026-12-11","unit-cp4-reviewed")
    item=next(r for r in revised["descriptions"] if r["description_id"]==target["description_id"])
    assert item["review_origin"]=="CP4_REVIEWED" and target["human_status"]=="PENDING_HUMAN_REVIEW"
    validate(revised,load(HERE/"sources.json"))


def test_cp4_classification_uncertainty_is_separate_from_identity(cp4):
    target=next(r for r in cp4["descriptions"] if r["cluster_id"] is None)
    target.update(category_code="ELECTRICAL")
    assert reference_relation(target,cp4["descriptions"][0])=="UNCERTAIN"
    rows=classification_rows(cp4,make_split(cp4),target["fixed_split"])
    assert next(r for r in rows if r["description_id"]==target["description_id"])["expected_category"]=="ELECTRICAL"
    metrics=classification_metrics(["ELECTRICAL"],[None],["ELECTRICAL","CIVIL","HVAC","PLUMBING"])
    assert metrics["accuracy"]==0 and metrics["abstention_rate"]==1 and metrics["per_category"]["ELECTRICAL"]["recall"]==0



def test_cp4_checksum_normalization_preserves_raw_human_bytes(tmp_path):
    from hashlib import sha256
    normal=tmp_path/"normal.csv";normal.write_bytes(b"field\r\nvalue\r\n")
    raw=tmp_path/"raw/submission.csv";raw.parent.mkdir();raw.write_bytes(normal.read_bytes())
    assert artifact_sha256(normal)==sha256(b"field\nvalue\n").hexdigest()
    assert artifact_sha256(raw)==sha256(raw.read_bytes()).hexdigest()


def test_cp4_does_not_silently_ignore_human_label_argument():
    from types import SimpleNamespace
    from run_evaluation import run_multisource
    with pytest.raises(ValueError, match="new labelled evaluation version"):
        run_multisource(SimpleNamespace(annotation_report=Path("unit-submission.json")), {}, {}, {}, Path("unit"))


def test_cp4_seal_and_tamper_detection(cp4,tmp_path):
    data_path=tmp_path/"dataset.json";dump(data_path,cp4)
    prepare(cp4,tmp_path)
    for command in ("seal","check-artifacts"):
        subprocess.run([sys.executable,"-B",str(HERE/"workflow.py"),command,"--data",str(data_path)],capture_output=True,check=True)
    (tmp_path/"annotations/reviewer-A21-1.csv").write_text("tampered",encoding="utf8")
    result=subprocess.run([sys.executable,"-B",str(HERE/"workflow.py"),"check-artifacts","--data",str(data_path)],capture_output=True,text=True)
    assert result.returncode!=0 and "checksum mismatch" in result.stderr
