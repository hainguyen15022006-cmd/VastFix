"""Load the historical regression relations without duplicating the CP1 dataset.

These imported automated reference decisions are not human annotations. The
current human reference review applies exclusively to the private CP3 dataset.
"""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent


def materialize(raw_source, relations):
    assert relations["label_origin"] == "HISTORICAL_AUTOMATED_REFERENCE_NOT_HUMAN"
    assert sha256(raw_source.replace(b"\r\n", b"\n")).hexdigest() == relations["source_sha256"], "Source fixture changed"
    data = deepcopy(json.loads(raw_source))
    overrides = {c["case_id"]: c for c in relations["cases"]}
    assert len(overrides) == len(relations["cases"])
    assert set(overrides) == {c["case_id"] for c in data["cases"]}
    for case in data["cases"]:
        item = overrides[case["case_id"]]
        for field in ("expected_relevant_ids", "expected_negative_ids", "expected_uncertain_ids"):
            case[field] = item[field]
        sets = [set(case[k]) for k in ("expected_relevant_ids", "expected_negative_ids", "expected_uncertain_ids")]
        assert set.union(*sets) == set(case["candidate_ids"])
        assert not any(sets[i] & sets[j] for i in range(3) for j in range(i + 1, 3))
        case["review_status"] = "UNCERTAIN" if sets[2] else "REFERENCE_LABELED"
        case["reference"] = {"kind": "AUTOMATED_REFERENCE_NOT_HUMAN", "reason": item["reason"],
                             "needed_information": item["needed_information"]}
    return data


def load_fixture(source=None):
    source = Path(source) if source else HERE / "dataset.json"
    return materialize(source.read_bytes(), json.loads((HERE / "reference-relations.json").read_text(encoding="utf-8")))
