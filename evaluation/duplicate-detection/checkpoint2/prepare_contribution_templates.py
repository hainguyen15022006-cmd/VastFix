"""Create blank per-member forms. Planned rows are NOT received contributions."""
import argparse
import csv
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Output already exists; never overwrite filled contributions")
    with (HERE / "dataset/contribution-template.csv").open(encoding="utf-8-sig", newline="") as stream:
        fields = next(csv.reader(stream))
    with (HERE / "labels-raw/assignments.csv").open(encoding="utf-8-sig", newline="") as stream:
        roster = list(csv.DictReader(stream))
    args.output.mkdir(parents=True)
    for person in dict.fromkeys(r["cluster_author"] for r in roster):
        planned = [r for r in roster if r["cluster_author"] == person]
        name = str(uuid5(NAMESPACE_URL, person))[:8] + ".csv"
        with (args.output / name).open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n"); writer.writeheader()
            for role in planned:
                for i in range(5):
                    row = dict.fromkeys(fields, "")
                    row.update(contributor=person, author=person, cluster_id=role["cluster_id"],
                               report_id=str(uuid5(NAMESPACE_URL, "vastfix/template/" + role["cluster_id"] + "/" + str(i))),
                               language="vi" if i < 4 else "en", collection_status="DRAFT", verification_status="NOT_VERIFIED")
                    writer.writerow(row)
        print(person, "->", name)
    (args.output / "README.txt").write_text(
        "BIỂU MẪU TRỐNG — KHÔNG PHẢI DỮ LIỆU ĐÃ THU THẬP\n"
        "Mỗi người điền file mang tên ở danh sách lệnh tạo; Công Thành có 4 cụm, người khác 1.\n"
        "Mỗi cụm: 4 diễn đạt Việt + 1 Anh; cùng đối tượng/lần hỏng. Điền đủ vị trí, category, nguồn.\n"
        "Chọn observed chỉ khi thật sự quan sát (timestamp có timezone); scenario cho tình huống được người tham gia xác nhận.\n"
        "Không gọi mô tả do AI soạn là quan sát thật. Không điền nhãn/người đọc/thời gian đọc thay người khác.\n"
        "Hard negative phải tham chiếu cluster khác có thật trong bộ đóng góp.\n"
        "Giữ DRAFT/NOT_VERIFIED khi chưa được nhận và kiểm. Công Thành tổng hợp/kiểm nguồn trước khi RECEIVED/VERIFIED.\n",
        encoding="utf-8")


if __name__ == "__main__":
    main()
