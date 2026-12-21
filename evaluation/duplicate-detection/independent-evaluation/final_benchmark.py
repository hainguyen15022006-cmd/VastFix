"""Frozen CP5 configuration comparison on previously exposed CP4 scenarios.

Reuses historical projection and metrics without rewriting any CP4 output.
This is a configuration audit, not a new unseen or independently labelled test.
"""
import argparse
import csv
import io
import math
import statistics
from collections import defaultdict
from copy import deepcopy
from importlib.metadata import version
import json
from pathlib import Path
import platform
import re
import subprocess

from final_review import external_path, quality_inventory, manager_trials, pair_agreement
from run_evaluation import runtime, classification_rows, evaluate_classifier, classifier_scores
from snapshot_protocol import snapshot_cases, evaluate_snapshots
from workflow import HERE, artifact_sha256, aware, digest, dump, load, reference_relation, validate_split

CP5_AI_COMMIT = "6416f67a52f5d02389f7c7dc3e31e2a52e39b63f"
EXPERIMENT = "cp5-config-audit-v7"
METHODS = ("location_only", "location_category", "tfidf", "e5_max")
GROUPS = {"all": (None, None), "vi_vi": ("vi", "vi"), "en_en": ("en", "en"),
          "vi_en": ("vi", "en"), "en_vi": ("en", "vi")}
CATALOG = [{"code": "ELECTRICAL", "name_vi": "Điện", "name_en": "Electrical"},
           {"code": "PLUMBING", "name_vi": "Cấp thoát nước", "name_en": "Plumbing"},
           {"code": "HVAC", "name_vi": "Điều hòa / thông gió", "name_en": "HVAC"},
           {"code": "CIVIL", "name_vi": "Cơ sở vật chất", "name_en": "Facilities / civil"}]

RANKING_KEYS = ("queries", "eligible_positive_queries", "positive_candidates", "candidate_issues",
                "recall_at_3", "recall_at_5", "mrr_at_5", "known_selected", "positive_selected",
                "uncertain_selected", "returned_suggestions", "false_positives",
                "false_negatives_at_threshold", "queries_without_suggestions")


def ranking_csv(metrics, configuration):
    """One serializer for benchmark and presentation tables; never copy old CSVs."""
    if (metrics["experiment_id"] != configuration["experiment_id"] or
            metrics["configuration_sha256"] != digest(configuration) or
            metrics["dataset_sha256"] != configuration["dataset_sha256"]):
        raise ValueError("Experiment/configuration/dataset mismatch")
    stream = io.StringIO(newline="")
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow(["experiment", "protocol", "language", "method", *RANKING_KEYS])
    for protocol, groups in (("structured_location", metrics["duplicates"]),
                             ("compatibility_58", {"all": metrics["compatibility_all"]})):
        for group, methods in groups.items():
            for method, value in methods.items():
                writer.writerow([metrics["experiment_id"], protocol, group, method,
                                 *[value[k] for k in RANKING_KEYS]])
    return stream.getvalue()


def validate_ranking_csv(text, metrics, configuration):
    """Strict row, field, ID and numeric comparison catches stale/copied tables."""
    actual = list(csv.reader(io.StringIO(text, newline="")))
    expected = list(csv.reader(io.StringIO(ranking_csv(metrics, configuration), newline="")))
    if actual != expected:
        raise ValueError("CSV differs from measured JSON or experiment metadata")
    return {"experiment_id": metrics["experiment_id"], "rows": len(actual) - 1,
            "csv_json_consistency": "PASS"}


