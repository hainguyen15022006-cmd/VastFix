"""Evaluate independently labeled pilot; keep empty/incomplete pilot explicitly pending."""
import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
from statistics import mean
import sys
from uuid import NAMESPACE_URL, uuid5

from compare_methods import AI_SERVICE, E5_VERSION, ranking_metrics, runtime_json, tfidf_scores
from pilot_workflow import HERE, dump, workflow
from prepare_splits import prepare

sys.path.insert(0, str(AI_SERVICE))
from app.ranking import LexicalScorer, location_similarity, rank  # noqa: E402
from app.schemas import DuplicateRequest, DuplicateResponse  # noqa: E402


def uid(value):
    return str(uuid5(NAMESPACE_URL, "vastfix/pilot/" + value))


def payload(data, case, reference_time):
    reports = {r["report_id"]: r for r in data["reports"]}
    clusters = {c["cluster_id"]: c for c in data["clusters"]}
    def location(report):
        loc = clusters[report["cluster_id"]]["location"]
        if loc["kind"] == "OUTDOOR":
            return {"kind": "OUTDOOR", "detail": loc["detail"]}
        # IDs encode actual location, never incident clusters, labels or reviewer identities.
        return {"kind": "INDOOR", "building_id": uid("building/" + str(loc["building"])),
                "floor_id": uid("floor/" + str(loc["building"]) + "/" + str(loc["floor"])),
                "area_id": uid("area/" + str(loc["building"]) + "/" + str(loc["floor"]) + "/" + str(loc["area"])), "detail": loc["detail"]}
    query = reports[case["query_id"]]
    return DuplicateRequest.model_validate({"request_id": uid(case["case_id"]), "query_time": reference_time,
        "query": {"description": query["description"], "proposed_category_code": query["category_code"], "location": location(query)},
        "candidates": [{"report_id": uid(rid), "issue_id": uid("issue/" + rid), "description": reports[rid]["description"],
                        "category_code": reports[rid]["category_code"], "location": location(reports[rid]),
                        "created_at": reports[rid].get("created_at") or reference_time} for rid in case["candidate_ids"]], "limit": 5})


