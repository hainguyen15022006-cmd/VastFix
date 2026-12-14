from copy import deepcopy
from uuid import UUID

from test_contract import client, payload


def test_classification_contract_and_abstention(client):
    categories = [dict(code="ELECTRICAL", name_vi="Điện", name_en="Electrical")]
    for description in ("Điện", "Electrical"):
        result = client.post("/classify", json=dict(description=description, allowed_categories=categories))
        assert result.status_code == 200
        assert result.json()["category_code"] == "ELECTRICAL"
    result = client.post("/classify", json=dict(description="hello", allowed_categories=categories)).json()
    assert result["category_code"] is result["confidence"] is None
    assert client.post("/classify", json=dict(description="Điện", allowed_categories=[])).json()["category_code"] is None
    assert client.post("/classify", json=dict(description="Điện", allowed_categories=categories * 2)).status_code == 422


def test_ambiguous_classification(client):
    categories = [dict(code=code, name_vi="Điện", name_en="Electrical") for code in ("A", "B")]
    result = client.post("/classify", json=dict(description="Điện", allowed_categories=categories)).json()
    assert result["category_code"] is result["confidence"] is None


def test_multisource_deduplicates_issue_and_refreshes_snapshot(client, payload):
    original = payload["candidates"][1]
    payload["candidates"] = [dict(original, report_id=str(UUID(int=i))) for i in range(1, 8)]
    payload["limit"] = 5
    result = client.post("/v2/duplicates", json=payload)
    assert result.status_code == 200
    assert len(result.json()["suggestions"]) == 1
    payload["candidates"][0]["issue_id"] = str(UUID(int=100))
    assert len(client.post("/v2/duplicates", json=payload).json()["suggestions"]) == 2
    payload["candidates"] = []
    assert client.post("/v2/duplicates", json=payload).json()["suggestions"] == []


def test_multisource_rejects_conflicting_sources_and_future(client, payload):
    duplicate = deepcopy(payload["candidates"][0])
    payload["candidates"].append(duplicate)
    assert client.post("/v2/duplicates", json=payload).status_code == 422
    payload["candidates"].pop()
    payload["candidates"][0]["created_at"] = "2099-01-01T00:00:00Z"
    assert client.post("/v2/duplicates", json=payload).status_code == 422


def test_model_unavailable(client, payload):
    client.app.state.scorer = None
    assert client.post("/v2/duplicates", json=payload).status_code == 503
    assert client.post("/classify", json=dict(description="Điện", allowed_categories=[])).status_code == 503


def test_prototypes_follow_allowed_list_and_change_version(client):
    categories = [dict(code="E", name_vi="Điện", name_en="Electrical")]
    request = dict(description="Đèn hành lang không sáng", allowed_categories=categories)
    before = client.post("/classify", json=request).json()
    client.app.state.prototypes = {"E": [request["description"]], "EXCLUDED": [request["description"]]}
    after = client.post("/classify", json=request).json()
    assert after["category_code"] == "E"
    assert before["model_version"] != after["model_version"]


def test_inference_failure_is_service_unavailable(client):
    def fail(*args):
        raise RuntimeError("Inference failure")
    client.app.state.scorer.similarities = fail
    request = dict(description="Điện", allowed_categories=[dict(code="E", name_vi="Điện", name_en="Electrical")])
    assert client.post("/classify", json=request).status_code == 503
