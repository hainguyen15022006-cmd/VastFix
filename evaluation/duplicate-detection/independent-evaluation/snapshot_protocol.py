"""Controlled historical Issue projections, separate from production API behavior.

No labels enter request construction. Reference relations are attached afterwards.
Report text is immutable. Merge edges remap sources; reverse removes that edge.
"""
from collections import Counter
from statistics import mean

from workflow import aware, digest, reference_relation, uid, validate_split


def validate_events(data, splits, manifest):
    rows = {r["description_id"]: r for r in data["descriptions"]}
    subsets = {key: name for name, ids in splits["descriptions"].items() for key in ids}
    seen = set()
    merges = []
    for event in manifest["events"]:
        if event["event_id"] in seen:
            raise ValueError("Duplicate event ID")
        seen.add(event["event_id"])
        at = aware(event["at"])
        if event.get("evidence_type") != "SCENARIO":
            raise ValueError("This provisional replay accepts scenario events only")
        ids = [event["report"]] if event["kind"] == "STATUS" else [event["source"], event["target"]]
        if event["kind"] not in {"MERGE", "STATUS"} or not set(ids) <= rows.keys():
            raise ValueError("Unknown event kind/report")
        if any(aware(rows[key]["simulated_created_at"]) > at for key in ids):
            raise ValueError("Event predates report")
        if event["kind"] == "STATUS":
            if event["status"] not in {"SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW", "CLOSED"}:
                raise ValueError("Invalid status")
            continue
        if ids[0] == ids[1] or len({subsets[k] for k in ids}) != 1:
            raise ValueError("Self merge or event split leakage")
        end = aware(event["reversed_at"]) if event.get("reversed_at") else None
        if end and end <= at:
            raise ValueError("Reverse must follow merge")
        merges.append(event)
    # Check the entire timeline, including boundaries, rather than only queried snapshots.
    for moment in sorted({e[k] for e in merges for k in ("at", "reversed_at") if e.get(k)}):
        active = [e for e in merges if aware(e["at"]) <= aware(moment) and
                  (not e.get("reversed_at") or aware(moment) < aware(e["reversed_at"]))]
        sources = [e["source"] for e in active]
        if len(sources) != len(set(sources)) or set(sources) & {e["target"] for e in active}:
            raise ValueError("Active merge graph must be a one-level star, no chains/cycles")


def snapshot_cases(data, splits, manifest, subset="test", query_language=None, candidate_language=None, as_of=None):
    from run_evaluation import location
    validate_split(data, splits)
    validate_events(data, splits, manifest)
    rows = sorted((r for r in data["descriptions"] if r["description_id"] in splits["descriptions"][subset]),
                  key=lambda r: r["description_id"])
    clusters = {c["cluster_id"]: c for c in data["clusters"]}
    cases = []
    for query in rows:
        if query_language and query["language"] != query_language:
            continue
        query_time = as_of or query["simulated_created_at"]
        time = aware(query_time)
        if aware(query["simulated_created_at"]) > time:
            continue  # Explicit replay probes cannot query reports that do not yet exist.
        active = {e["source"]: e for e in manifest["events"] if e["kind"] == "MERGE" and aware(e["at"]) <= time and
                  (not e.get("reversed_at") or time < aware(e["reversed_at"]))}
        statuses = {}
        for row in rows:
            c = clusters.get(row["cluster_id"], {})
            repaired = c.get("simulated_repaired_at")
            statuses[row["description_id"]] = "CLOSED" if repaired and aware(repaired) <= time else "SUBMITTED"
        for event in sorted(manifest["events"], key=lambda e: (aware(e["at"]), e["event_id"])):
            if event["kind"] == "STATUS" and aware(event["at"]) <= time:
                statuses[event["report"]] = event["status"]
        candidates, excluded, source_map = [], [], {}
        source_rows = {}
        for row in rows:
            key = row["description_id"]
            target = active[key]["target"] if key in active else key
            effective = uid("effective-issue/" + target)
            reason = None
            if key == query["description_id"]:
                reason = "SELF_MATCH"
            elif aware(row["simulated_created_at"]) > time:
                reason = "FUTURE_CANDIDATE"
            elif statuses[target] == "CLOSED":
                reason = "CLOSED_EFFECTIVE_ISSUE"
            elif row["building"] != query["building"]:
                reason = "DIFFERENT_BUILDING_BACKEND_SCOPE"
            elif candidate_language and row["language"] != candidate_language:
                reason = "LANGUAGE_PROTOCOL_FILTER"
            if reason:
                excluded.append({"report_id": key, "origin_issue_id": uid("effective-issue/" + key),
                                 "effective_issue_id": effective, "reason": reason,
                                 "semantic_relation": reference_relation(query, row)})
                continue
            # Active source Issue is hidden independently, but its Report is a legitimate
            # source of the target under the provisional CP4 contract.
            source_map[key] = {"origin_issue_id": uid("effective-issue/" + key), "effective_issue_id": effective,
                               "mapping_reason": "ACTIVE_MERGED_SOURCE" if key in active else "ORIGIN_ISSUE"}
            source_rows[key] = row
            candidates.append({"report_id": key, "issue_id": effective, "description": row["text"],
                               "category_code": row["category_code"], "location": location(row),
                               "created_at": row["simulated_created_at"]})
        issue_relations = {}
        for issue in sorted({c["issue_id"] for c in candidates}):
            relations = {reference_relation(query, source_rows[c["report_id"]]) for c in candidates if c["issue_id"] == issue}
            issue_relations[issue] = next(iter(relations)) if len(relations) == 1 else "UNCERTAIN"
        request = {"request_id": uid(f"snapshot/{subset}/{query['description_id']}/{candidate_language}"),
                   "query_time": query_time, "query": {"description": query["text"],
                   "proposed_category_code": None, "location": location(query)}, "candidates": candidates, "limit": 5}
        cases.append({"query_id": query["description_id"], "query_language": query["language"],
                      "query_episode": clusters.get(query["cluster_id"], {}).get("episode_id"),
                      "dataset_version": data["dataset_version"], "snapshot_sha256": digest(request),
                      "request": request, "relations": issue_relations,
                      "eligible_positive_issue_ids": sorted(k for k, v in issue_relations.items() if v == "DUPLICATE"),
                      "excluded": excluded, "source_mapping": source_map,
                      "active_merge_ids": sorted(e["event_id"] for e in active.values()),
                      "effective_statuses": {k: statuses[k] for k in source_map},
                      "missing_location": [k for k in ("floor", "area") if not query[k]]})
    return cases


