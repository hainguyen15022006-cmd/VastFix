"""Versioned CP3 report and CP4 effective-Issue evaluation via pinned owner code."""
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


def runtime(source, expected_commit=AI_COMMIT):
    root = Path(source).resolve()
    if (root / "ai-service").is_dir():
        root /= "ai-service"
    # Windows sandbox and desktop accounts can differ. Trust only the explicitly
    # supplied detached checkout for these read-only commands, never global config.
    git = ["git", "-c", "safe.directory=" + root.parent.as_posix(), "-C", str(root)]
    commit = subprocess.check_output([*git, "rev-parse", "HEAD"], text=True).strip()
    if commit != expected_commit:
        raise ValueError(f"Expected pinned AI commit {expected_commit}; received {commit}")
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
    if data.get("evaluation_phase") == "CP4":
        return run_multisource(args, data, sources, split, package)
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



def run_multisource(args, data, sources, split, package):
    """Freeze dev decisions before evaluating the new scenario holdout."""
    if args.annotation_report:
        raise ValueError("This frozen CP4 run scores scenario references only. Validate independent raw annotations separately and create a new labelled evaluation version; --annotation-report must not be silently ignored.")
    from snapshot_protocol import snapshot_cases, evaluate_snapshots, incorrect_merge_rate, ranking_scores
    api = runtime(args.ai_source)
    from app.embedding import E5Scorer
    if not args.model_dir:
        raise ValueError("CP4 actual model evaluation requires --model-dir; no implicit lexical substitution")
    scorer = E5Scorer(args.model_dir)  # verifies existing model files against pinned manifest
    output = require_private(args.output or package / "results")
    shared = args.shared_output / "multisource"
    output.mkdir(parents=True, exist_ok=True)
    shared.mkdir(parents=True, exist_ok=True)
    events = load(package / "scenario-events.json")
    groups = [("all", None, None), ("VI-VI", "vi", "vi"), ("EN-EN", "en", "en"), ("VI-EN", "vi", "en"), ("EN-VI", "en", "vi")]
    # Persist deterministic split + input snapshot before ANY tuning. This private
    # manifest includes reference relations for the evaluator, never for the model.
    inputs = {name: snapshot_cases(data, split, events, "test", qlang, clang) for name, qlang, clang in groups}
    input_fingerprint = digest({name: [c["request"] for c in cases] for name, cases in inputs.items()})
    path = package / "query-candidates.json"
    snapshots = {"dataset_sha256": digest(data), "split_sha256": digest(split), "events_sha256": digest(events),
                 "model_inputs_sha256": input_fingerprint, "groups": inputs}
    if path.exists() and load(path) != snapshots:
        raise ValueError("Frozen query/candidate inputs changed; create a new version/output")
    dump(path, snapshots)
    excluded_policy = set((data.get("classification_policy") or {}).get("excluded_from_supervised_classification", []))
    dev = [r for r in classification_rows(data, split, "dev") if r["description_id"] not in excluded_policy]
    test = [r for r in classification_rows(data, split, "test") if r["description_id"] not in excluded_policy]
    codes = sorted(c["code"] for c in data["categories"])
    def bank_for(rows, exclude=None):
        return {code: [r["request"]["description"] for r in rows if r["expected_category"] == code and r["cluster_id"] != exclude][:20] for code in codes}
    bank = bank_for(dev)
    scorers = {"lexical": api["LexicalScorer"](), "e5": scorer}
    source_names = ("app/classification.py", "app/embedding.py", "app/ranking.py", "app/multisource.py", "app/schemas.py", "evaluate_classifier.py", "tune_classifier.py", "evaluate_multisource.py")
    source_hashes = {name: artifact_sha256(api["root"] / name) for name in source_names}
    adapter_hashes = {name: artifact_sha256(HERE / name) for name in ("workflow.py", "run_evaluation.py", "snapshot_protocol.py")}
    fingerprint = {"dataset_sha256": digest(data), "split_sha256": digest(split), "input_snapshots_sha256": input_fingerprint,
                   "events_sha256": digest(events), "ai_commit": api["commit"], "source_sha256": source_hashes,
                   "adapter_sha256": adapter_hashes, "dev_rows_sha256": digest(dev), "prototypes_sha256": digest(bank),
                   "model_manifest_sha256": digest(load(api["root"] / "model-manifest.json")),
                   "cache_size": scorer.cache_size}
    freeze_path = output / "frozen-experiment.json"
    if freeze_path.exists():
        frozen = load(freeze_path)
        core = lambda value: {k:v for k,v in value.items() if k != "adapter_sha256"}
        if core(frozen["fingerprint"]) != core(fingerprint):
            raise ValueError("Frozen CP4 experiment changed; version the experiment before rerunning")
        previous = frozen.get("adapter_revisions", [{}])[-1].get("sha256", frozen["fingerprint"]["adapter_sha256"])
        if previous != adapter_hashes:
            if not args.record_adapter_revision:
                raise ValueError("Adapter changed after first run; supply --record-adapter-revision with the exact correction reason; frozen hyperparameters cannot change")
            frozen.setdefault("adapter_revisions", []).append({"sha256": adapter_hashes,
                "reason": args.record_adapter_revision, "holdout_already_observed": True,
                "unchanged": "dataset, splits, input snapshots, prototypes, thresholds, margins, ranking weights, aggregation selection"})
            dump(freeze_path, frozen)
    else:
        frozen = {"fingerprint": fingerprint, "models": {}, "duplicate_threshold": 0.35,
                  "weights": {"semantic": 0.60, "location": 0.20, "detail": 0.10, "category": 0.05, "recency": 0.05},
                  "recency_half_life_days": 7, "ranking_weights_policy": "Owner weights; not tuned on holdout",
                  "metric_policy": "Macro query recall over all eligible positive Issues; MRR cutoff 5; known top-five precision at .35; uncertainty/missing never negative",
                  "category_policy": data["classification_policy"], "prototype_limit_per_category": 20,
                  "classifier_selection": "Owner threshold/margin grid evaluated with leave-one-cluster-out dev prototypes; best macro-F1 then higher threshold/margin. Final prototypes use all exposed dev only.",
                  "aggregation_selection": "Dev only: highest MRR@5, Recall@3, precision, then single/max/centroid preference. Constant candidates.",
                  "holdout_status": "NEW_CONSTRUCTED_SCENARIOS_PENDING_HUMAN_REVIEW_NOT_INDEPENDENT_REAL_WORLD"}
        for name, model in scorers.items():
            cached = [(row, classifier_scores(row, model, bank_for(dev, row["cluster_id"]))) for row in dev]
            trials = []
            for threshold in (0.35, 0.5, 0.65, 0.75, 0.8, 0.85, 0.9, 0.95):
                for margin in (0.02, 0.04, 0.08, 0.12):
                    predictions = [scores[0][1] if scores[0][0] >= threshold and scores[0][0]-scores[1][0] >= margin else None for row, scores in cached]
                    values = classification_metrics([row["expected_category"] for row, scores in cached], predictions, codes)
                    trials.append({"threshold": threshold, "margin": margin, "macro_f1": values["macro_f1"], "coverage": values["coverage"]})
            chosen = max(trials, key=lambda r: (r["macro_f1"], r["threshold"], r["margin"]))
            frozen["models"][name] = {"selected": {k: chosen[k] for k in ("threshold", "margin")}, "dev_loco_trials": trials, "model_version": model.version}
        dev_cases = snapshot_cases(data, split, events, "dev")
        predicted_dev = {r["description_id"]: api["classify"](api["ClassifyRequest"].model_validate(r["request"]), scorer,
            **frozen["models"]["e5"]["selected"], prototypes_by_code=bank).category_code for r in dev}
        for case in dev_cases:
            case["request"]["query"]["proposed_category_code"] = predicted_dev.get(case["query_id"])
        aggregation = {name: evaluate_snapshots(dev_cases, name, scorer, api) for name in ("e5_single", "e5_max", "e5_centroid")}
        frozen["dev_aggregation_results"] = {name: {k:v for k,v in values.items() if k != "details"} for name, values in aggregation.items()}
        frozen["selected_aggregation"] = max(aggregation, key=lambda name: (aggregation[name]["mrr_at_5"] or 0, aggregation[name]["recall_at_3"] or 0,
            aggregation[name]["scenario_precision_at_threshold"] or 0, {"e5_single":2,"e5_max":1,"e5_centroid":0}[name]))
        dump(freeze_path, frozen)  # No holdout inference/metrics before this point.
    result = {"dataset_version": data["dataset_version"], "dataset_sha256": digest(data), "split_sha256": digest(split),
              "source_registry_sha256": digest(sources),
              "frozen_configuration_sha256": digest(frozen), "ai_source_commit": api["commit"], "e5_execution": {"status":"RUN","version":scorer.version,"manifest":load(api["root"] / "model-manifest.json")},
              "source_sha256": source_hashes, "adapter_sha256": adapter_hashes, "python_version": sys.version.split()[0],
              "dependencies": {name: version(name) for name in ("pydantic","numpy","onnxruntime","tokenizers")},
              "dataset_counts": {"clusters":len(data["clusters"]),"descriptions":len(data["descriptions"]),"test_clusters":len(split["clusters"]["test"]),"test_descriptions":len(test),"dev_classification_rows":len(dev)},
              "label_source":"CONSTRUCTED_SCENARIO_REFERENCE_PENDING_HUMAN_REVIEW", "human_precision":None,
              "classification_target_policy": data["classification_policy"], "classification":{}, "duplicates":{},
              "selected_aggregation":frozen["selected_aggregation"], "operational_merge_trial": incorrect_merge_rate(events["trial_merges"]),
              "protocol_status":events["production_contract_status"],
              "limitation":"CP3 all exposed dev. New holdout constructed by evaluator, not independent real-world. New human review and independent annotation pending. No production transaction evidence."}
    predictions, query_categories = [], {}
    # Same frozen prototypes and owner classifier, comparing historical and CP4 thresholds
    # on ONE fixed CP4 set. Neither setting is selected using those outcomes.
    historical = {"e5":{"threshold":0.90,"margin":0.02},"lexical":{"threshold":0.95,"margin":0.12}}
    for name, model in scorers.items():
        config = frozen["models"][name]["selected"]
        values, predicted = evaluate_classifier(test, model, config, bank, api, codes)
        values["selected_config"] = config
        values["same_set_cp3_thresholds"], _ = evaluate_classifier(test, model, historical[name], bank, api, codes)
        values["historical_comparison_note"] = "Same CP4 inputs and current dev prototypes; threshold policy comparison only, not reproduction of historical CP3 metrics"
        result["classification"][name] = values
        for row, category in zip(test, predicted):
            predictions.append({"method":name,"description_id":row["description_id"],"language":row["language"],"expected":row["expected_category"],"predicted":category})
        if name == "e5": query_categories = {r["description_id"]:p for r,p in zip(test,predicted)}
    methods = ["location_only","location_category","tfidf","e5_single","e5_max","e5_centroid","semantic","semantic_location","semantic_time","without_location","without_time"]
    for group, _, _ in groups:
        cases = deepcopy(inputs[group])
        for case in cases:
            case["request"]["query"]["proposed_category_code"] = query_categories.get(case["query_id"])
            case["snapshot_sha256"] = digest(case["request"])
        values = {name:evaluate_snapshots(cases,name,scorer,api,frozen["duplicate_threshold"]) for name in methods}
        for position in range(len(cases)):
            candidate_sets = [v["details"][position]["candidate_issue_ids"] for v in values.values()]
            if any(ids != candidate_sets[0] for ids in candidate_sets):
                raise ValueError("Inconsistent candidate universe across methods")
        result["duplicates"][group] = values
    result["query_category_input"] = {"gold_used":False,"source":"frozen dev-trained owner E5 classifier","nonnull":sum(v is not None for v in query_categories.values()),"queries":len(query_categories)}
    # Source-count sensitivity: copy identical descriptions under new source IDs.
    # Max and centroid must not gain just from repeated identical text.
    sensitivity=[]
    for case in inputs["all"]:
        if not case["request"]["candidates"]: continue
        base=deepcopy(case);base["request"]["query"]["proposed_category_code"]=query_categories.get(case["query_id"])
        repeated=deepcopy(base)
        for c in base["request"]["candidates"]:
            repeated["request"]["candidates"].append({**c,"report_id":uid("replicated/"+c["report_id"])})
        for method in ("e5_max","e5_centroid"):
            a,sa=ranking_scores(base,method,scorer,api);b,sb=ranking_scores(repeated,method,scorer,api)
            if a != b or any(abs(sa[k]-sb[k])>1e-6 for k in a): raise ValueError("Repeated identical sources change aggregation")
        sensitivity.append(case["query_id"])
    result["source_count_sensitivity"]={"replicated_text_queries_checked":len(sensitivity),"max_and_centroid_identical_text_invariant":True,"limitation":"Max over varied texts still has multiple-opportunity bias; source-count subgroup is descriptive, not causal"}
    # Additional controlled replay checks are NEVER extra holdout metric samples.
    # Reuse the same warmed scorer to catch stale Issue membership across reverse.
    from datetime import timedelta
    from app.schemas import MultiSourceRequest
    from app.multisource import rank_issues
    boundary_events = []
    first_merge = next(e for e in events["events"] if e["kind"] == "MERGE" and e.get("reversed_at"))
    boundary_events += [("MERGE", first_merge["target"], first_merge["at"]),
                        ("REVERSE", first_merge["target"], first_merge["reversed_at"])]
    for label, status in (("CLOSE", "CLOSED"), ("REOPEN", "TRIAGED"), ("UNSUCCESSFUL_REPAIR", "IN_PROGRESS")):
        e = next(e for e in events["events"] if e["kind"] == "STATUS" and e["status"] == status)
        boundary_events.append((label, e["report"], e["at"]))
    by_id = {d["description_id"]: d for d in data["descriptions"]}
    probes = []
    for label, target, boundary in boundary_events:
        for offset in (-1, 1):
            moment = (aware(boundary) + timedelta(seconds=offset)).isoformat()
            pool = snapshot_cases(data, split, events, "test", as_of=moment)
            case = next(c for c in pool if by_id[c["query_id"]]["cluster_id"] == by_id[target]["cluster_id"] and c["query_id"] != target)
            req = api["ClassifyRequest"].model_validate({"description": case["request"]["query"]["description"], "allowed_categories": data["categories"]})
            config = frozen["models"]["e5"]["selected"]
            case["request"]["query"]["proposed_category_code"] = api["classify"](req, scorer, config["threshold"], config["margin"], bank).category_code
            case["snapshot_sha256"] = digest(case["request"])
            request = MultiSourceRequest.model_validate(case["request"])
            mapping = {c.report_id: c.issue_id for c in request.candidates}
            suggestions = rank_issues(request, scorer, 0)
            assert all(mapping[s.report_id] == s.issue_id for s in suggestions)
            assert len({s.issue_id for s in suggestions}) == len(suggestions)
            probes.append({"boundary": label, "side": "BEFORE" if offset < 0 else "AFTER",
                           "case": case, "suggestions": [s.model_dump(mode="json") for s in suggestions]})
    dump(output / "controlled-snapshot-probes.json", {"status": "PASS", "not_holdout_metric_samples": True, "probes": probes})
    result["controlled_snapshot_probes"] = {"status": "PASS", "n": len(probes),
        "boundaries": sorted({p["boundary"] for p in probes}), "included_in_holdout_metrics": False,
        "scope": "Actual owner ranker with one warmed E5 scorer; controlled scenario replay, not production transactions"}
    human=annotation_report(data,package)
    result["human_annotation"]={k:human[k] for k in ("annotation_type","missing_descriptions","human_agreement","batches")}
    dump(output/"human-annotation-status.json",human)
    dump(output/"metrics.json",result)
    csv_write(output/"classification-predictions.csv",list(predictions[0]),predictions)
    # Detailed errors remain private: deterministic first examples by method/task.
    texts={r["description_id"]:r["text"] for r in data["descriptions"]}
    lines=["# Private CP4 error analysis","",result["limitation"],""]
    for method,values in result["duplicates"]["all"].items():
        failures=[r for r in values["details"] if r["positive_count"] and not set(r["ranking"][:1]) & {k for k,v in r["relations"].items() if v=="DUPLICATE"}]
        false=[r for r in values["details"] if any(r["relations"][k]=="NON_DUPLICATE" for k in r["suggestions"])]
        lines.extend([f"## {method}",f"Retrieval failures: {len(failures)}; queries with false suggestions: {len(false)}."])
        for row in (failures[:2]+false[:2]):
            lines.append(json.dumps({"query_text":texts[row["query_id"]],**row},ensure_ascii=False))
    lines += ["## Misclassification / abstention"]
    for row in predictions:
        if row["predicted"]!=row["expected"] or row["predicted"] is None:
            lines.append(json.dumps({**row,"text":texts[row["description_id"]]},ensure_ascii=False))
    lines += ["## Eligibility and lifecycle cases","Semantic matches excluded as CLOSED are not negative targets. Different door components remain separate episodes. Reopen/unsuccessful repair stay same episode; completed repair followed by new failure is recurrence."]
    for case in inputs["all"]:
        interesting=[r for r in case["excluded"] if r["reason"]=="CLOSED_EFFECTIVE_ISSUE"]
        if interesting: lines.append(json.dumps({"query":case["query_id"],"closed":interesting,"active_merges":case["active_merge_ids"]},ensure_ascii=False))
    (output/"error-analysis.md").write_text("\n".join(lines)+"\n",encoding="utf8",newline="\n")
    summary=deepcopy(result)
    for values in summary["duplicates"].values():
        for row in values.values(): row.pop("details",None)
    summary["privacy"]="Aggregate only; complete references, requests, predictions and errors held outside repository"
    dump(shared/"metrics.json",summary)
    dump(shared/"frozen-experiment.json",frozen)
    dump(shared/"human-annotation-status.json",result["human_annotation"])
    dump(package/"dev/classification.json",dev)
    dump(package/"dev/prototypes.json",bank)
    # Only exposed dev data may be shared with model developers.
    dump(HERE/"dev/classification.json",dev)
    dump(HERE/"dev/prototypes.json",bank)
    metric_rows=[{"group":g,"method":m,**{k:v[k] for k in ("queries","eligible_positive_queries","recall_at_3","recall_at_5","mrr_at_5","scenario_precision_at_threshold","known_selected","uncertain_selected","queries_without_suggestions")}} for g,methods in summary["duplicates"].items() for m,v in methods.items()]
    csv_write(shared/"ranking-metrics.csv",list(metric_rows[0]),metric_rows)
    dump(shared/"validation.json",{"dataset":validate(data,sources),"candidate_sets_identical":True,"snapshot_input_sha256":input_fingerprint,"freeze_sha256":digest(frozen),"top_five_unique":True,"source_replication_check":result["source_count_sensitivity"]})
    print(json.dumps({"dataset":data["dataset_version"],"e5":"RUN","counts":result["dataset_counts"],"selected_aggregation":frozen["selected_aggregation"],"classification":{m:v["overall"] for m,v in result["classification"].items()},"ranking":{m:{k:v[k] for k in ("eligible_positive_queries","recall_at_3","recall_at_5","mrr_at_5","scenario_precision_at_threshold")} for m,v in summary["duplicates"]["all"].items()}},ensure_ascii=False,indent=2))
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, default=private_data_path())
    p.add_argument("--splits", type=Path)
    p.add_argument("--ai-source", type=Path, required=True)
    p.add_argument("--model-dir", type=Path)
    p.add_argument("--annotation-report", type=Path, help="Optional report from workflow.py annotations; always revalidated against raw inputs")
    p.add_argument("--record-adapter-revision", help="CP4 audit trail for implementation corrections after the first run; never permits config/data changes")
    p.add_argument("--output", type=Path, help="Private full-results directory; defaults beside the private dataset")
    p.add_argument("--shared-output", type=Path, default=HERE / "results", help="Aggregate results without held-out text or answer keys")
    args = p.parse_args()
    if args.data is None:
        p.error("Provide --data or VASTFIX_EVAL_DATA for authorized external data")
    run(args)