def classification_diagnostics(rows, threshold, margin):
    """Disjoint rejection reasons; equality passes both gates as in owner code."""
    counts = dict(threshold_only=0, margin_only=0, both=0, accepted=0,
                  missing_or_invalid_input=0, implementation_errors=0)
    scores, margins = [], []
    for row in rows:
        best, gap = row["best_score"], row["margin"]
        ranked = row["ranked_category_scores"]
        if (not math.isfinite(best) or not math.isfinite(gap) or not 0 <= best <= 1 or
                gap < 0 or len(ranked) < 2 or best != ranked[0][0] or
                not math.isclose(gap, ranked[0][0] - ranked[1][0], abs_tol=1e-12)):
            raise ValueError("Invalid classifier diagnostics")
        rejected_score, rejected_margin = best < threshold, gap < margin
        key = "both" if rejected_score and rejected_margin else "threshold_only" if rejected_score else "margin_only" if rejected_margin else "accepted"
        counts[key] += 1
        if (row["predicted"] is None) != (rejected_score or rejected_margin):
            raise ValueError("Classifier gate/prediction mismatch")
        scores.append(best)
        margins.append(gap)

    def distribution(values):
        if not values:
            return None
        ordered = sorted(values)
        def quantile(q):
            index = (len(ordered) - 1) * q
            lo, hi = math.floor(index), math.ceil(index)
            return ordered[lo] + (ordered[hi] - ordered[lo]) * (index - lo)
        return {"min": min(values), "max": max(values), "mean": statistics.fmean(values),
                "p25": quantile(.25), "median": quantile(.5), "p75": quantile(.75), "p95": quantile(.95)}
    return {"n": len(rows), "threshold": threshold, "margin": margin, "rejection_counts": counts,
            "top_one_similarity": distribution(scores), "top_two_margin": distribution(margins),
            "scope": "Validated classification inputs; runtime errors abort the benchmark, never become abstentions"}


def bounded_snapshot(case, data, events, issue_limit=50, source_limit=4):
    """Replay the integrated backend's region order, Issue order and source caps.

Authorization assumes a common campus scope. No database or historical API is
claimed. Synthetic Issue createdAt equals the immutable origin Report time.
"""
    if not 1 <= issue_limit <= 50 or not 1 <= source_limit <= 4:
        raise ValueError("Runtime limits exceeded")
    result = deepcopy(case)
    rows = {r["description_id"]: r for r in data["descriptions"]}
    query = rows[case["query_id"]]
    groups = defaultdict(list)
    at = aware(case["request"]["query_time"])
    active = {e["source"]: e for e in events["events"] if e["kind"] == "MERGE" and aware(e["at"]) <= at and
              (not e.get("reversed_at") or at < aware(e["reversed_at"]))}
    for c in case["request"]["candidates"]:
        groups[c["issue_id"]].append(c)

    def region(c):
        row = rows[c["report_id"]]
        # Missing query location retains CP4 sentinels; not a valid live UI input.
        return 0 if row["area"] == query["area"] and row["floor"] == query["floor"] else 1 if row["floor"] == query["floor"] else 2

    def origin_time(issue):
        source = groups[issue][0]["report_id"]
        target = active[source]["target"] if source in active else source
        return aware(rows[target]["simulated_created_at"])

    # Stable id ascending for tied creation times, as in the backend query.
    order = sorted(groups)
    order.sort(key=origin_time, reverse=True)
    order.sort(key=lambda key: min(region(c) for c in groups[key]))
    chosen = order[:issue_limit]
    selected, cap_excluded = [], []
    for issue in chosen:
        sources = groups[issue]
        def source_order(c):
            e = active.get(c["report_id"])
            return (1, aware(e["at"]), e["event_id"]) if e else (0, aware(c["created_at"]), c["report_id"])
        sources = sorted(sources, key=source_order)
        selected.extend(sources[:source_limit])
        cap_excluded += [{"report_id": c["report_id"], "effective_issue_id": issue,
                          "reason": "SOURCE_LIMIT", "semantic_relation": case["relations"][issue]} for c in sources[source_limit:]]
    cap_excluded += [{"report_id": c["report_id"], "effective_issue_id": issue,
                      "reason": "ISSUE_LIMIT", "semantic_relation": case["relations"][issue]} for issue in order[issue_limit:] for c in groups[issue]]
    result["request"]["candidates"] = selected
    result["relations"] = {}
    for issue in chosen:
        relations = {reference_relation(query, rows[c["report_id"]]) for c in selected if c["issue_id"] == issue}
        result["relations"][issue] = next(iter(relations)) if len(relations) == 1 else "UNCERTAIN"
    result["eligible_positive_issue_ids"] = [k for k, v in result["relations"].items() if v == "DUPLICATE"]
    selected_reports = {c["report_id"] for c in selected}
    result["source_mapping"] = {k: v for k, v in case["source_mapping"].items() if k in selected_reports}
    result["excluded"] += cap_excluded
    result["snapshot_sha256"] = digest(result["request"])
    result["projection"] = "CP5_BOUNDED_HISTORICAL_SCENARIO_REPLAY"
    return result