def ranking_scores(case, method, scorer, api):
    """Every method sees the same effective Issue set; only representation differs."""
    from app.multisource import rank_issues
    from app.schemas import MultiSourceRequest
    request = MultiSourceRequest.model_validate(case["request"])
    groups = {}
    for source in sorted(request.candidates, key=lambda c: (c.created_at, c.report_id.lower())):
        groups.setdefault(source.issue_id, []).append(source)
    if method in {"location_only", "location_category", "tfidf"}:
        if method == "tfidf":
            values = api["tfidf"](request.query.description, [c.description for c in request.candidates])
        else:
            values = [0.8 * api["location_similarity"](request.query.location, c.location)[0] +
                      0.2 * bool(method == "location_category" and request.query.proposed_category_code and
                                 request.query.proposed_category_code == c.category_code) for c in request.candidates]
        scores = {}
        for c, value in zip(request.candidates, values, strict=True):
            scores[c.issue_id] = max(scores.get(c.issue_id, 0.0), value)
        return sorted(scores, key=lambda k: (-scores[k], k))[:5], scores
    options = {}
    adapted = scorer
    if method == "e5_single":
        request = request.model_copy(update={"candidates": [v[0] for v in groups.values()]})
    if method == "e5_centroid":
        ids = sorted(groups)
        values = scorer.centroid_similarities(request.query.description, [[c.description for c in groups[k]] for k in ids])
        by_issue = dict(zip(ids, values, strict=True))
        class Centroid:
            reason_threshold = scorer.reason_threshold

            def similarities(self, query, texts):
                return [by_issue[c.issue_id] for c in request.candidates]
        adapted = Centroid()
    elif method in {"semantic", "semantic_location", "semantic_time"}:
        values = scorer.similarities(request.query.description, [c.description for c in request.candidates])
        scores = {}
        for c, value in zip(request.candidates, values, strict=True):
            semantic = value
            if method == "semantic_location":
                value += 0.2 * api["location_similarity"](request.query.location, c.location)[0]
            if method == "semantic_time":
                age = (request.query_time - c.created_at).total_seconds() / 86400
                value += 0.05 * 2 ** (-age / 7)
            # Keep the owner's .60 semantic weight; no redistribution in ablations.
            value = round(0.6 * semantic + value - semantic, 6)
            scores[c.issue_id] = max(scores.get(c.issue_id, 0.0), value)
        return sorted(scores, key=lambda k: (-scores[k], k))[:5], scores
    elif method == "without_location":
        options["use_location"] = False
    elif method == "without_time":
        options["use_time"] = False
    suggestions = rank_issues(request, adapted, 0, **options)
    order = [r.issue_id for r in suggestions]
    if len(order) != len(set(order)) or not set(order) <= set(case["relations"]):
        raise ValueError("Model returned duplicate/ineligible effective Issues")
    return order, {r.issue_id: r.score for r in suggestions}


