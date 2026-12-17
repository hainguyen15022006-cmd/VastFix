from evaluate_classifier import evaluate
from evaluate_multisource import run
from app.ranking import LexicalScorer
from test_contract import payload
import pytest
from tune_classifier import tune


def test_abstention_is_false_negative():
    rows = [dict(request=dict(description="unrelated", allowed_categories=[
        dict(code="E", name_vi="Điện", name_en="Electrical")]), expected_category="E")]
    result = evaluate(rows, LexicalScorer(), 0.85, 0.08)
    assert result["macro_f1"] == 0
    assert result["coverage"] == 0
    assert result["confusion"][0]["predicted"] is None


def test_comparison_uses_issue_ids(payload):
    result = run([dict(request=payload, positive_issue_ids=[payload["candidates"][1]["issue_id"]])], LexicalScorer())
    assert all(method["n"] == 1 and method["recall_at_5"] == 1 for method in result.values())


def test_tuning_rejects_test_split():
    with pytest.raises(ValueError, match="dev"):
        tune([dict(split="test", cluster_id="one")], LexicalScorer(), {})


def test_negative_query_is_in_precision_denominator(payload):
    result = run([dict(request=payload, positive_issue_ids=[])], LexicalScorer(), threshold=0)
    assert result["model_multisource"]["precision_at_threshold"] == 0
    assert result["model_multisource"]["n"] == 0
    assert result["model_multisource"]["negative_queries_with_suggestions"] == 1