def add_denominators(metrics):
    details = metrics["details"]
    metrics["returned_suggestions"] = metrics["known_selected"] + metrics["uncertain_selected"]
    metrics["false_positives"] = metrics["known_selected"] - metrics["positive_selected"]
    metrics["false_negatives_at_threshold"] = metrics["positive_candidates"] - metrics["positive_selected"]
    metrics["missed_positive_issues_at_5"] = sum(r["positive_count"] - sum(r["relations"][k] == "DUPLICATE" for k in r["ranking"]) for r in details)
    metrics["precision_fraction"] = {"numerator": metrics["positive_selected"], "denominator": metrics["known_selected"]}
    metrics["ranking_denominators"] = {"macro_query_count": metrics["eligible_positive_queries"],
        "sum_query_recall_at_3": sum(sum(r["relations"][k] == "DUPLICATE" for k in r["ranking"][:3]) / r["positive_count"] for r in details if r["positive_count"]),
        "sum_query_recall_at_5": sum(sum(r["relations"][k] == "DUPLICATE" for k in r["ranking"]) / r["positive_count"] for r in details if r["positive_count"]),
        "sum_reciprocal_ranks_at_5": sum(next((1 / i for i, k in enumerate(r["ranking"], 1) if r["relations"][k] == "DUPLICATE"), 0) for r in details if r["positive_count"])}
    return metrics


def structured_location_cases(cases, data):
    """Exclude incomplete indoor metadata that the live report form cannot send.

    This checks required structure, not membership in a verified live catalog.
    The legacy 58-query protocol remains a separately measured compatibility set.
    """
    rows = {r["description_id"]: r for r in data["descriptions"]}
    usable, excluded_queries = [], []
    for case in cases:
        row = rows[case["query_id"]]
        if any(not row[k] for k in ("building", "floor", "area")):
            excluded_queries.append({"query_id": case["query_id"], "reason": "MISSING_REQUIRED_BACKEND_LOCATION"})
            continue
        current = deepcopy(case)
        removed = [c for c in current["request"]["candidates"] if any(not rows[c["report_id"]][k] for k in ("building", "floor", "area"))]
        bad = {c["report_id"] for c in removed}
        current["request"]["candidates"] = [c for c in current["request"]["candidates"] if c["report_id"] not in bad]
        current["excluded"] += [{"report_id": c["report_id"], "effective_issue_id": c["issue_id"], "reason": "MISSING_REQUIRED_BACKEND_LOCATION", "semantic_relation": reference_relation(row, rows[c["report_id"]])} for c in removed]
        current["relations"] = {}
        for issue in sorted({c["issue_id"] for c in current["request"]["candidates"]}):
            rels = {reference_relation(row, rows[c["report_id"]]) for c in current["request"]["candidates"] if c["issue_id"] == issue}
            current["relations"][issue] = next(iter(rels)) if len(rels) == 1 else "UNCERTAIN"
        current["eligible_positive_issue_ids"] = [k for k, v in current["relations"].items() if v == "DUPLICATE"]
        current["source_mapping"] = {k: v for k, v in current["source_mapping"].items() if k not in bad}
        current["snapshot_sha256"] = digest(current["request"])
        usable.append(current)
    return usable, excluded_queries


