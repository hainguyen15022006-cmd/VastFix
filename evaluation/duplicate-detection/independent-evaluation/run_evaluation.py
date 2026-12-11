"""Run CP3 reference evaluation through the pinned AI owner's CP3 interfaces.

Only /duplicates report ranking and classification are evaluated; no CP4 aggregation.
"""
import argparse
from copy import deepcopy
from collections import Counter, defaultdict
import importlib.util
from importlib.metadata import version, PackageNotFoundError
import json
from pathlib import Path
from statistics import mean
import subprocess
import sys

from workflow import (AI_COMMIT, HERE, REVIEW_BATCHES, annotation_report, artifact_sha256, aware, csv_write, digest, dump, load,
                      private_data_path, require_private, reference_relation, uid, validate, validate_split)


def runtime(source):
    root = Path(source).resolve()
    if (root / "ai-service").is_dir():
        root /= "ai-service"
    # Windows sandbox and desktop accounts can differ. Trust only the explicitly
    # supplied detached checkout for these read-only commands, never global config.
    git = ["git", "-c", "safe.directory=" + root.parent.as_posix(), "-C", str(root)]
    commit = subprocess.check_output([*git, "rev-parse", "HEAD"], text=True).strip()
    if commit != AI_COMMIT:
        raise ValueError(f"Expected pinned AI commit {AI_COMMIT}; received {commit}")
    dirty = subprocess.check_output([*git, "status", "--porcelain", "--", "."], text=True)
    if dirty.strip():
        raise ValueError("Pinned AI source is modified")
    sys.path.insert(0, str(root))
    from app.classification import classify
    from app.ranking import LexicalScorer, location_similarity, score_candidates
    from app.schemas import ClassifyRequest, DuplicateRequest
    from evaluate_classifier import evaluate
    from tune_classifier import tune
    # Reuse CP2's exact lexical implementation, without changing its datasets.
    sys.path.insert(1, str(HERE.parent))
    path = HERE.parent / "checkpoint2/compare_methods.py"
    spec = importlib.util.spec_from_file_location("cp2_compare_reused", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return dict(root=root, commit=commit, classify=classify, owner_evaluate=evaluate, tune=tune,
                ClassifyRequest=ClassifyRequest, DuplicateRequest=DuplicateRequest,
                LexicalScorer=LexicalScorer, location_similarity=location_similarity,
                score_candidates=score_candidates, tfidf=module.tfidf_scores)


def location(d):
    b, f, a = d["building"], d["floor"], d["area"]
    return {"kind": "INDOOR", "building_id": uid("building/" + b),
            "floor_id": uid("floor/" + b + "/" + f), "area_id": uid("area/" + b + "/" + f + "/" + a),
            "detail": d["object_detail"] or None}


def eligible(query, row, clusters):
    if query["description_id"] == row["description_id"]:
        return "SELF_MATCH"
    if aware(row["simulated_created_at"]) > aware(query["simulated_created_at"]):
        return "FUTURE_CANDIDATE"
    if row["merged_source"]:
        return "ACTIVE_MERGED_SOURCE"
    cluster = clusters.get(row["cluster_id"], {})
    repaired = cluster.get("simulated_repaired_at")
    if row["issue_status"] == "CLOSED" and (not repaired or aware(repaired) <= aware(query["simulated_created_at"])):
        return "CLOSED_ISSUE"
    if query["building"] != row["building"]:
        return "DIFFERENT_BUILDING_BACKEND_SCOPE"
    return None


def duplicate_cases(data, split, subset, candidate_language=None, query_language=None):
    ids = set(split["descriptions"][subset])
    rows = [d for d in data["descriptions"] if d["description_id"] in ids]
    clusters = {c["cluster_id"]: c for c in data["clusters"]}
    cases = []
    for q in sorted(rows, key=lambda d: d["description_id"]):
        if query_language and q["language"] != query_language:
            continue
        candidates, excluded = [], Counter()
        for row in sorted(rows, key=lambda d: d["description_id"]):
            reason = eligible(q, row, clusters)
            if reason is None and candidate_language and row["language"] != candidate_language:
                reason = "LANGUAGE_PROTOCOL_FILTER"
            if reason:
                excluded[reason] += 1
            else:
                candidates.append(row)
        request = {"request_id": uid("request/" + subset + "/" + q["description_id"] + "/" + str(candidate_language)),
                   "query_time": q["simulated_created_at"],
                   "query": {"description": q["text"], "proposed_category_code": None, "location": location(q)},
                   "candidates": [{"report_id": d["description_id"], "issue_id": uid("report-issue/" + d["description_id"]),
                                   "description": d["text"], "category_code": d["category_code"], "location": location(d),
                                   "created_at": d["simulated_created_at"]} for d in candidates], "limit": 5}
        relations = {d["description_id"]: reference_relation(q, d) for d in candidates}
        cases.append({"query_id": q["description_id"], "request": request, "relations": relations,
                      "excluded": dict(excluded)})
    return cases


def classification_metrics(expected, predicted, codes):
    if len(expected) != len(predicted):
        raise ValueError("Prediction count mismatch")
    matrix = Counter(zip(expected, predicted))
    per_category = {}
    for code in codes:
        tp = matrix[(code, code)]
        fp = sum(n for (a, p), n in matrix.items() if p == code and a != code)
        fn = sum(n for (a, p), n in matrix.items() if a == code and p != code)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        per_category[code] = {"precision": precision, "recall": recall,
                              "f1": 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0,
                              "support": tp + fn}
    n = len(expected)
    covered = sum(p is not None for p in predicted)
    labels = [*codes, None]
    return {"n": n, "accuracy": sum(a == p for a, p in zip(expected, predicted)) / n if n else None,
            "macro_f1": mean(c["f1"] for c in per_category.values()) if n else None,
            "coverage": covered / n if n else None, "abstention_rate": (n-covered) / n if n else None,
            "accepted_prediction_accuracy": sum(a == p and p is not None for a, p in zip(expected, predicted)) / covered if covered else None,
            "accepted_prediction_count": covered,
            "per_category": per_category, "confusion_labels": [*codes, "ABSTAIN_OR_OUT_OF_SCOPE"],
            "confusion_matrix": [[matrix[(a, p)] for p in labels] for a in labels]}


def classification_rows(data, split, subset):
    ids = set(split["descriptions"][subset])
    return [{"request": {"description": d["text"], "allowed_categories": data["categories"]},
             "expected_category": d["category_code"], "language": d["language"], "split": subset,
             "cluster_id": d["cluster_id"] or "AMBIGUOUS-" + d["description_id"], "description_id": d["description_id"]}
            for d in data["descriptions"] if d["description_id"] in ids]


def classifier_scores(row, scorer, bank):
    groups = [(c["code"], [c["name_vi"], c["name_en"], *bank.get(c["code"], [])]) for c in row["request"]["allowed_categories"]]
    values = scorer.similarities(row["request"]["description"], [t for _, texts in groups for t in texts])
    offset, ranked = 0, []
    for code, texts in groups:
        ranked.append((max(values[offset:offset + len(texts)]), code))
        offset += len(texts)
    return sorted(ranked, key=lambda x: (-x[0], x[1]))


def evaluate_classifier(rows, scorer, config, bank, api, codes):
    predictions = [api["classify"](api["ClassifyRequest"].model_validate(r["request"]), scorer,
                                   config["threshold"], config["margin"], bank).category_code for r in rows]
    overall = classification_metrics([r["expected_category"] for r in rows], predictions, codes)
    reused = api["owner_evaluate"](rows, scorer, config["threshold"], config["margin"], bank)
    if abs(reused["macro_f1"] - overall["macro_f1"]) > 1e-12:
        raise ValueError("Classifier metrics disagree with owner's evaluator")
    languages = {}
    for language in ("vi", "en"):
        ids = [i for i, row in enumerate(rows) if row["language"] == language]
        languages[language] = classification_metrics([rows[i]["expected_category"] for i in ids], [predictions[i] for i in ids], codes)
    reasons = Counter()
    for row, prediction in zip(rows, predictions):
        scores = classifier_scores(row, scorer, bank)
        best, code = scores[0]
        margin = best - scores[1][0]
        expected = None if best < config["threshold"] or margin < config["margin"] else code
        if expected != prediction:
            raise ValueError("Owner classifier decision differs from threshold/margin audit")
        reasons["BELOW_THRESHOLD" if best < config["threshold"] else "INSUFFICIENT_MARGIN" if margin < config["margin"] else "ACCEPTED"] += 1
    return {"overall": overall, "languages": languages, "owner_evaluator_crosscheck": reused,
            "decision_diagnostics": dict(reasons)}, predictions


def duplicate_evaluation(cases, scorer, method, api, threshold=0.35):
    ranking, detail, excluded = [], [], Counter()
    selected_known = selected_positive = selected_uncertain = no_suggestions = 0
    positive_queries = no_positive = no_candidates = 0
    negative_queries = unknown_queries = 0
    for case in cases:
        request = api["DuplicateRequest"].model_validate(case["request"])
        relations = case["relations"]
        positive = {key for key, label in relations.items() if label == "DUPLICATE"}
        if method in {"location_category", "location_only"}:
            # Category is a dev-trained prediction, never the reference query label.
            scores = {c.report_id: 0.8 * api["location_similarity"](request.query.location, c.location)[0]
                      + 0.2 * bool(method == "location_category" and request.query.proposed_category_code and request.query.proposed_category_code == c.category_code)
                      for c in request.candidates}
        elif method == "tfidf":
            values = api["tfidf"](request.query.description, [c.description for c in request.candidates])
            scores = {c.report_id: value for c, value in zip(request.candidates, values)}
        else:
            scores = {r.report_id: r.score for r in api["score_candidates"](request, scorer, 0.0)}
        order = sorted(scores, key=lambda key: (-scores[key], key))[:5]
        suggested = [key for key in order if scores[key] >= threshold]
        rank = next((i for i, key in enumerate(order, 1) if key in positive), None)
        if positive:
            ranking.append((len(set(order[:3]) & positive) / len(positive), len(set(order) & positive) / len(positive), 1/rank if rank else 0))
            positive_queries += 1
        else:
            no_positive += 1
            if not relations or any(value == "UNCERTAIN" for value in relations.values()):
                unknown_queries += 1
            else:
                negative_queries += 1
        no_candidates += not scores
        no_suggestions += not suggested
        selected_positive += sum(relations[key] == "DUPLICATE" for key in suggested)
        selected_known += sum(relations[key] != "UNCERTAIN" for key in suggested)
        selected_uncertain += sum(relations[key] == "UNCERTAIN" for key in suggested)
        excluded.update(case["excluded"])
        detail.append({"query_id": case["query_id"], "candidate_ids": sorted(scores), "candidate_count": len(scores),
                       "excluded_candidate_reasons": case["excluded"],
                       "positive_count": len(positive), "uncertain_count": sum(v == "UNCERTAIN" for v in relations.values()),
                       "ranking": order, "suggestions": suggested, "mrr_at_5": 1/rank if rank else (0 if positive else None),
                       "reference_relations": relations})
    return {"status": "RUN_SCENARIO_REFERENCE_ONLY", "queries": len(cases), "eligible_positive_queries": positive_queries,
            "queries_without_positive_candidates": no_positive, "negative_only_queries": negative_queries,
            "unassessable_queries": unknown_queries, "queries_without_candidates": no_candidates,
            "queries_without_suggestions": no_suggestions, "candidate_total": sum(len(c["relations"]) for c in cases),
            "excluded_candidate_reasons": dict(excluded), "recall_at_3": mean(r[0] for r in ranking) if ranking else None,
            "recall_at_5": mean(r[1] for r in ranking) if ranking else None,
            "mrr_at_5": mean(r[2] for r in ranking) if ranking else None,
            "reference_precision_at_threshold": selected_positive / selected_known if selected_known else None,
            "human_precision_at_threshold": None, "threshold": threshold,
            "known_selected": selected_known, "uncertain_selected_excluded_from_precision": selected_uncertain,
            "details": detail}


def run(args):
    package = require_private(args.data).parent
    data, sources, split = load(args.data), load(HERE / "sources.json"), load(args.splits or package / "splits.json")
    validate(data, sources)
    validate_split(data, split)
    human_relations = None
    if args.annotation_report:
        checked = json.loads(subprocess.check_output([sys.executable, str(HERE / "workflow.py"), "annotations", "--data", str(args.data)], encoding="utf-8"))
        supplied = load(args.annotation_report)
        if supplied != checked or supplied["annotation_type"] != "INDEPENDENT_HUMAN" or supplied["dataset_sha256"] != digest(data):
            raise ValueError("Annotation report must match freshly validated raw independent input files")
        mapping = load(package / "annotations/private-map.json")
        human_relations = {tuple(sorted((mapping[r["left"]], mapping[r["right"]]))): r["label"] for r in supplied["resolved_relations"]}
    api = runtime(args.ai_source)
    output = args.output or package / "results"
    require_private(output)
    output.mkdir(parents=True, exist_ok=True)
    scorers = {"lexical": api["LexicalScorer"]()}
    e5_status = {"status": "NOT_RUN", "reason": "No --model-dir supplied"}
    if args.model_dir:
        try:
            from app.embedding import E5Scorer
            scorers["e5"] = E5Scorer(args.model_dir)
            e5_status = {"status": "RUN", "version": scorers["e5"].version, "model_manifest": load(api["root"] / "model-manifest.json")}
        except (ImportError, ValueError, OSError) as error:
            e5_status = {"status": "NOT_RUN", "reason": f"{type(error).__name__}: {error}"}
    dev = classification_rows(data, split, "dev")
    bank = defaultdict(list)
    for row in dev:
        code = row["expected_category"]
        if code and len(bank[code]) < 20:
            bank[code].append(row["request"]["description"])
    bank = dict(bank)
    freeze_path = output / "frozen-classifier.json"
    fingerprint = {"dataset_sha256": digest(data), "dev_rows_sha256": digest(dev), "prototypes_sha256": digest(bank),
                   "ai_commit": api["commit"], "split_sha256": digest(split)}
    if freeze_path.exists():
        frozen = load(freeze_path)
        if frozen["fingerprint"] != fingerprint or set(frozen["models"]) != set(scorers):
            raise ValueError("Existing frozen configuration differs; choose a new version/output directory")
    else:
        frozen = {"fingerprint": fingerprint, "initial_defaults": {"threshold": 0.85, "margin": 0.08},
                  "selection": "AI owner's tune() grid on dev only; maximize macro-F1 then threshold then margin", "models": {}}
        policy_path = package / "configuration-policy.json"
        policy = load(policy_path) if policy_path.exists() else None
        for name, scorer in scorers.items():
            if policy:
                frozen["selection"] = policy["selection"]
                frozen["policy_sha256"] = digest(policy)
                frozen["models"][name] = {"selected": policy["models"][name], "model_version": scorer.version}
            else:
                tuning = api["tune"](dev, scorer, bank)
                frozen["models"][name] = {"selected": tuning["selected"], "trials": tuning["trials"], "model_version": scorer.version}
        dump(freeze_path, frozen)  # Persist freeze before constructing/evaluating held-out requests.
    test = classification_rows(data, split, "test")
    result = {"dataset_version": data["dataset_version"], "dataset_sha256": digest(data), "split_sha256": digest(split),
              "label_source": data["annotation_type"], "human_agreement": {"status": "NOT_RUN", "reason": "No genuine independent annotations received"},
              "ai_source_commit": api["commit"], "e5_execution": e5_status, "frozen_configuration_sha256": digest(frozen),
              "reference_review": data.get("reference_review"),
              "protocol": "CP3 single report/issue candidate. Same-building scope; self/future/closed/active merged source exclusions. Query category is frozen dev-trained E5 prediction when available (lexical fallback), identical for all methods; never gold query category. Candidate category is backend metadata. Top 5 before threshold; suggestions .35. UNCERTAIN excluded from precision denominator. All event times simulated. Observed preliminary test, not untouched final holdout.",
              "classification": {}, "duplicates": {}, "duplicate_annotation_source": "INDEPENDENT_HUMAN" if human_relations is not None else data["annotation_type"]}
    result["python_version"] = sys.version.split()[0]
    result["dependencies"] = {}
    for dependency in ("pydantic", "numpy", "onnxruntime", "tokenizers"):
        try:
            result["dependencies"][dependency] = version(dependency)
        except PackageNotFoundError:
            result["dependencies"][dependency] = "NOT_INSTALLED"
    result["ai_source_sha256"] = {p.relative_to(api["root"]).as_posix(): artifact_sha256(p)
                                  for p in [api["root"] / name for name in ("app/classification.py", "app/embedding.py", "app/ranking.py", "app/schemas.py", "evaluate_classifier.py", "tune_classifier.py")]}
    result["evaluation_adapter_sha256"] = {name: artifact_sha256(HERE / name) for name in ("workflow.py", "run_evaluation.py")}
    if human_relations is not None:
        result["human_agreement"] = supplied["human_agreement"]
    predictions = []
    query_categories = {}
    codes = sorted(c["code"] for c in data["categories"])
    for name, scorer in scorers.items():
        config = frozen["models"][name]["selected"]
        values, output_predictions = evaluate_classifier(test, scorer, config, bank, api, codes)
        values["selected_config"] = {k: config[k] for k in ("threshold", "margin")}
        values["model_version"] = api["classify"](api["ClassifyRequest"].model_validate(test[0]["request"]), scorer, config["threshold"], config["margin"], bank).model_version
        values["prototypes_sha256"] = digest(bank)
        # Initial settings reported separately, never described as selected/optimized.
        values["initial_defaults"], _ = evaluate_classifier(test, scorer, frozen["initial_defaults"], bank, api, codes)
        values["dev_resubstitution"], _ = evaluate_classifier(dev, scorer, config, bank, api, codes)
        loo_predictions = []
        for row in dev:
            loo_bank = {code: [r["request"]["description"] for r in dev if r["expected_category"] == code and r["cluster_id"] != row["cluster_id"]][:20] for code in codes}
            loo_predictions.append(api["classify"](api["ClassifyRequest"].model_validate(row["request"]), scorer, config["threshold"], config["margin"], loo_bank).category_code)
        values["dev_leave_one_cluster_out"] = classification_metrics([r["expected_category"] for r in dev], loo_predictions, codes)
        result["classification"][name] = values
        if name == "e5" or not query_categories:
            query_categories = {row["description_id"]: prediction for row, prediction in zip(test, output_predictions)}
        for row, predicted in zip(test, output_predictions):
            predictions.append({"method": name, "description_id": row["description_id"], "language": row["language"],
                                "expected": row["expected_category"] or "OUT_OF_SCOPE", "predicted": predicted or "ABSTAIN",
                                "correct": predicted == row["expected_category"]})
    result["baseline_category_input"] = {"source": "E5_DEV_TRAINED_PREDICTION" if "e5" in scorers else "LEXICAL_DEV_TRAINED_PREDICTION", "non_null_queries": sum(v is not None for v in query_categories.values()), "query_count": len(query_categories), "gold_query_category_used": False}
    methods = {"location_only": None, "location_category": None, "tfidf": None, **({"e5": scorers["e5"]} if "e5" in scorers else {})}
    for group, qlang, clang in [("all", None, None), ("VI-VI", "vi", "vi"), ("EN-EN", "en", "en"), ("VI-EN", "vi", "en"), ("EN-VI", "en", "vi")]:
        cases = duplicate_cases(data, split, "test", clang, qlang)
        for case in cases:
            case["request"]["query"]["proposed_category_code"] = query_categories[case["query_id"]]
            if human_relations is not None:
                case["relations"] = {cid: human_relations.get(tuple(sorted((case["query_id"], cid))), "UNCERTAIN") for cid in case["relations"]}
        result["duplicates"][group] = {name: duplicate_evaluation(cases, scorer, name, api) for name, scorer in methods.items()}
        if data["annotation_type"] == "HUMAN_REVIEWED_REFERENCE" and human_relations is None:
            for value in result["duplicates"][group].values():
                value["status"] = "RUN_HUMAN_REVIEWED_REFERENCE"
                value["human_reference_precision_at_threshold"] = value["reference_precision_at_threshold"]
        if human_relations is not None:
            for value in result["duplicates"][group].values():
                value["status"] = "RUN_INDEPENDENT_HUMAN_RELATIONS"
                value["human_precision_at_threshold"] = value["reference_precision_at_threshold"]
                value["reference_precision_at_threshold"] = None
        if "e5" not in methods:
            result["duplicates"][group]["e5"] = e5_status
    dump(output / "metrics.json", result)
    csv_write(output / "classification-predictions.csv", list(predictions[0]), predictions)
    metric_rows = []
    for group, methods in result["duplicates"].items():
        for method, value in methods.items():
            metric_rows.append({"task": "duplicates", "group": group, "method": method, "n": value.get("eligible_positive_queries"),
                                "recall_at_3": value.get("recall_at_3"), "recall_at_5": value.get("recall_at_5"), "mrr_at_5": value.get("mrr_at_5"),
                                "reference_precision": value.get("reference_precision_at_threshold")})
    csv_write(output / "ranking-metrics.csv", list(metric_rows[0]), metric_rows)
    # Cases chosen by construction intent, not cherry-picked to improve measured scores.
    descriptions = {d["description_id"]: d for d in data["descriptions"]}
    clusters = {c["cluster_id"]: c for c in data["clusters"]}
    split_by_id = {key: subset for subset, keys in split["descriptions"].items() for key in keys}
    lines = ["# Human-reviewed reference error analysis", "", "Reviewed scenario references; independent double annotation and physical occurrence verification remain separate. Missing labels and ambiguous cases are not negatives.", ""]
    for pair in data["reference_pairs"]:
        left, right = descriptions[pair['left']], descriptions[pair['right']]
        exclusion = eligible(left, right, clusters)
        lines.extend([f"## {pair['case_id']} — {pair['focus']}", f"- Reference: {pair['label']}; {pair['reason']}",
                      f"- Splits: left={split_by_id[pair['left']]}, right={split_by_id[pair['right']]}. These illustrative cases are not extra held-out metric samples.",
                      f"- Candidate eligibility (left queries right): {exclusion or 'ELIGIBLE'}; independent of semantic relationship.",
                      f"- Left: {left['text']}", f"- Right: {right['text']}", ""])
    lines.extend(["## Actual classification mistakes / abstentions", ""])
    for row in predictions:
        if not row["correct"] or row["predicted"] == "ABSTAIN":
            lines.append(f"- {row['method']} / {row['description_id']}: {row['expected']} → {row['predicted']}; {descriptions[row['description_id']]['text']}")
    lines.extend(["", "## Actual retrieval failures (test, all languages)", ""])
    for name, values in result["duplicates"]["all"].items():
        for row in values.get("details", []):
            if row["positive_count"] and row["mrr_at_5"] != 1:
                lines.append(f"- {name} / {row['query_id']}: MRR@5={row['mrr_at_5']}; positives={row['positive_count']}; top5={row['ranking']}")
    lines.extend(["", "## Actual false suggestions and uncertain suggestions", "",
                  "First two examples per method/relation in stable query order; not additional test samples. Similar location/category can accompany a distinct object or failure episode. The initial .35 threshold admits unrelated suggestions; no threshold was retuned using test outcomes.", ""])
    for name, values in result["duplicates"]["all"].items():
        sampled = Counter()
        for row in values.get("details", []):
            for candidate_id in row["suggestions"]:
                relation = row["reference_relations"][candidate_id]
                if relation != "DUPLICATE" and sampled[relation] < 2:
                    lines.extend([f"- {name} / {row['query_id']} → {candidate_id}: {relation}.",
                                  f"  Query: {descriptions[row['query_id']]['text']}",
                                  f"  Suggested: {descriptions[candidate_id]['text']}"])
                    sampled[relation] += 1
    (output / "error-analysis.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    shared = args.shared_output
    if shared.resolve() == output.resolve():
        raise ValueError("Shared summaries and private full results require different directories")
    shared.mkdir(parents=True, exist_ok=True)
    summary = deepcopy(result)
    for methods in summary["duplicates"].values():
        for value in methods.values():
            value.pop("details", None)
    summary["privacy"] = "Aggregate results only. Full data, test answers, raw annotations, mapping, predictions and case analysis are held in the authorized external evaluation package."
    dump(shared / "metrics.json", summary)
    dump(shared / "frozen-classifier.json", frozen)
    csv_write(shared / "ranking-metrics.csv", list(metric_rows[0]), metric_rows)
    for name, value in (("classification.json", dev), ("prototypes.json", bank)):
        dump(HERE / "dev" / name, value)
    human_status = annotation_report(data, package)
    dump(output / "human-annotation-status.json", human_status)
    dump(shared / "human-annotation-status.json", {k: human_status[k] for k in ("dataset_sha256", "annotation_type", "reference_review", "batches", "missing_descriptions", "human_agreement")})
    csv_write(HERE / "annotations/assignments.csv", ["batch_id", "cluster_count", "reviewer_1", "reviewer_2", "adjudicator", "status"],
              [{"batch_id": b, "cluster_count": sum(c["building"] == b for c in data["clusters"]),
                **dict(zip(("reviewer_1", "reviewer_2", "adjudicator"), roles)), "status": "ASSIGNED_PENDING_ANNOTATION"} for b, roles in REVIEW_BATCHES.items()])
    public_analysis = ["# Evaluation error analysis", "", "Human-reviewed scenario references; independent double annotation pending. Previously observed test; not a final holdout.", "",
        "Query categories are actual frozen dev-trained predictions. Location-only is reported separately. No gold query categories are supplied.",
        "The v1 dev-selected thresholds are carried forward unchanged. Dev resubstitution is optimistic; leave-one-cluster-out dev diagnostics test this limitation without retuning from test.", ""]
    for method, value in result["classification"].items():
        public_analysis += [f"## Classification: {method}", f"- Test decision reasons: {value['decision_diagnostics']}.", f"- Dev resubstitution macro-F1: {value['dev_resubstitution']['overall']['macro_f1']}; dev leave-one-cluster-out macro-F1: {value['dev_leave_one_cluster_out']['macro_f1']}."]
        for code, row in value["overall"]["per_category"].items():
            public_analysis.append(f"- {code}: support={row['support']}, recall={row['recall']:.4f}, F1={row['f1']:.4f}.")
    public_analysis += ["", "## Duplicate detection", "", "Same candidate IDs and ordering for every method. Recall uses all eligible positives; MRR cutoff 5. Precision excludes UNCERTAIN, reports known/unknown denominators and uses top-five suggestions at .35. No-suggestion cases remain counted."]
    for method, value in summary["duplicates"]["all"].items():
        if "known_selected" in value:
            public_analysis.append(f"- {method}: known selected={value['known_selected']}; uncertain selected={value['uncertain_selected_excluded_from_precision']}; reference precision={value['reference_precision_at_threshold']}; no suggestions={value['queries_without_suggestions']}.")
    public_analysis += ["", "Private case analysis covers different equipment in one area, different floors, recurrence, ambiguous reports and cross-language cases. Repaired/recurrent light episodes remain dev-only; the test aggregate does not measure those dev examples. Human reference review confirms plausibility and reference relationships, not physical occurrence or inter-annotator agreement."]
    (shared / "error-analysis.md").write_text("\n".join(public_analysis) + "\n", encoding="utf-8", newline="\n")
    common_manifest = {"dataset": digest(data), "split": digest(split), "sources": digest(sources),
        "ai_manifest": digest(load(api["root"] / "model-manifest.json")), "frozen_config": digest(frozen),
        "text_normalization": "CRLF to LF; binary unchanged. Raw human submission hashes remain exact originals."}
    for root, target in ((package, output / "checksums.json"), (HERE, shared / "checksums.json")):
        dump(target, {**common_manifest, "files": {p.relative_to(root).as_posix(): artifact_sha256(p) for p in sorted(root.rglob("*"))
                     if p.is_file() and "__pycache__" not in p.parts and p.suffix != ".pyc" and p.name != "checksums.json"}})
    print(json.dumps({"dataset": data["dataset_version"], "e5": e5_status["status"],
                      "classification": {m: v["overall"] for m, v in result["classification"].items()},
                      "ranking": {m: {k: v.get(k) for k in ("eligible_positive_queries", "recall_at_3", "recall_at_5", "mrr_at_5")} for m, v in result["duplicates"]["all"].items()}}, ensure_ascii=False, indent=2))
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, default=private_data_path())
    p.add_argument("--splits", type=Path)
    p.add_argument("--ai-source", type=Path, required=True)
    p.add_argument("--model-dir", type=Path)
    p.add_argument("--annotation-report", type=Path, help="Optional report from workflow.py annotations; always revalidated against raw inputs")
    p.add_argument("--output", type=Path, help="Private full-results directory; defaults beside the private dataset")
    p.add_argument("--shared-output", type=Path, default=HERE / "results", help="Aggregate results without held-out text or answer keys")
    args = p.parse_args()
    if args.data is None:
        p.error("Provide --data or VASTFIX_EVAL_DATA for authorized external data")
    run(args)
