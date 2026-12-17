"""Exploratory ranking against AI-proposed fictional references, not human accuracy."""
import argparse
from collections import Counter
import json
from pathlib import Path
from statistics import mean

from build_synthetic_pack import ROOT, write_json
from compare_methods import E5_VERSION, ranking_metrics, runtime_json, tfidf_scores
from evaluate_pilot import payload, uid
from app.ranking import LexicalScorer, location_similarity, rank
from app.schemas import DuplicateResponse


def run(data, challenges, reference, e5_url=None):
    if e5_url and runtime_json(e5_url.rstrip("/") + "/health").get("model_version") != E5_VERSION:
        raise ValueError("Endpoint is not the pinned E5 runtime")
    by_id = {r["report_id"]: r for r in data["reports"]}
    refs = {c["case_id"]: c for c in reference["cases"]}
    def e5_order(req):
        res = DuplicateResponse.model_validate(runtime_json(e5_url.rstrip("/") + "/duplicates", req.model_dump(mode="json")))
        ids = [row.report_id for row in res.suggestions]
        allowed = {row.report_id for row in req.candidates}
        if res.model_version != E5_VERSION or res.request_id != req.request_id or len(ids) > 5 or len(ids) != len(set(ids)) or not set(ids) <= allowed or any(res.suggestions[i].score < res.suggestions[i+1].score for i in range(len(ids)-1)):
            raise ValueError("E5 response violates contract")
        return ids
    metrics, outputs, errors = {}, [], []
    for case in data["cases"]:
        req = payload(data, case, "2026-12-01T12:00:00+07:00")
        report_ids = [c.report_id for c in req.candidates]
        relevant = {uid(r["candidate_id"]) for r in refs[case["case_id"]]["relationships"] if r["label"] == "DUPLICATE"}
        spatial = {c.report_id: (location_similarity(req.query.location, c.location)[0], c.category_code == req.query.proposed_category_code) for c in req.candidates}
        tfidf = tfidf_scores(req.query.description, [c.description for c in req.candidates])
        orders = {"location-category": sorted(report_ids, key=lambda rid: (-spatial[rid][0], -int(spatial[rid][1]), rid))[:5],
                  "tfidf": [rid for _, rid in sorted(zip(tfidf, report_ids), key=lambda r: (-r[0], r[1]))][:5],
                  "baseline-v1": [s.report_id for s in rank(req, LexicalScorer(), 0.35)]}
        if e5_url:
            orders[E5_VERSION] = e5_order(req)
        decoded = {uid(rid): rid for rid in case["candidate_ids"]}
        for method, order in orders.items():
            metrics.setdefault(method, []).append(ranking_metrics(order, relevant))
            if order and order[0] not in relevant:
                rid = decoded[order[0]]
                errors.append({"method": method, "case_id": case["case_id"], "query": by_id[case["query_id"]]["description"],
                               "wrong_top1": by_id[rid]["description"], "candidate_report_id": rid,
                               "proposed_reference": next(r["reason"] for r in refs[case["case_id"]]["relationships"] if r["candidate_id"] == rid)})
        outputs.append({"case_id": case["case_id"], "candidate_count": len(report_ids), "orders": {m: [decoded[i] for i in order] for m, order in orders.items()}})
    summary = {m: {"queries": len(v), "recall_at_3": round(mean(r[0] for r in v), 4),
                    "recall_at_5": round(mean(r[1] for r in v), 4), "mrr": round(mean(r[2] for r in v), 4)} for m, v in metrics.items()}
    uncertain_outputs = []
    for challenge in challenges:
        query = challenge["query"]
        temp = dict(data, clusters=[*data["clusters"], {"cluster_id": "UNKNOWN_QUERY", "location": query["location"]}],
                    reports=[*data["reports"], dict(query, cluster_id="UNKNOWN_QUERY")])
        case = {"case_id": challenge["case_id"], "query_id": query["report_id"], "candidate_ids": challenge["candidate_ids"]}
        req = payload(temp, case, "2026-12-01T12:00:00+07:00")
        orders = {"baseline-v1": [row.report_id for row in rank(req, LexicalScorer(), 0.35)]}
        if e5_url:
            orders[E5_VERSION] = e5_order(req)
        decoded = {uid(rid): rid for rid in challenge["candidate_ids"]}
        labels = {row["candidate_id"]: row for row in refs[challenge["case_id"]]["relationships"]}
        uncertain_outputs.append({"query": query["description"], "case_id": challenge["case_id"],
            "note": "Suggestions are not merge decisions; uncertainty is not a negative label.",
            "outputs": {method: [{"report_id": decoded[rid], "description": by_id[decoded[rid]]["description"],
                                  "ai_proposed_relationship": labels[decoded[rid]]["label"], "reference_reason": labels[decoded[rid]]["reason"]} for rid in order] for method, order in orders.items()}})
    counts = Counter(r["label"] for c in reference["cases"] for r in c["relationships"])
    return {"status": "COMPLETED_SYNTHETIC_EXERCISE", "label_source": reference["label_origin"],
            "human_reviewed_cases": 0, "observed_records": 0, "clusters": len(data["clusters"]), "reports": len(data["reports"]),
            "ranking_queries": len(data["cases"]), "candidate_policy": "Six deliberately selected candidates per query: two matching descriptions and four hard/other negatives; not full-database retrieval.",
            "reference_pair_counts": dict(counts), "ranking": summary, "top1_errors": errors, "case_outputs": outputs,
            "uncertain_challenges": len(challenges), "uncertain_outputs": uncertain_outputs, "uncertain_policy": "Excluded from positive/negative ranking metrics; reference only proposes what information is missing.",
            "e5": "NOT_RUN" if not e5_url else E5_VERSION, "threshold": 0.35,
            "limits": ["AI-authored, hand-designed exercise; no independent human ground truth or observed campus faults.",
                       "Small selected candidate sets and development examples; do not compare directly with prior datasets or claim field accuracy.",
                       "Six-candidate Recall@5 can be optimistic. No human holdout or threshold tuning performed.",
                       "Scenario repair dates are fictional; missing timestamps use a fixed reference, not claimed observations."]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--e5-url")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--exercise-dir", type=Path, required=True)
    args = parser.parse_args()
    out = args.exercise_dir
    load = lambda name: json.loads((out / name).read_text(encoding="utf-8"))
    result = run(load("dataset-unlabelled.json"), load("challenges-unlabelled.json"), load("ai-reference-DO-NOT-SEND-BEFORE-REVIEW.json"), args.e5_url)
    write_json(args.output, result)
    print(json.dumps({"label_source": result["label_source"], "human_reviewed_cases": 0, "ranking": result["ranking"], "top1_error_count": len(result["top1_errors"])}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