def run(args):
    experiment = getattr(args, "experiment_id", EXPERIMENT)
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", experiment):
        raise ValueError("Experiment ID must be a stable lowercase identifier")
    package = external_path(args.package)
    data = load(package / "benchmark/dataset.json")
    sources = load(package / "benchmark/sources.json")
    split = load(package / "benchmark/splits.json")
    events = load(package / "benchmark/scenario-events.json")
    validate_split(data, split)
    inventory = quality_inventory(data, sources)
    inventory_summary = deepcopy({k: v for k, v in inventory.items() if k != "issues"})
    inventory_summary["technical_validation"].pop("explicit_reference_hints")
    trial_rows = load(package / "review/manager-trials.json")
    context_file = package / "review/project-context.json"
    root = Path(args.ai_source).resolve()
    git = ["git", "-c", "safe.directory=" + root.as_posix(), "-C", str(root)]
    commit = subprocess.check_output([*git, "rev-parse", "HEAD"], text=True).strip()
    if commit != CP5_AI_COMMIT:
        raise ValueError("Use the inspected CP5 AI revision")
    api = runtime(root, expected_commit=commit)
    from app.embedding import E5Scorer
    scorer = E5Scorer(Path(args.model_dir).resolve())
    bank = load(package / "benchmark/dev/prototypes.json")
    excluded = set(data["classification_policy"]["excluded_from_supervised_classification"])
    test = [r for r in classification_rows(data, split, "test") if r["description_id"] not in excluded]
    codes = sorted(c["code"] for c in CATALOG)
    unbounded = {group: snapshot_cases(data, split, events, query_language=q, candidate_language=c)
                 for group, (q, c) in GROUPS.items()}
    compatibility = {group: [bounded_snapshot(c, data, events) for c in rows] for group, rows in unbounded.items()}
    filtered = {group: structured_location_cases(rows, data) for group, rows in unbounded.items()}
    cases = {group: [bounded_snapshot(c, data, events) for c in rows] for group, (rows, _) in filtered.items()}
    cases["cross_language"] = cases["vi_en"] + cases["en_vi"]
    configuration = {"experiment_id": experiment, "ai_commit": commit, "base_commit": args.base_commit,
                     "dataset_version": data["dataset_version"], "dataset_sha256": digest(data),
                     "split_sha256": digest(split), "events_sha256": digest(events),
                     "manager_trials_sha256": digest(trial_rows),
                     "review_context_sha256": artifact_sha256(context_file) if context_file.exists() else None,
                     "candidate_snapshot_sha256": digest(cases), "cp4_prototypes_sha256": digest(bank),
                     "cp5_catalog": CATALOG, "cp5_prototypes": {}, "query_category": "ABSENT_OPTIONAL_USER_CATEGORY",
                     "duplicate_threshold": .35, "classification_threshold": .85, "cp4_margin": .02, "cp5_margin": .08,
                     "weights": [.60, .20, .10, .05, .05], "recency_half_life_days": 7,
                     "issue_limit": 50, "sources_per_issue": 4, "source_limit": 200, "return_limit": 5,
                     "model_manifest": load(api["root"] / "model-manifest.json"),
                     "model_version": scorer.version, "model_revision": "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
                     "runtime": {"python": platform.python_version(), "onnxruntime": version("onnxruntime"), "provider": "CPUExecutionProvider", "intra_op_threads": 2, "max_tokens": 512, "cache": scorer.cache_size},
                     "adapter_sha256": {name: artifact_sha256(HERE / name) for name in ("final_benchmark.py", "final_review.py", "workflow.py", "snapshot_protocol.py", "run_evaluation.py")},
                     "ai_source_sha256": {name: artifact_sha256(api["root"] / name) for name in ("app/embedding.py", "app/ranking.py", "app/multisource.py", "app/classification.py", "app/schemas.py", "app/main.py")},
                     "exposure": "CP4 test already observed in CP4; no tuning, no new unseen CP5 data",
                     "protocol_revision": "v7 supersedes v6 export metadata: one CSV serializer validates experiment/configuration/dataset and numeric results; adds classifier gate diagnostics and immutable import history. Preserves v3/v6 unchanged. Same scoring, snapshots, labels, model and approved thresholds; no tuning",
                     "label_source": "SCENARIO_CONSTRUCTION_PENDING_CP4_REFERENCE_REVIEW", "evidence_level": "UNVERIFIED_SCENARIO"}
    output = package / "results" / experiment
    shared = HERE / "results" / experiment
    output.mkdir(parents=True, exist_ok=True)
    freeze = output / "frozen-experiment.json"
    if freeze.exists() and load(freeze) != configuration:
        raise ValueError("Frozen experiment differs. Use a new experiment version")
    if (shared / "frozen-experiment.json").exists() and load(shared / "frozen-experiment.json") != configuration:
        raise ValueError("Published experiment differs. Use a new experiment version")
    # Freeze before measuring the outcomes. No threshold/prototype selection here.
    dump(freeze, configuration)
    dump(output / "query-candidates.json", {"primary": cases, "compatibility": compatibility, "excluded_queries": {g: e for g, (_, e) in filtered.items()}})
    result = {"experiment_id": experiment, "configuration_sha256": digest(configuration),
              "dataset_version": data["dataset_version"], "dataset_sha256": digest(data), "ai_status": "RUN_ACTUAL_E5",
              "scope": configuration["exposure"], "label_source": configuration["label_source"], "evidence_level": configuration["evidence_level"],
              "classification": {}, "duplicates": {}, "compatibility_all": {}, "human_precision": None,
              "excluded_query_counts": {g: len(e) for g, (_, e) in filtered.items()},
              "stratified_population": {"SCENARIO_CONSTRUCTION_PENDING_REFERENCE_REVIEW": {"queries": len(cases["all"]), "classification_rows": len(test)},
                                         "INDEPENDENT_HUMAN": {"queries": 0, "metrics": None},
                                         "VERIFIED_OBSERVATION": {"queries": 0, "metrics": None}},
              "false_merge_trials": manager_trials(trial_rows), "inventory": inventory_summary,
              "metric_definitions": {"recall": "Macro fraction of all eligible positive Issues in top k, positive queries only, before threshold",
                   "mrr": "Reciprocal rank of first positive, truncated at five, positive queries only",
                   "precision": "Known duplicate / known selected suggestions at .35, top five, UNCERTAIN excluded",
                   "false_negative": "Eligible positive Issues absent from thresholded top-five suggestions",
                   "classification": "Known-class abstention is a false negative and lowers recall/F1. Macro-F1 averages the four supported classes",
                   "cross_language": "Union of VI-EN and EN-VI protocols, recomputed per query, not an average of subgroup metrics"}}
    predictions = {}
    for profile, margin, prototypes, category_rows in (
        ("cp4_frozen", .02, bank, data["categories"]),
        ("cp4_bank_cp5_margin", .08, bank, data["categories"]),
        ("cp5_names_cp4_margin", .02, {}, CATALOG),
        ("cp5_runtime", .08, {}, CATALOG)):
        rows = deepcopy(test)
        for row in rows:
            row["request"]["allowed_categories"] = category_rows
        value, pred = evaluate_classifier(rows, scorer, {"threshold": .85, "margin": margin}, prototypes, api, codes)
        value["overall"]["abstention_count"] = value["overall"]["n"] - value["overall"]["accepted_prediction_count"]
        result["classification"][profile] = value
        predictions[profile] = []
        for r, prediction in zip(rows, pred):
            scores = classifier_scores(r, scorer, prototypes)
            predictions[profile].append({"description_id": r["description_id"], "expected": r["expected_category"], "predicted": prediction,
                                         "best_score": scores[0][0], "margin": scores[0][0] - scores[1][0], "ranked_category_scores": scores})
        value["diagnostics"] = classification_diagnostics(predictions[profile], .85, margin)
    for group, group_cases in cases.items():
        result["duplicates"][group] = {}
        alignment = None
        for method in METHODS:
            value = add_denominators(evaluate_snapshots(group_cases, method, scorer, api))
            current = [(r["query_id"], r["candidate_issue_ids"], r["snapshot_sha256"]) for r in value["details"]]
            if alignment is not None and alignment != current:
                raise ValueError("Query/candidate alignment differs between methods")
            alignment = current
            result["duplicates"][group][method] = value
    result["compatibility_all"] = {method: add_denominators(evaluate_snapshots(compatibility["all"], method, scorer, api)) for method in METHODS}
    # Route-level crosscheck uses the actual CP5 endpoint code and existing scorer.
    # TestClient without lifespan: inject the verified CPU scorer and fixed config.
    from app.main import app
    from fastapi.testclient import TestClient
    app.state.scorer, app.state.min_score = scorer, .35
    app.state.prototypes, app.state.classify_threshold, app.state.classify_margin = {}, .85, .08
    client = TestClient(app)
    for case, detail in zip(cases["all"], result["duplicates"]["all"]["e5_max"]["details"], strict=True):
        response = client.post("/v2/duplicates", json=case["request"])
        response.raise_for_status()
        actual = response.json()["suggestions"]
        if [r["issue_id"] for r in actual] != detail["suggestions"]:
            raise ValueError("Actual /v2/duplicates differs from evaluation")
        if len({r["issue_id"] for r in actual}) != len(actual):
            raise ValueError("Duplicate effective Issue from endpoint")
    for row, prediction in zip(test, predictions["cp5_runtime"], strict=True):
        response = client.post("/classify", json={"description": row["request"]["description"], "allowed_categories": CATALOG})
        response.raise_for_status()
        if response.json()["category_code"] != prediction["predicted"]:
            raise ValueError("Actual /classify differs from the benchmark")
        if response.json()["confidence"] != (prediction["best_score"] if prediction["predicted"] is not None else None):
            raise ValueError("Actual classification confidence differs")
    result["route_crosscheck"] = {"status": "PASS_IN_PROCESS_ACTUAL_ENDPOINT", "duplicate_requests": len(cases["all"]), "classify_requests": len(test), "http_network_latency": "NOT_MEASURED"}
    # Reproduce the archived CP4 classifier exactly, without modifying CP4 outputs.
    historical = load(package / "benchmark/results/metrics.json")
    if result["classification"]["cp4_frozen"]["overall"]["confusion_matrix"] != historical["classification"]["e5"]["overall"]["confusion_matrix"]:
        raise ValueError("CP4 classifier reproduction mismatch")
    dump(output / "classification-predictions.json", predictions)
    dump(output / "metrics.json", result)
    summary = deepcopy(result)
    for group in summary["duplicates"].values():
        for value in group.values():
            value.pop("details")
    for value in summary["compatibility_all"].values():
        value.pop("details")
    dump(shared / "metrics.json", summary)
    dump(shared / "frozen-experiment.json", configuration)
    table = ranking_csv(summary, configuration)
    validate_ranking_csv(table, summary, configuration)
    for directory in (output, shared):
        (directory / "ranking-metrics.csv").write_text(table, encoding="utf-8", newline="\n")
    dump(output / "quality-inventory.json", inventory)
    annotation_path = package / "annotations/agreement.json"
    raw_labels = load(annotation_path)["raw_labels"] if annotation_path.exists() else {"left": {}, "right": {}}
    dump(output / "human-annotation-status.json", pair_agreement(load(package / "annotations/private-map.json"), raw_labels["left"], raw_labels["right"]))
    print(json.dumps({"experiment": experiment, "classification": {k: v["overall"] for k, v in result["classification"].items()},
                      "ranking": {k: {a: v[a] for a in ("queries", "eligible_positive_queries", "recall_at_3", "recall_at_5", "mrr_at_5", "precision_fraction", "false_positives", "false_negatives_at_threshold", "uncertain_selected")} for k, v in result["duplicates"]["all"].items()}}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--package", type=Path)
    p.add_argument("--ai-source", type=Path)
    p.add_argument("--model-dir", type=Path)
    p.add_argument("--experiment-id", default=EXPERIMENT, help="Use a new stable ID after any input/configuration change")
    p.add_argument("--export-metrics", type=Path, help="Export a validated presentation CSV from existing measured JSON")
    p.add_argument("--frozen-config", type=Path)
    p.add_argument("--table-output", type=Path)
    p.add_argument("--base-commit", default="7041c997fb3e7d0e3171e6234460f502d5f71aaf")
    args = p.parse_args()
    if args.export_metrics:
        if not args.frozen_config or not args.table_output:
            p.error("Table export requires --frozen-config and --table-output")
        target = external_path(args.table_output)
        if target.exists():
            raise ValueError("Preserve the previous table; use a new export path")
        measured, frozen = load(args.export_metrics), load(args.frozen_config)
        table = ranking_csv(measured, frozen)
        validate_ranking_csv(table, measured, frozen)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(table, encoding="utf-8", newline="\n")
    else:
        if not all((args.package, args.ai_source, args.model_dir)):
            p.error("Benchmark requires --package, --ai-source and --model-dir")
        run(args)
