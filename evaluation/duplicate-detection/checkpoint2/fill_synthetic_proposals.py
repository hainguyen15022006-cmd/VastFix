"""Fill seven assigned drafts from one AI reference, never human review records."""
import argparse
from collections import Counter
import csv
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from build_synthetic_pack import AUTHOR, FIELDS, ROOT, write_csv, write_json

ORIGIN = "AI_PROPOSED_SYNTHETIC_REFERENCE"
EXTRA_FIELDS = ["planned_recipient", "label_vi", "label_origin", "human_review_status", "ai_generated_at"]
LABEL_VI = {"DUPLICATE": "Trùng sự cố", "NOT_DUPLICATE": "Không trùng sự cố", "UNCERTAIN": "Chưa đủ thông tin"}


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def generate(base, output, generated_at):
    if datetime.fromisoformat(generated_at.replace("Z", "+00:00")).tzinfo is None:
        raise ValueError("AI generation timestamp must include a timezone")
    reference_path = base / "ai-reference-DO-NOT-SEND-BEFORE-REVIEW.json"
    reference = json.loads(reference_path.read_text(encoding="utf-8"))
    if reference["label_origin"] != ORIGIN or reference["human_reviewed_cases"] != 0:
        raise ValueError("Expected the explicitly AI-proposed synthetic reference")
    lookup = {(case["case_id"], rel["candidate_id"]): rel
              for case in reference["cases"] for rel in case["relationships"]}
    people, master, index = [], {}, []
    output.mkdir(parents=True, exist_ok=True)
    for person in read_csv(base / "blind-review/index.csv"):
        rows = []
        for original in read_csv(base / "blind-review" / person["file"]):
            proposed = lookup[(original["case_id"], original["candidate_id"])]
            row = dict(original, label=proposed["label"], reason=proposed["reason"],
                       needed_information=proposed["reason"] if proposed["label"] == "UNCERTAIN" else "",
                       reviewer=AUTHOR, reviewed_at="", planned_recipient=person["name"],
                       label_vi=LABEL_VI[proposed["label"]], label_origin=ORIGIN,
                       human_review_status="NOT_REVIEWED", ai_generated_at=generated_at)
            rows.append(row)
            master.setdefault(row["pair_id"], dict(row, planned_recipient="Bản tổng hợp"))
        filename = Path(person["file"]).stem + "_AI_DRAFT.csv"
        write_csv(output / filename, rows, FIELDS + EXTRA_FIELDS)
        people.append({"recipient": person["name"], "file": filename, "rows": rows})
        index.append({"planned_recipient": person["name"], "file": filename, "filled_rows": len(rows),
                      "actual_author": AUTHOR, "status": "AI_DRAFT_NOT_HUMAN_REVIEW"})
    write_csv(output / "index.csv", index, list(index[0]))
    write_csv(output / "132-cap-nhan-de-xuat-AI.csv", list(master.values()), FIELDS + EXTRA_FIELDS)
    manifest = {"origin": ORIGIN, "actual_author": AUTHOR, "ai_generated_at": generated_at,
                "reference_sha256": hashlib.sha256(reference_path.read_bytes()).hexdigest(),
                "recipients": len(people), "filled_assignment_rows": sum(len(p["rows"]) for p in people),
                "unique_pairs": len(master), "unique_pair_label_counts": dict(Counter(r["label"] for r in master.values())),
                "independent_ai_sources": 1, "human_reviewed_cases": 0,
                "received_valid_individual_human_readings": 0, "observed_records": 0,
                "notice": "The two assigned copies of each label come from ONE AI source. They are not independent readings or human agreement."}
    write_json(output / "manifest.json", manifest)
    write_json(output / "proposals.json", {"manifest": manifest, "people": people})
    (output / "README.txt").write_text(
        "VastFix CP2 — 7 bản nháp AI đã điền\n\n"
        "Người nhận xem index.csv để chọn file. Mỗi file có mô tả nguồn, mô tả đối chiếu, vị trí, nhãn đề xuất, lý do và thông tin cần hỏi thêm.\n"
        "DUPLICATE = cùng sự cố; NOT_DUPLICATE = khác sự cố; UNCERTAIN = chưa đủ thông tin.\n\n"
        "Tổng cộng 264 dòng phân công của 132 cặp. Hai bản của mỗi cặp cùng lấy từ MỘT nguồn AI, nên không phải hai lượt đọc độc lập và không được dùng để tính mức đồng thuận giữa người.\n"
        "Tên các bạn là người nhận dự kiến (planned_recipient). Người điền thực tế (reviewer) là AI assistant. reviewed_at để trống; ai_generated_at chỉ là thời gian AI tạo bản nháp.\n"
        "Toàn bộ bối cảnh là giả lập. Chưa có quan sát thực địa hoặc lượt đọc độc lập của thành viên. Các bản trống và pilot chính được giữ nguyên.\n\n"
        "Dùng bản này để thảo luận hoặc đối chiếu. Nếu đã xem đáp án thì lượt kiểm sau đó là kiểm có hỗ trợ AI; muốn đánh giá độc lập cần bộ cặp chưa từng xem đáp án. Không sửa tên reviewer/thời gian để biến bản AI thành phiếu đọc độc lập.\n"
        "132-cap-nhan-de-xuat-AI.csv là bản tổng hợp mỗi cặp đúng một lần, dành cho Công Thành. Các cặp UNCERTAIN giữ nguyên nhãn và ghi rõ thông tin cần bổ sung.\n",
        encoding="utf-8")
    with ZipFile(output / "VastFix_CP2_7_Ban_nhap_AI_da_dien.zip", "w", ZIP_DEFLATED) as archive:
        for path in sorted(output.iterdir()):
            if path.suffix in {".csv", ".txt", ".json"} and path.name != "proposals.json":
                archive.write(path, path.name)
    return {"manifest": manifest, "people": people}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "generated/ai-filled-drafts")
    parser.add_argument("--generated-at", default=datetime.now(timezone.utc).isoformat())
    args = parser.parse_args()
    print(json.dumps(generate(ROOT / "generated", args.output, args.generated_at)["manifest"], ensure_ascii=False))


if __name__ == "__main__":
    main()
