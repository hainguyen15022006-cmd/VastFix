"""Generate an explicitly AI-authored synthetic exercise, never a human pilot.

Reference labels are derived from the fictional scenario specifications. They are
proposals, not independent annotation. The real pilot and its gates stay intact.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5
from zipfile import ZipFile, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
ROOT = HERE / "synthetic-demo"
PEOPLE = ["Hải Anh", "Chúc", "Dương", "Sơn", "Thành Lê", "Công Thành", "Hoàng Anh"]
AUTHOR = "SYNTHETIC_CONSTRUCTION"
FIELDS = ["pair_id", "case_id", "query_id", "candidate_id", "query_description", "candidate_description",
          "query_location", "candidate_location", "label", "reason", "needed_information", "reviewer", "reviewed_at"]


def identifier(text):
    return str(uuid5(NAMESPACE_URL, "vastfix/cp2-synthetic-v1/" + text))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_csv(path, rows, fields):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n")
        writer.writeheader(); writer.writerows(rows)


def location_label(location):
    return " · ".join(str(location[key]) for key in ("building", "floor", "area", "detail") if location.get(key))


def build(spec):
    scenarios = spec["scenarios"]
    assert len(scenarios) == 10 and len({s["id"] for s in scenarios}) == 10
    groups = {s["id"]: s for s in scenarios}
    reports, clusters = [], []
    for s in scenarios:
        assert len(s["descriptions"]) == 5 and s["hard_negative"] != s["id"]
        clusters.append({"cluster_id": s["id"], "object_or_incident": s["object"] + " — " + s["incident"],
            "location": s["location"], "data_origin": "synthetic", "author": AUTHOR,
            "source": spec["origin"], "source_reference": "synthetic-demo/scenarios.json#" + s["id"],
            "observed_at": None, "independent_reviewers": [], "adjudicator": None,
            "collection_status": "DRAFT", "verification_status": "NOT_VERIFIED",
            "difficult_negative_cluster_id": s["hard_negative"]})
        for i, text in enumerate(s["descriptions"]):
            reports.append({"report_id": identifier(s["id"] + "/" + str(i)), "cluster_id": s["id"],
                "description": text, "language": "en" if i == 4 else "vi", "category_code": s["category"],
                "description_origin": "synthetic", "source_reference": "synthetic-demo/scenarios.json#" + s["id"],
                "author": AUTHOR, "created_at": None})
    by_id = {r["report_id"]: r for r in reports}
    cases, reference, rows = [], [], []

    def pair_rows(case_id, query, candidate_ids, proposed):
        for candidate_id in candidate_ids:
            candidate = by_id[candidate_id]
            qloc = query.get("location") or groups[query["cluster_id"]]["location"]
            rows.append({"pair_id": identifier(case_id + "/" + candidate_id), "case_id": case_id,
                "query_id": query["report_id"], "candidate_id": candidate_id,
                "query_description": query["description"], "candidate_description": candidate["description"],
                "query_location": location_label(qloc), "candidate_location": location_label(groups[candidate["cluster_id"]]["location"]),
                "label": "", "reason": "", "needed_information": "", "reviewer": "", "reviewed_at": ""})
        reference.append({"case_id": case_id, "query_id": query["report_id"], "relationships": proposed})

    for s in scenarios:
        for qi in (0, 4):
            case_id = identifier("case/" + s["id"] + "/" + str(qi))
            query = by_id[identifier(s["id"] + "/" + str(qi))]
            positives = [identifier(s["id"] + "/1"), identifier(s["id"] + ("/4" if qi == 0 else "/2"))]
            negative_groups = [s["hard_negative"], s["extra_negative"]]
            for other in scenarios:
                if other["id"] not in [s["id"], *negative_groups]:
                    negative_groups.append(other["id"])
                if len(negative_groups) == 4:
                    break
            candidates = positives + [identifier(cid + "/0") for cid in negative_groups]
            # Fixed shuffled ordering: never place all positives first by construction.
            candidates.sort(key=lambda rid: hashlib.sha256((case_id + rid).encode()).hexdigest())
            cases.append({"case_id": case_id, "query_id": query["report_id"], "candidate_ids": candidates, "label_status": "PENDING"})
            proposed = []
            for rid in candidates:
                cid = by_id[rid]["cluster_id"]
                same = cid == s["id"]
                proposed.append({"candidate_id": rid, "label": "DUPLICATE" if same else "NOT_DUPLICATE",
                    "reason": ("Cùng đối tượng và cùng lần hỏng theo đặc tả giả lập: " + s["facts"]) if same else
                              ("Hai incident/thiết bị được định nghĩa độc lập trong kịch bản. Nguồn: " + s["facts"] + " Đối chiếu: " + groups[cid]["facts"])})
            pair_rows(case_id, query, candidates, proposed)

    challenges = []
    for u in spec["uncertain_queries"]:
        loc = dict(groups[u["location_scenario"]]["location"])
        if u["id"] != "U03":
            loc["detail"] = "Chưa xác định thiết bị/điểm lỗi cụ thể"
        query = {"report_id": identifier(u["id"]), "description": u["description"], "language": "vi", "location": loc,
                 "category_code": u["category"], "created_at": None}
        candidates = [identifier(cid + "/0") for cid in [*u["uncertain_scenarios"], *u["negative_scenarios"]]]
        proposed = [{"candidate_id": rid, "label": "UNCERTAIN" if by_id[rid]["cluster_id"] in u["uncertain_scenarios"] else "NOT_DUPLICATE",
                     "reason": u["needed_information"] if by_id[rid]["cluster_id"] in u["uncertain_scenarios"] else "Khác thiết bị/loại sự cố/vị trí trong bối cảnh giả lập."} for rid in candidates]
        case_id = identifier("challenge/" + u["id"])
        challenges.append({"case_id": case_id, "query": query, "candidate_ids": candidates, "label_status": "PENDING"})
        pair_rows(case_id, query, candidates, proposed)
    dataset = {"schema_version": 1, "dataset_version": spec["version"], "clusters": clusters, "reports": reports, "cases": cases}
    answer = {"label_origin": "AI_PROPOSED_SYNTHETIC_REFERENCE", "human_reviewed_cases": 0,
              "method": "Derived from explicit fictional scenario specifications; not independent annotation or field ground truth.", "cases": reference}
    return dataset, challenges, answer, rows


def export(spec, out):
    out = Path(out)
    dataset, challenges, reference, rows = build(spec)
    write_json(out / "dataset-unlabelled.json", dataset)
    write_json(out / "challenges-unlabelled.json", challenges)
    write_json(out / "ai-reference-DO-NOT-SEND-BEFORE-REVIEW.json", reference)
    desc = [{"report_id": r["report_id"], "description": r["description"], "language": r["language"],
             "location": location_label(next(c["location"] for c in dataset["clusters"] if c["cluster_id"] == r["cluster_id"])),
             "category": r["category_code"], "origin": "AI_GENERATED_SYNTHETIC"} for r in dataset["reports"]]
    write_csv(out / "50-descriptions.csv", desc, list(desc[0]))
    cases = list(dict.fromkeys(r["case_id"] for r in rows))
    loads = {name: 0 for name in PEOPLE}; packs = {name: [] for name in PEOPLE}; planned = []
    for i, case_id in enumerate(cases):
        case_rows = [r for r in rows if r["case_id"] == case_id]
        ordered = sorted(PEOPLE, key=lambda n: (loads[n], (PEOPLE.index(n) - i) % len(PEOPLE)))
        first, second, third = ordered[:3]
        planned.append({"case_id": case_id, "reviewer_1": first, "reviewer_2": second, "adjudicator_if_needed": third,
                        "pairs": len(case_rows), "status": "PLANNED_NOT_COMPLETED"})
        for name in (first, second):
            loads[name] += len(case_rows)
            packs[name] += [dict(r, reviewer=name) for r in case_rows]
    write_csv(out / "review-plan.csv", planned, list(planned[0]))
    instructions = (ROOT / "HUONG_DAN_DOC_NHAN.txt").read_text(encoding="utf-8")
    files = []
    for i, name in enumerate(PEOPLE, 1):
        path = out / "blind-review" / f"{i:02d}.csv"
        write_csv(path, packs[name], FIELDS); files.append({"name": name, "file": path.name, "pairs": loads[name], "status": "NOT_REVIEWED"})
    write_csv(out / "blind-review/index.csv", files, list(files[0]))
    (out / "blind-review/README.txt").write_text(instructions, encoding="utf-8")
    with ZipFile(out / "VastFix_CP2_Goi_doc_nhan.zip", "w", ZIP_DEFLATED) as archive:
        for path in sorted((out / "blind-review").iterdir()):
            archive.write(path, path.name)
    write_json(out / "provenance.json", {"origin": spec["origin"], "author": AUTHOR, "observed_records": 0,
        "human_reviewed_cases": 0, "reports": len(dataset["reports"]), "clusters": len(dataset["clusters"]),
        "ranking_queries": len(dataset["cases"]), "uncertain_queries": len(challenges), "proposed_pairs": len(rows),
        "reviewer_pair_assignments": sum(loads.values()), "notice": spec["notice_vi"],
        "spec_sha256": hashlib.sha256((ROOT / "scenarios.json").read_bytes()).hexdigest()})
    return {"clusters": 10, "descriptions": 50, "ranking_queries": 20, "challenge_queries": 3,
                      "proposed_pairs": len(rows), "planned_review_load": loads, "human_labels": 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="Explicit destination for disposable regression exercise")
    args = parser.parse_args()
    spec = json.loads((ROOT / "scenarios.json").read_text(encoding="utf-8"))
    print(json.dumps(export(spec, args.output), ensure_ascii=False))


if __name__ == "__main__":
    main()
