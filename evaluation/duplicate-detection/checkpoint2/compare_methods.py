"""So sánh baseline CP1 và TF-IDF trên đúng candidate lists của snapshot review."""

import argparse
import json
import math
import os
import re
import sys
import unicodedata
from urllib.request import Request, urlopen
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent
CP1 = HERE.parent
AI_SERVICE = HERE.parents[2] / "ai-service"
sys.path.insert(0, str(AI_SERVICE))
sys.path.insert(0, str(CP1))

from app.ranking import LexicalScorer, location_similarity, score_candidates  # noqa: E402
from evaluate import request, validate  # noqa: E402

DEFAULT_DATA = CP1 / "dataset.ai-reviewed.json"
DEFAULT_OUTPUT = HERE / "results" / "baseline-comparison-ai-reviewed.json"
THRESHOLD = 0.35
E5_VERSION = "multilingual-e5-small-q8-v1"
E5_COMMIT = "7e3dbc5e342a8da664e8c64296748f4ff4483959"


def runtime_json(url, payload=None):
    body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    request_obj = Request(url, data=body, headers={"Content-Type": "application/json"} if body else {})
    with urlopen(request_obj, timeout=15) as response:
        return json.loads(response.read().decode("utf-8"))


def tokens(text):
    folded = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    plain = "".join(ch for ch in folded if not unicodedata.combining(ch))
    return re.findall(r"[^\W_]+(?:[-/][^\W_]+)*", plain)


def tfidf_scores(query, descriptions):
    documents = [tokens(query)] + [tokens(value) for value in descriptions]
    n_docs = len(documents)
    df = Counter(token for document in documents for token in set(document))
    vectors = []
    for document in documents:
        frequencies = Counter(document)
        vector = {term: (1 + math.log(count)) * (math.log((1 + n_docs) / (1 + df[term])) + 1)
                  for term, count in frequencies.items()}
        norm = math.sqrt(sum(value * value for value in vector.values()))
        vectors.append({term: value / norm for term, value in vector.items()} if norm else {})
    query_vector = vectors[0]
    return [sum(weight * vector.get(term, 0.0) for term, weight in query_vector.items())
            for vector in vectors[1:]]


def ranking_metrics(order, relevant):
    rank = next((i for i, report_id in enumerate(order, 1) if report_id in relevant), None)
    return (len(set(order[:3]) & relevant) / len(relevant),
            len(set(order[:5]) & relevant) / len(relevant),
            1 / rank if rank else 0)


