"""Xuất vài query/candidate CP1 đã bỏ toàn bộ nhãn để minh họa packet."""

import argparse
import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from reference_fixture import load_fixture

HERE = Path(__file__).resolve().parent
CP1_DATA = HERE.parent / "dataset.json"
DEFAULT_OUTPUT = HERE / "examples" / "query-candidates.json"
CASE_IDS = ("C03", "C05", "C10", "C16")


def build(data):
    reports = {row["report_id"]: row for row in data["reports"]}
    examples = []
    for case in data["cases"]:
        if case["case_id"] not in CASE_IDS:
            continue
        query = reports[case["query_id"]]
        def packet_report(row):
            return {key: row[key] for key in ("report_id", "description", "language", "category_code", "location", "created_at", "issue_status")}
        examples.append({
            "case_id": case["case_id"], "provenance": "CP1_SYNTHETIC_EXAMPLE_NOT_PILOT",
            "query": packet_report(query),
            "candidates": [packet_report(reports[report_id]) for report_id in case["candidate_ids"]],
        })
    assert {entry["case_id"] for entry in examples} == set(CASE_IDS)
    return {"notice_vi": "Ví dụ cấu trúc gán nhãn; fixture tổng hợp. Trường nhãn và incident_key đã bị loại.",
            "examples": examples}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=CP1_DATA)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    result = build(load_fixture(args.data) if args.data == CP1_DATA else json.loads(args.data.read_text(encoding="utf-8")))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(result['examples'])} unlabeled synthetic examples")


if __name__ == "__main__":
    main()
