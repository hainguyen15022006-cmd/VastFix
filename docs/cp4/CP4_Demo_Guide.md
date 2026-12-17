# CP4 · Hướng dẫn demo cho nhóm (bản QA)

Ngắn gọn, dùng stack riêng E4 (`vastfix-cp4`, web http://127.0.0.1:3100). Dựng và seed theo [CP4_Runbook.md](CP4_Runbook.md) §3–5. Mục lục demo bám các nhóm ca của kế hoạch CP4 (trang 36 của tài liệu kế hoạch không có trên máy QA: khi chốt kịch bản cuối, đối chiếu lại thứ tự với trang đó).

**Giới hạn phải nói rõ khi demo:** bản này là `main` 057ca4f. Chưa có máy tính SLA, lịch làm việc, job nhắc hạn, **mô phỏng thời gian (clock injectable/tua giờ)**, quản lý vai, tìm kiếm, bản đồ, recurrence, cache AI. Các phần đó chỉ trình bày bằng bảng đáp án và kế hoạch kiểm thử, không demo trên hệ thống.

| # | Thời lượng | Nội dung | Thao tác | Kết quả cần thấy |
| --- | --- | --- | --- | --- |
| 1 | 1′ | Môi trường tách riêng | `docker compose ls`; mở `/api/health` | `vastfix` của nhóm vẫn tắt; E4 healthy ở 3100 |
| 2 | 2′ | Dữ liệu fixture | Đăng nhập `cp4qa.manager@usth.edu.vn` (mật khẩu trong `.env` máy demo); mở hàng đợi | 120 Issue `[CP4-QA]` đủ 6 trạng thái, tên tòa có dấu; phân trang cursor |
| 3 | 2′ | Quyền | Đăng nhập `cp4qa.reporter.a`, mở `/vi/manager/issues`; staff.a mở Issue giao cho staff.b | 403 / 404, không lộ dữ liệu (ca R01) |
| 4 | 2′ | Gợi ý trùng | reporter.b tạo báo cáo "Máy lạnh phòng học số 1 bị chảy nước" ở Tòa Thí nghiệm Đông, Tầng 1, Hành lang | 3 Report cùng cụm đứng đầu top-5 (A03) |
| 5 | 1′ | AI tắt | `docker stop vastfix-cp4-ai-1`, gửi báo cáo, rồi `docker start vastfix-cp4-ai-1` | Báo "gợi ý tạm không khả dụng", vẫn gửi được (A02) |
| 6 | 2′ | Gộp và ảnh private | Manager gộp 2 Issue cùng cụm; reporter của đích mở ảnh của nguồn | Manager xem được, reporter khác 404; hủy gộp trả quyền như cũ (P01–P02) |
| 7 | 2′ | Backup/restore | `node scripts/qa/backup.mjs --project vastfix-cp4 --out backups\demo`; `restore.mjs` vào `vastfix-restore` | `differences: 0`, digest trùng (O04–O05) |
| 8 | 1′ | Dọn nháp | `photos:cleanup` dry-run rồi `--apply` | Chỉ ảnh nháp > 7 ngày bị xóa (O08–O09) |
| 9 | 2′ | SLA (chỉ bảng) | `python scripts/qa/sla-oracle.py` | Bảng S01–S14 PASS; nói rõ đây là oracle, hệ thống chưa tính hạn |

Sau demo: gỡ stack theo Runbook §10 nếu không dùng nữa (không chạy `down -v` với `vastfix`).
