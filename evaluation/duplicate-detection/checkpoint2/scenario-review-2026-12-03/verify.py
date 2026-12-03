"""Read-only integrity check for the unverified scenario/reference-label snapshot."""
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path
from uuid import UUID
from zipfile import ZipFile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sheet_cells(archive, sheet):
    result = {}
    xml = ET.fromstring(archive.read(f"xl/worksheets/sheet{sheet}.xml"))
    for cell in xml.findall(".//s:c", NS):
        value = cell.find("s:v", NS)
        result[cell.get("r")] = value.text if value is not None else None
    return result


def main():
    hashes = json.loads((ROOT / "files.sha256.json").read_text(encoding="utf-8"))
    for name, expected in hashes.items():
        path = ROOT / name
        require(path.is_file() and digest(path) == expected, f"Changed/missing snapshot file: {name}")

    descriptions = ROOT / "descriptions"
    labels = ROOT / "label-proposals"
    source = descriptions / "50_mo_ta_C01_C10_BAN_NHAP.csv"
    reports = read_csv(source)
    by_id = {r["report_id"]: r for r in reports}
    require(len(reports) == len(by_id) == 50, "Expected 50 unique reports")
    require(Counter(r["cluster_id"] for r in reports) == {f"C{i:02d}": 5 for i in range(1, 11)}, "Wrong cluster counts")
    require(Counter(r["language"] for r in reports) == {"vi": 40, "en": 10}, "Wrong language counts")
    require(Counter(r["building"] for r in reports) == {"A21": 25, "2H": 25}, "Wrong building counts")
    require(all(r["scenario_role_status"] == "FICTIONAL_NOT_INTERVIEWED" and not r["observed_at"] and r["verification_status"] == "NOT_VERIFIED" for r in reports), "Scenario status changed")
    manifest = json.loads((labels / "manifest.json").read_text(encoding="utf-8"))
    require(digest(source) == manifest["source_approved_csv_sha256"], "Label reference uses a different description version")
    rows = read_csv(labels / "980_cap_nhan_tham_khao.csv")
    pairs = {r["pair_id"]: r for r in rows}
    require(len(rows) == len(pairs) == 980, "Expected 980 unique directed pairs")
    require(Counter(r["proposed_label"] for r in rows) == {"DUPLICATE": 80, "NOT_DUPLICATE": 900}, "Wrong proposal counts")
    cases = defaultdict(list)
    languages = defaultdict(Counter)
    blank_fields = ["group_check_label", "group_check_reason", "human_checker", "actual_checked_at"]
    for row in rows:
        UUID(row["pair_id"])
        q, c = by_id[row["query_id"]], by_id[row["candidate_id"]]
        require(q["report_id"] != c["report_id"], "Self-comparison found")
        require(row["query_description"] == q["description"] and row["candidate_description"] == c["description"], "Changed report wording")
        require(row["label_origin"] == "ASSISTANT_PROPOSED_SCENARIO_REFERENCE" and row["human_review_status"] == "NOT_REVIEWED", "Proposals must not become human readings")
        require(all(not row[k] for k in blank_fields), "Human inputs were filled in the immutable reference snapshot")
        require(bool(row["reason"]), "Missing proposal reason")
        cases[row["case_id"]].append(row)
        languages[q["language"] + "-" + c["language"]][row["proposed_label"]] += 1
    require(len(cases) == 20, "Expected 20 queries")
    for entries in cases.values():
        query_ids = {r["query_id"] for r in entries}
        require(len(query_ids) == 1 and len(entries) == 49, "Wrong candidate count")
        require({r["candidate_id"] for r in entries} == set(by_id) - query_ids, "Missing or unexpected candidate")
        require(sum(r["proposed_label"] == "DUPLICATE" for r in entries) == 4, "Wrong positive count for query")

    planned = {r["case_id"]: r for r in read_csv(labels / "Phan_chia_de_nhom_kiem.csv")}
    recipients = defaultdict(set)
    assignments = 0
    for entry in read_csv(labels / "Danh_sach_file.csv"):
        name = entry["planned_recipient"]
        personal = read_csv(labels / entry["file"])
        require(len(personal) == int(entry["proposed_rows"]), "Wrong individual file size")
        require(entry["human_readings_completed"] == "0", "Reference copies are not completed readings")
        for row in personal:
            require(row["planned_recipient"] == name, "Wrong planned recipient")
            require({k: v for k, v in row.items() if k != "planned_recipient"} == pairs[row["pair_id"]], "Individual copy differs from master")
            plan = planned[row["case_id"]]
            require(plan["recipient_1"] != plan["recipient_2"] and name in {plan["recipient_1"], plan["recipient_2"]}, "Wrong assignment")
            require(name not in recipients[row["pair_id"]], "Duplicate copy for the same recipient")
            recipients[row["pair_id"]].add(name)
            assignments += 1
    require(assignments == 1960 and len(recipients) == 980 and set(map(len, recipients.values())) == {2}, "Wrong pair coverage across individual files")

    with ZipFile(labels / "VastFix_C01_C10_Nhan_tham_khao.xlsx") as archive:
        require(archive.testzip() is None, "Invalid workbook archive")
        summary, sheet = sheet_cells(archive, 1), sheet_cells(archive, 2)
        require([float(summary[k]) for k in ["B9", "B10", "B11", "B12"]] == [80, 900, 0, 0], "Wrong saved totals")
        for number, row in enumerate(rows, 7):
            expected = [row["case_id"], row["query_description"], row["candidate_description"], row["proposed_label_vi"], row["reason"], None, None, None, None, row["query_location"], row["candidate_location"], row["pair_id"], row["query_id"], row["candidate_id"]]
            for column, value in zip("ABCDEFGHIJKLMN", expected):
                actual = sheet.get(f"{column}{number}")
                require(actual == value or value is None and actual == "", f"Workbook/CSV mismatch at {column}{number}")
        native = ET.fromstring(archive.read("xl/tables/table1.xml"))
        require(native.get("ref") == "A6:N986" and native.find("s:autoFilter", NS) is not None, "Workbook filter missing")
    for file in (ROOT / "downloads").glob("*.zip"):
        with ZipFile(file) as archive:
            require(archive.testzip() is None, f"Invalid download ZIP: {file.name}")
    require(manifest["independent_human_readings"] == manifest["human_reviewed_cases"] == 0, "Human review state changed")
    print(json.dumps({"status": "PASS", "snapshot_files": len(hashes), "descriptions": 50, "queries": 20, "directed_pairs": 980,
                      "labels": {"DUPLICATE": 80, "NOT_DUPLICATE": 900}, "assigned_proposal_copies": assignments,
                      "independent_human_readings": 0, "english_english_duplicate_candidates": languages["en-en"]["DUPLICATE"],
                      "notice": "Unverified scenarios and assistant-proposed labels only. No pilot data or human labels were written."}, ensure_ascii=False))


if __name__ == "__main__":
    main()