def run(data, data_bytes, run_api=True, e5_url=None):
    by_id = validate(data)
    methods = defaultdict(list)
    language_metrics = defaultdict(list)
    errors = defaultdict(list)
    case_counts = Counter()
    eligible_candidate_total = 0
    eligible_candidate_total_all_cases = 0
    positive_label_cases = 0
    positive_cases_without_eligible_relevant = 0
    relevant_candidates_filtered_out = 0
    top5_empty = 0
    api_cases = 0
    api_empty = 0
    api_contract_errors = []
    api_case_outputs = []
    e5_values = []
    e5_case_outputs = []
    e5_empty = 0
    e5_negative_suggestions = 0
    e5_contract_errors = []
    e5_version = None
    if e5_url:
        health = runtime_json(e5_url.rstrip("/") + "/health")
        e5_version = health.get("model_version")
        if e5_version != E5_VERSION:
            raise RuntimeError(f"Expected {E5_VERSION}, runtime reports {e5_version!r}.")
    api_client = None
    if run_api:
        os.environ["VASTFIX_AI_RUNTIME"] = "baseline"
        os.environ.pop("VASTFIX_EMBEDDING_DIR", None)
        os.environ["VASTFIX_DUPLICATE_MIN_SCORE"] = str(THRESHOLD)
        from fastapi.testclient import TestClient
        from app.main import app
        api_client = TestClient(app)
        api_client.__enter__()
    lexical = LexicalScorer()
    try:
        for case in data["cases"]:
            if case["review_status"] == "UNCERTAIN":
                continue
            req = request(case, by_id, eligible_only=True)
            candidates = req.candidates
            report_ids = [candidate.report_id for candidate in candidates]
            expected_relevant = set(case["expected_relevant_ids"])
            relevant = expected_relevant & set(report_ids)
            case_counts["all_reviewed"] += 1
            case_counts["empty_candidate_list"] += not candidates
            case_counts["cases_with_candidates"] += bool(candidates)
            eligible_candidate_total_all_cases += len(candidates)
            positive_label_cases += bool(expected_relevant)
            relevant_candidates_filtered_out += len(expected_relevant - set(report_ids))
            if expected_relevant and not relevant:
                positive_cases_without_eligible_relevant += 1
            if relevant:
                case_counts["positive_queries"] += 1
                eligible_candidate_total += len(candidates)
                location_scores = []
                category_scores = []
                for candidate in candidates:
                    location_scores.append(location_similarity(req.query.location, candidate.location)[0])
                    category_scores.append(req.query.proposed_category_code == candidate.category_code
                                           and req.query.proposed_category_code is not None)
                tfidf = tfidf_scores(req.query.description, [candidate.description for candidate in candidates])
                scored = {
                    "location-category": sorted(report_ids, key=lambda item: (
                        -location_scores[report_ids.index(item)], -int(category_scores[report_ids.index(item)]), item.lower())),
                    "tfidf": [item for _, item in sorted(zip(tfidf, report_ids), key=lambda pair: (-pair[0], pair[1].lower()))],
                    "baseline-v1": [item.report_id for item in score_candidates(req, lexical, min_score=0)],
                }
                q_lang = by_id[case["query_id"]]["language"]
                relevant_langs = {by_id[item]["language"] for item in relevant}
                pair_group = q_lang + "-" + next(iter(relevant_langs)) if len(relevant_langs) == 1 else "mixed"
                for method, order in scored.items():
                    metric = ranking_metrics(order, relevant)
                    methods[method].append(metric)
                    language_metrics[(method, pair_group)].append(metric)
                    if order and order[0] not in relevant:
                        errors[method].append({"case_id": case["case_id"], "top1_report_id": order[0],
                                               "relevant_report_ids": sorted(relevant)})
                    top5_empty += not order[:5]
            if e5_url:
                response = runtime_json(e5_url.rstrip("/") + "/duplicates", req.model_dump(mode="json"))
                suggestions = response.get("suggestions", [])
                ids = [row.get("report_id") for row in suggestions]
                if (response.get("model_version") != E5_VERSION
                    or response.get("request_id") != str(req.request_id)
                    or len(ids) > 5 or len(ids) != len(set(ids)) or not set(ids) <= set(report_ids)
                    or any(not 0 <= row.get("score", -1) <= 1 for row in suggestions)
                    or any(suggestions[i]["score"] < suggestions[i + 1]["score"] for i in range(len(suggestions) - 1))):
                    e5_contract_errors.append(f"{case['case_id']}: response invariant")
                e5_empty += not suggestions
                positive = bool(relevant)
                if positive:
                    e5_values.append(ranking_metrics(ids, relevant))
                elif suggestions:
                    e5_negative_suggestions += 1
                e5_case_outputs.append({"case_id": case["case_id"], "query_id": case["query_id"],
                    "positive_query": positive, "suggestions": [
                        {"report_id": row.get("report_id"), "score": row.get("score"), "rank": index + 1}
                        for index, row in enumerate(suggestions)]})
            if api_client:
                response = api_client.post("/duplicates", json=req.model_dump(mode="json"))
                api_cases += 1
                if response.status_code != 200:
                    api_contract_errors.append(f"{case['case_id']}: HTTP {response.status_code}")
                    continue
                result = response.json()
                suggestions = result.get("suggestions", [])
                api_empty += not suggestions
                actual_ids = [row.get("report_id") for row in suggestions]
                api_case_outputs.append({
                    "case_id": case["case_id"], "query_id": case["query_id"],
                    "positive_query": bool(relevant),
                    "suggestions": [{"report_id": row.get("report_id"), "score": row.get("score"),
                                     "rank": index + 1}
                                    for index, row in enumerate(suggestions)],
                })
                if (result.get("request_id") != str(req.request_id) or len(actual_ids) > 5
                    or len(actual_ids) != len(set(actual_ids)) or not set(actual_ids) <= set(report_ids)
                    or any(not 0 <= item.get("score", -1) <= 1 for item in suggestions)
                    or any(suggestions[i]["score"] < suggestions[i + 1]["score"]
                           for i in range(len(suggestions) - 1))):
                    api_contract_errors.append(f"{case['case_id']}: response invariant")
    finally:
        if api_client:
            api_client.__exit__(None, None, None)

    def summarize(values):
        if not values:
            return {"queries": 0, "recall_at_3": None, "recall_at_5": None, "mrr": None}
        return {"queries": len(values), "recall_at_3": round(mean(row[0] for row in values), 3),
                "recall_at_5": round(mean(row[1] for row in values), 3), "mrr": round(mean(row[2] for row in values), 3)}

    return {
        "run_status": "COMPLETED", "dataset": "../dataset.ai-reviewed.json",
        "dataset_sha256_lf": sha256(data_bytes.replace(b"\r\n", b"\n")).hexdigest(),
        "dataset_git_blob": "3210072f29c351c33c24ccf456f044ac0d436abf",
        "python_version": sys.version.split()[0],
        "evaluator_sha256": sha256(Path(__file__).read_bytes()).hexdigest(),
        "ranking_source_sha256": sha256((AI_SERVICE / "app" / "ranking.py").read_bytes()).hexdigest(),
        "candidate_filter_source_sha256": sha256((CP1 / "evaluate.py").read_bytes()).hexdigest(),
        "method_configuration": {
            "candidate_filter": "evaluation/duplicate-detection/evaluate.py::candidate_eligible",
            "location_category_tie_break": "location similarity, category equality, report UUID",
            "tfidf": "NFKD + casefold + strip diacritics/map đ→d; log TF; smooth IDF; cosine; report UUID tie break",
            "baseline": "ai-service/app/ranking.py::baseline-v1",
            "api_threshold": THRESHOLD, "candidate_limit": 5,
            "cluster_split_applied_to_full_snapshot_metrics": False,
        },
        "label_status": {"AI_REVIEWED": 14, "UNCERTAIN": 8, "HUMAN_REVIEWED": 0},
        "evaluation_kind": "exploratory development-set comparison; not a cluster-held-out human evaluation",
        "split": "not applied to these legacy CP1 full-snapshot metrics; see splits/cp1-fixture-manifest.json",
        "threshold": THRESHOLD, "threshold_note": "existing API default; not tuned on a human-labeled tuning split",
        "positive_queries": case_counts["positive_queries"],
        "positive_label_cases_before_candidate_filter": positive_label_cases,
        "positive_cases_without_eligible_relevant_candidate": positive_cases_without_eligible_relevant,
        "relevant_candidates_filtered_by_eligibility": relevant_candidates_filtered_out,
        "all_reviewed_cases": case_counts["all_reviewed"],
        "cases_with_candidates_after_eligibility": case_counts["cases_with_candidates"],
        "eligible_candidate_count_all_reviewed_cases": eligible_candidate_total_all_cases,
        "eligible_candidates_across_positive_queries": eligible_candidate_total,
        "cases_without_candidates_after_eligibility": case_counts["empty_candidate_list"],
        "ranking": {method: summarize(values) for method, values in methods.items()},
        "language_breakdown": {f"{method}/{group}": summarize(values)
                               for (method, group), values in language_metrics.items()},
        "top1_errors": dict(errors),
        "api_baseline": {"model_version": "baseline-v1", "threshold": THRESHOLD,
                         "cases": api_cases, "cases_without_suggestions": api_empty,
                         "negative_only_cases_with_suggestions": sum(
                             not row["positive_query"] and bool(row["suggestions"]) for row in api_case_outputs),
                         "case_outputs": api_case_outputs,
                         "contract_errors": api_contract_errors} if run_api else {"status": "NOT_RUN"},
        "e5_runtime": ({"status": "COMPLETED", "model_version": e5_version,
                        "runtime_commit": E5_COMMIT, "runtime_url": e5_url,
                        "threshold_expected": THRESHOLD, "candidate_limit": 5,
                        "threshold_note": "The runtime /health contract does not expose threshold; start it with VASTFIX_DUPLICATE_MIN_SCORE=0.35.",
                        "positive_query_metrics": summarize(e5_values),
                        "cases": len(e5_case_outputs), "cases_without_suggestions": e5_empty,
                        "negative_only_cases_with_suggestions": e5_negative_suggestions,
                        "case_outputs": e5_case_outputs, "contract_errors": e5_contract_errors}
                       if e5_url else {"status": "NOT_RUN",
                        "reason": "No local E5 runtime URL supplied; model weights and embedding dependencies are absent.",
                        "expected_model_version": E5_VERSION, "runtime_commit": E5_COMMIT}),
        "precision_at_threshold": {"status": "NOT_REPORTED", "reason": "No independent human-reviewed labels."},
        "e5_owner_reference": {"status": "OWNER_REPORTED_NOT_RERUN_IN_THIS_WORKSPACE",
                               "commit": E5_COMMIT,
                               "result_path": "results/e5-owner-reference.json"},
    }


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--skip-api", action="store_true")
    parser.add_argument("--e5-url", help="Optional URL for the E5 runtime from feat/cp2-ai-runtime, e.g. http://127.0.0.1:8000")
    args = parser.parse_args()
    raw = args.data.read_bytes()
    data = json.loads(raw.decode("utf-8"))
    result = run(data, raw, not args.skip_api, args.e5_url)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
