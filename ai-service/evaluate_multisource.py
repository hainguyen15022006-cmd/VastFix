"""Compare authorized issue snapshots using the existing CP2 TF-IDF evaluator."""
import argparse
import hashlib
import json
import sys
from pathlib import Path
from statistics import mean

from app.multisource import rank_issues
from app.ranking import LexicalScorer, location_similarity
from app.schemas import MultiSourceRequest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "evaluation/duplicate-detection/checkpoint2"))
from compare_methods import tfidf_scores, ranking_metrics


def order_sources(request, scores):
    best = {}
    for candidate, score in zip(request.candidates, scores, strict=True):
        key = candidate.issue_id.lower()
        best[key] = max(best.get(key, 0), score)
    return sorted(best, key=lambda key: (-best[key], key))[:5]


def run(rows, scorer, threshold=0.35):
    names = ["location_category", "tfidf", "model_multisource", "model_single_source", "without_location", "without_time"]
    if hasattr(scorer, "centroid_similarities"):
        names.append("centroid_multisource")
    results = {name: [] for name in names}
    selected = []
    for row in rows:
        request = MultiSourceRequest.model_validate(row["request"])
        positives = {value.lower() for value in row["positive_issue_ids"]}
        eligible = {candidate.issue_id.lower() for candidate in request.candidates}
        if not positives <= eligible:
            raise ValueError("Positive issues must be eligible")
        location_scores = [0.8 * location_similarity(request.query.location, candidate.location)[0]
                           + 0.2 * (request.query.proposed_category_code is not None and
                                    request.query.proposed_category_code == candidate.category_code)
                           for candidate in request.candidates]
        text_scores = tfidf_scores(request.query.description, [candidate.description for candidate in request.candidates])
        orders = dict(location_category=order_sources(request, location_scores), tfidf=order_sources(request, text_scores))
        full = request.model_copy(update={"limit": 5})
        orders["model_multisource"] = [item.issue_id.lower() for item in rank_issues(full, scorer, 0)]
        threshold_order = [item.issue_id.lower() for item in rank_issues(full, scorer, threshold)]
        selected.append((len(set(threshold_order) & positives), len(threshold_order), bool(positives)))
        orders["without_location"] = [item.issue_id.lower() for item in rank_issues(full, scorer, 0, use_location=False)]
        orders["without_time"] = [item.issue_id.lower() for item in rank_issues(full, scorer, 0, use_time=False)]
        if "centroid_multisource" in names:
            groups = {}
            for candidate in request.candidates:
                groups.setdefault(candidate.issue_id.lower(), []).append(candidate.description)
            ids = sorted(groups)
            scores = scorer.centroid_similarities(request.query.description, [groups[key] for key in ids])
            by_issue = dict(zip(ids, scores, strict=True))
            class CentroidScorer:
                reason_threshold = scorer.reason_threshold

                def similarities(self, query, descriptions):
                    return [by_issue[candidate.issue_id.lower()] for candidate in request.candidates]
            orders["centroid_multisource"] = [item.issue_id.lower() for item in rank_issues(full, CentroidScorer(), 0)]
        first = {}
        for candidate in sorted(request.candidates, key=lambda item: (item.created_at, item.report_id.lower())):
            first.setdefault(candidate.issue_id.lower(), candidate)
        single = full.model_copy(update={"candidates": list(first.values())})
        orders["model_single_source"] = [item.issue_id.lower() for item in rank_issues(single, scorer, 0)]
        for name, order in orders.items():
            if positives:
                results[name].append(ranking_metrics(order, positives))
    summary = {name: dict(n=len(values), recall_at_3=mean(v[0] for v in values) if values else None,
                       recall_at_5=mean(v[1] for v in values) if values else None,
                       mrr_at_5=mean(v[2] for v in values) if values else None)
            for name, values in results.items()}
    count = sum(item[1] for item in selected)
    summary["model_multisource"].update(threshold=threshold, selected=count,
        precision_at_threshold=sum(item[0] for item in selected)/count if count else None,
        negative_queries=sum(not item[2] for item in selected),
        negative_queries_with_suggestions=sum(not item[2] and item[1] > 0 for item in selected))
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--model-dir", type=Path)
    args = parser.parse_args()
    scorer = LexicalScorer()
    if args.model_dir:
        from app.embedding import E5Scorer
        scorer = E5Scorer(args.model_dir)
    raw = args.dataset.read_bytes()
    rows = json.loads(raw)
    print(json.dumps(dict(dataset_sha256=hashlib.sha256(raw).hexdigest(), model_version=scorer.version,
                          overall=run(rows, scorer),
                          languages={language: run([r for r in rows if r["language"] == language], scorer)
                                     for language in sorted({r["language"] for r in rows})}), indent=2))
