"""Migrate label-integrity assertions from the superseded review snapshot."""
import json
import subprocess
import sys
from copy import deepcopy

import pytest

from evaluate import HERE, evaluate, validate
from reference_fixture import load_fixture, materialize


def source_and_relations():
    return (HERE / "dataset.json").read_bytes(), json.loads((HERE / "reference-relations.json").read_text(encoding="utf-8"))


def test_reference_is_reproducible_and_preserves_original_reports():
    raw, relations = source_and_relations()
    reviewed = materialize(raw, relations)
    assert reviewed == load_fixture() == materialize(raw, relations)
    assert reviewed["reports"] == json.loads(raw)["reports"]
    assert len(relations["cases"]) == 22
    assert sum(len(c["candidate_ids"]) for c in reviewed["cases"]) == 61
    validate(reviewed)


def test_uncertain_relations_are_never_labeled_negative():
    reviewed = load_fixture()
    by_id = validate(reviewed)
    assert {c["case_id"] for c in reviewed["cases"] if c["review_status"] == "UNCERTAIN"} == {"C01", "C06", "C07", "C09", "C13", "C14", "C16", "C20"}
    for c in reviewed["cases"]:
        assert not set(c["expected_uncertain_ids"]) & (set(c["expected_relevant_ids"]) | set(c["expected_negative_ids"]))
    ambiguous = next(c for c in reviewed["cases"] if c["case_id"] == "C16")
    assert not ambiguous["expected_relevant_ids"] and not ambiguous["expected_negative_ids"]
    assert len(ambiguous["expected_uncertain_ids"]) == 2
    result = evaluate(reviewed, by_id, run_api=True)
    assert result["api"]["cases"] == 14 and result["api"]["positive_cases"] == 9
    assert not result["api"]["contract_errors"]


def test_reference_cannot_masquerade_as_human_or_change_source():
    raw, relations = source_and_relations()
    with pytest.raises(AssertionError):
        materialize(raw + b"\n", relations)
    changed = deepcopy(relations)
    changed["label_origin"] = "HUMAN"
    with pytest.raises(AssertionError):
        materialize(raw, changed)
    reviewed = load_fixture()
    next(c for c in reviewed["cases"] if c["review_status"] == "REFERENCE_LABELED")["review_status"] = "HUMAN_REVIEWED"
    with pytest.raises(AssertionError):
        validate(reviewed)


def test_human_only_cli_excludes_reference_decisions(tmp_path):
    data = tmp_path / "regression.json"
    data.write_text(json.dumps(load_fixture()), encoding="utf-8")
    response = subprocess.run([sys.executable, str(HERE / "evaluate.py"), "--data", str(data), "--reviewed-only"], capture_output=True, text=True, check=True)
    result = json.loads(response.stdout)
    assert result["cases"] == 0 and result["ranking"]["baseline-v1"]["mrr"] is None
