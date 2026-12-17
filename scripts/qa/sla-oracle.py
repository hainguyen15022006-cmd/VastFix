#!/usr/bin/env python3
"""Bộ tính hạn SLA tham chiếu (oracle) cho QA CP4 — chỉ dùng thư viện chuẩn.

Lịch mẫu (giả định QA, CHƯA phải lịch chính thức — điểm cần khóa O9):
  * Giờ làm việc T2–T6, 08:00–12:00 và 13:00–17:00 giờ Việt Nam (UTC+7, không DST).
  * Ngày nghỉ giả định: 01/01/2027.
  * P0: 4 giờ liên tục (giờ đồng hồ, không theo lịch).
  * P1: 480 phút làm việc; P2: 1440 phút làm việc.
  * Mốc tính = thời điểm bắt đầu chu kỳ (submittedAt, hoặc thời điểm reopen cho chu kỳ mới).
    Đổi ưu tiên KHÔNG đổi mốc (S09).
  * Biên: nếu phút cuối rơi đúng cuối một ca (12:00 hoặc 17:00) thì hạn là đúng mốc đó,
    không đẩy sang đầu ca kế tiếp (S02 → 12:00, S05/S10 → 17:00).

Chạy:  python scripts/qa/sla-oracle.py          (tự assert S01–S12, S09, S14 rồi in bảng)
       python scripts/qa/sla-oracle.py --json   (in thêm JSON)
"""
from __future__ import annotations

import json
import sys
from datetime import date, datetime, time, timedelta, timezone

VN = timezone(timedelta(hours=7), "ICT")
SHIFTS = ((time(8, 0), time(12, 0)), (time(13, 0), time(17, 0)))
HOLIDAYS = {date(2027, 1, 1)}
BUSINESS_MINUTES = {"P1": 480, "P2": 1440}
P0_CONTINUOUS = timedelta(hours=4)


def is_working_day(d: date) -> bool:
    return d.weekday() < 5 and d not in HOLIDAYS


def due_at(anchor: datetime, priority: str) -> datetime:
    """Trả về hạn (aware datetime, giờ VN) từ mốc anchor (aware) và ưu tiên."""
    if anchor.tzinfo is None:
        raise ValueError("anchor phải có múi giờ")
    anchor = anchor.astimezone(VN)
    if priority == "P0":
        return anchor + P0_CONTINUOUS
    if priority not in BUSINESS_MINUTES:
        raise ValueError(f"ưu tiên không hợp lệ: {priority}")
    remaining = BUSINESS_MINUTES[priority]
    cursor = anchor
    for _ in range(3660):  # tối đa ~10 năm ngày, chặn vòng lặp vô hạn
        d = cursor.date()
        if is_working_day(d):
            for start_t, end_t in SHIFTS:
                start = datetime.combine(d, start_t, VN)
                end = datetime.combine(d, end_t, VN)
                if cursor >= end:
                    continue
                begin = max(cursor, start)
                available = int((end - begin).total_seconds() // 60)
                if remaining <= available:
                    return begin + timedelta(minutes=remaining)
                remaining -= available
                cursor = end
        cursor = datetime.combine(d + timedelta(days=1), time(0, 0), VN)
    raise RuntimeError("không tìm được hạn")


def vn(y, mo, d, h, mi=0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=VN)


WD = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]

# (id, mô tả, mốc, ưu tiên, hạn kỳ vọng)
CASES = [
    ("S01", "T2 09:00 P1", vn(2026, 12, 14, 9), "P1", vn(2026, 12, 15, 9)),
    ("S02", "T2 12:30 P1 (giờ nghỉ trưa)", vn(2026, 12, 14, 12, 30), "P1", vn(2026, 12, 15, 12)),
    ("S03", "T2 16:30 P1", vn(2026, 12, 14, 16, 30), "P1", vn(2026, 12, 15, 16, 30)),
    ("S04", "T6 15:00 P1 qua cuối tuần", vn(2026, 12, 11, 15), "P1", vn(2026, 12, 14, 15)),
    ("S05", "T7 10:00 P1", vn(2026, 12, 12, 10), "P1", vn(2026, 12, 14, 17)),
    ("S06", "T5 31/12 14:00 P1 qua ngày nghỉ 01/01", vn(2026, 12, 31, 14), "P1", vn(2027, 1, 4, 14)),
    ("S07", "T6 16:00 P0 liên tục", vn(2026, 12, 11, 16), "P0", vn(2026, 12, 11, 20)),
    ("S08", "T2 10:00 P2", vn(2026, 12, 14, 10), "P2", vn(2026, 12, 17, 10)),
    ("S09", "Mốc T2 09:00, đổi P2→P1 lúc 14:00 (mốc giữ 09:00)", vn(2026, 12, 14, 9), "P1", vn(2026, 12, 15, 9)),
    ("S10", "T2 07:30 P1 (trước giờ làm)", vn(2026, 12, 14, 7, 30), "P1", vn(2026, 12, 14, 17)),
    ("S11", "T2 17:00 P1 (đúng cuối ngày)", vn(2026, 12, 14, 17), "P1", vn(2026, 12, 15, 17)),
    ("S12", "T6 22:00 P0 sang T7", vn(2026, 12, 11, 22), "P0", vn(2026, 12, 12, 2)),
    ("S14", "Reopen T4 16/12 10:00 P1 → chu kỳ mới", vn(2026, 12, 16, 10), "P1", vn(2026, 12, 17, 10)),
]

# Phản ví dụ: nếu tính lại từ 14:00 (sai) thì ra T3 14:00 — S09 phải khác giá trị này.
S09_WRONG = due_at(vn(2026, 12, 14, 14), "P1")


def fmt(dt: datetime) -> str:
    dt = dt.astimezone(VN)
    return f"{WD[dt.weekday()]} {dt:%d/%m/%Y %H:%M}"


def utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


def main() -> int:
    rows, failures = [], 0
    for cid, desc, anchor, prio, expected in CASES:
        actual = due_at(anchor, prio)
        ok = actual == expected
        failures += not ok
        rows.append({"id": cid, "case": desc, "anchor_vn": fmt(anchor), "priority": prio,
                     "expected_vn": fmt(expected), "actual_vn": fmt(actual),
                     "expected_utc": utc(expected), "actual_utc": utc(actual), "result": "PASS" if ok else "FAIL"})
    s09_ok = S09_WRONG != due_at(vn(2026, 12, 14, 9), "P1") and fmt(S09_WRONG) == "T3 15/12/2026 14:00"
    failures += not s09_ok

    print("| ID | Ca | Mốc (VN) | Ưu tiên | Kỳ vọng (VN) | Thực tế (VN) | Kỳ vọng (UTC) | Kết quả |")
    print("|---|---|---|---|---|---|---|---|")
    for r in rows:
        print(f"| {r['id']} | {r['case']} | {r['anchor_vn']} | {r['priority']} | {r['expected_vn']} | "
              f"{r['actual_vn']} | {r['expected_utc']} | {r['result']} |")
    print(f"\nS09 phản ví dụ (tính sai từ 14:00) = {fmt(S09_WRONG)} → khác kết quả đúng: {'PASS' if s09_ok else 'FAIL'}")
    print(f"Tổng: {len(rows) + 1} kiểm tra, {failures} lỗi.")
    if "--json" in sys.argv:
        print(json.dumps({"rows": rows, "s09_counterexample": fmt(S09_WRONG), "failures": failures},
                         ensure_ascii=False, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