def evaluate_snapshots(cases, method, scorer, api, threshold=0.35):
    recalls, details = [], []
    counts = Counter()
    source_count = Counter()
    for case in cases:
        positive = set(case["eligible_positive_issue_ids"])
        order, scores = ranking_scores(case, method, scorer, api)
        selected = [key for key in order if scores[key] >= threshold]
        relations = case["relations"]
        if positive:
            rank = next((i for i, k in enumerate(order, 1) if k in positive), None)
            recalls.append((len(set(order[:3]) & positive) / len(positive), len(set(order) & positive) / len(positive), 1 / rank if rank else 0))
        counts["positive_candidates"] += len(positive)
        counts["candidate_issues"] += len(relations)
        counts["queries_without_candidates"] += not relations
        counts["queries_without_suggestions"] += not selected
        counts["uncertain_candidates"] += sum(v == "UNCERTAIN" for v in relations.values())
        counts["known_selected"] += sum(relations[k] != "UNCERTAIN" for k in selected)
        counts["positive_selected"] += sum(relations[k] == "DUPLICATE" for k in selected)
        counts["uncertain_selected"] += sum(relations[k] == "UNCERTAIN" for k in selected)
        counts["queries_with_excluded_semantic_positive"] += any(r["semantic_relation"] == "DUPLICATE" and r["reason"] != "SELF_MATCH" for r in case["excluded"])
        counts["unassessable_queries"] += not positive and (not relations or any(v == "UNCERTAIN" for v in relations.values()))
        groups = Counter(c["issue_id"] for c in case["request"]["candidates"])
        for key in selected:
            source_count[str(groups[key])] += 1
        details.append({"query_id": case["query_id"], "candidate_issue_ids": sorted(relations),
                        "positive_count": len(positive), "ranking": order, "scores": scores,
                        "suggestions": selected, "relations": relations,
                        "source_counts": dict(groups), "snapshot_sha256": case["snapshot_sha256"]})
    return {"status": "RUN_PRELIMINARY_SCENARIO_LABELS_PENDING_HUMAN_REVIEW", "queries": len(cases),
            "eligible_positive_queries": len(recalls), "queries_without_eligible_positives": len(cases) - len(recalls),
            **{k: counts[k] for k in ("positive_candidates", "candidate_issues", "queries_without_candidates", "queries_without_suggestions", "uncertain_candidates", "known_selected", "positive_selected", "uncertain_selected", "queries_with_excluded_semantic_positive", "unassessable_queries")},
            "recall_at_3": mean(r[0] for r in recalls) if recalls else None,
            "recall_at_5": mean(r[1] for r in recalls) if recalls else None,
            "mrr_at_5": mean(r[2] for r in recalls) if recalls else None,
            "scenario_precision_at_threshold": counts["positive_selected"] / counts["known_selected"] if counts["known_selected"] else None,
            "human_precision": None, "threshold": threshold, "selected_by_source_count": dict(source_count),
            "excluded_reasons": dict(Counter(r["reason"] for c in cases for r in c["excluded"])),
            "warning": "Small constructed holdout; dependent paraphrases; no independent human labels or real-world accuracy claim.",
            "details": details}


def incorrect_merge_rate(merges):
    """Count confirmed incorrect reversals, never all reverse operations/suggestions."""
    ids = [r["merge_id"] for r in merges]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate merge transaction")
    wrong = 0
    for row in merges:
        aware(row["merged_at"])
        if row.get("reversed_at"):
            if aware(row["reversed_at"]) <= aware(row["merged_at"]):
                raise ValueError("Reverse predates merge")
            if not row.get("reversal_reason"):
                raise ValueError("Reverse requires reason")
        if row.get("confirmed_incorrect"):
            if not row.get("confirmation_evidence") or not row.get("confirmed_by"):
                raise ValueError("Incorrect merge requires real confirmation/evidence")
            wrong += bool(row.get("reversed_at"))
    return {"merges": len(merges), "confirmed_incorrect_reversed_merges": wrong,
            "incorrect_merge_rate": wrong / len(merges) if merges else None,
            "status": "CALCULATED" if merges else "N/A_NO_TRIAL_TRANSACTIONS"}