def evaluate(data, checked, split="evaluation", e5_url=None, reference_time="2026-11-23T12:00:00+07:00"):
    result = {"status": "NOT_RUN", "clusters": len(data["clusters"]), "reports": len(data["reports"]), "cases": len(data["cases"]),
              "metrics": None, "readiness": checked["readiness"], "errors": checked["errors"],
              "reason": "Waiting for verified contributions and complete independent labels/adjudication."}
    if checked["readiness"] != "READY_FOR_EVALUATION":
        return result
    manifest = prepare(data)
    by_case = {c["case_id"]: c for c in manifest["cases"] if c["split"] == split}
    values, outputs = {}, []
    if e5_url and runtime_json(e5_url.rstrip("/") + "/health").get("model_version") != E5_VERSION:
        raise ValueError("E5 endpoint reports the wrong runtime")
    for original in data["cases"]:
        if original["case_id"] not in by_case or original["label_status"] == "UNCERTAIN":
            continue
        case = dict(original, candidate_ids=by_case[original["case_id"]]["candidate_ids"])
        # Unknown relationships are excluded, never converted to negatives.
        relationships = {r["candidate_id"]: r["label"] for r in original["expected_relationships"]}
        case["candidate_ids"] = [c for c in case["candidate_ids"] if relationships[c] != "UNCERTAIN"]
        if any(v == "DUPLICATE" for v in relationships.values()) and not any(relationships[c] == "DUPLICATE" for c in case["candidate_ids"]):
            continue  # A lost positive after splitting is not a negative query.
        req = payload(data, case, reference_time)
        relevant = {uid(c) for c in case["candidate_ids"] if relationships[c] == "DUPLICATE"}
        ids = [c.report_id for c in req.candidates]
        spatial = {c.report_id: (location_similarity(req.query.location, c.location)[0], c.category_code == req.query.proposed_category_code) for c in req.candidates}
        tfidf = tfidf_scores(req.query.description, [c.description for c in req.candidates])
        orders = {"location-category": sorted(ids, key=lambda i: (-spatial[i][0], -int(spatial[i][1]), i))[:5],
                  "tfidf": [i for _, i in sorted(zip(tfidf, ids), key=lambda row: (-row[0], row[1]))][:5],
                  "baseline-v1": [s.report_id for s in rank(req, LexicalScorer(), 0.35)]}
        if e5_url:
            response = DuplicateResponse.model_validate(runtime_json(e5_url.rstrip("/") + "/duplicates", req.model_dump(mode="json")))
            order = [s.report_id for s in response.suggestions]
            if response.model_version != E5_VERSION or response.request_id != req.request_id or len(order) > 5 or len(order) != len(set(order)) or not set(order) <= set(ids):
                raise ValueError("E5 response violates candidate/ID/version contract")
            orders[E5_VERSION] = order
        for method, order in orders.items():
            bucket = values.setdefault(method, {"ranking": [], "precision": [], "negative_queries": 0, "negative_with_suggestions": 0})
            if relevant:
                bucket["ranking"].append(ranking_metrics(order, relevant))
            else:
                bucket["negative_queries"] += 1
                bucket["negative_with_suggestions"] += bool(order)
            if order:
                bucket["precision"].append(len(set(order) & relevant) / len(order))
        outputs.append({"case_id": case["case_id"], "candidate_count": len(ids), "relevant_count": len(relevant), "orders": orders})
    metrics = {}
    for method, bucket in values.items():
        ranking = bucket.pop("ranking"); precision = bucket.pop("precision")
        metrics[method] = {"positive_queries": len(ranking), "recall_at_3": mean(r[0] for r in ranking) if ranking else None,
                           "recall_at_5": mean(r[1] for r in ranking) if ranking else None,
                           "mrr": mean(r[2] for r in ranking) if ranking else None,
                           "macro_precision_for_nonempty_suggestions": mean(precision) if precision else None, **bucket}
    result.update(status="COMPLETED", reason=None, metrics=metrics, split=split, outputs=outputs,
                  split_manifest=manifest, warnings=manifest["warnings"], reference_time=reference_time,
                  threshold=0.35, threshold_note="Existing configuration; tune only on tuning clusters, never evaluation.",
                  time_assumption="Missing scenario timestamps use reference_time, not a claimed observation time.",
                  method_note="Location/TF-IDF always rank up to five; baseline/E5 use score threshold 0.35. Interpret precision with this configuration.",
                  quality_acceptance="PRELIMINARY" if manifest["evaluation_sufficient"] else "INSUFFICIENT_SAMPLE",
                  e5_runtime="NOT_RUN" if not e5_url else E5_VERSION)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=HERE / "dataset/pilot.json")
    parser.add_argument("--assignments", type=Path, default=HERE / "labels-raw/assignments.csv")
    parser.add_argument("--labels-dir", type=Path, default=HERE / "labels-raw")
    parser.add_argument("--adjudications", type=Path, default=HERE / "adjudication/adjudication-template.csv")
    parser.add_argument("--output", type=Path, default=HERE / "results/pilot-evaluation.json")
    parser.add_argument("--split", choices=["train", "tuning", "evaluation"], default="evaluation")
    parser.add_argument("--e5-url")
    parser.add_argument("--reference-time", help="Snapshot time; defaults to latest observed timestamp, or a documented fixed scenario reference")
    args = parser.parse_args()
    raw = args.data.read_bytes(); data = json.loads(raw)
    checked = workflow(data, args.assignments, args.labels_dir, args.adjudications)
    known_times = [r["created_at"] for r in data["reports"] if r.get("created_at")]
    latest = max(known_times, key=lambda t: datetime.fromisoformat(t.replace("Z", "+00:00"))) if known_times else "2026-11-23T12:00:00+07:00"
    reference_time = args.reference_time or latest
    parsed = datetime.fromisoformat(reference_time.replace("Z", "+00:00"))
    if parsed.tzinfo is None or (known_times and parsed < datetime.fromisoformat(latest.replace("Z", "+00:00"))):
        parser.error("reference-time must have timezone and cannot precede the pilot snapshot")
    result = evaluate(data, checked, args.split, args.e5_url, reference_time)
    result["dataset_sha256"] = hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
    dump(args.output, result)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
