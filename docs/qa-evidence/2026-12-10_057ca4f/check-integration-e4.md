# Kiểm tra tích hợp VastFix — 01:03:21 11/12/2026 (giờ Việt Nam)

Web: http://127.0.0.1:3100 · AI: http://127.0.0.1:8100 · có ghi DB · có thử AI tắt · có đăng nhập thật

| Mã | Kiểm tra | Owner khi lỗi | Kết quả | Chi tiết |
| --- | --- | --- | --- | --- |
| WEB-01 | Trang đầu Next.js mở được (/vi) | Hải Anh + Sơn | ĐẠT | HTTP 200, 2269 ms |
| WEB-02 | Next.js kết nối PostgreSQL (/api/health) | Hải Anh | ĐẠT | {"status":"ok","database":"ok"} |
| AI-01 | FastAPI /health đúng contract 4.5 | Thành Lê | ĐẠT | model_version=baseline-v1 |
| AI-02 | FastAPI /duplicates với ai-service/demo/h2-03.json | Thành Lê | ĐẠT | 2 gợi ý, H2-03 trên H2-04, 10 ms |
| AUTH-01 | Không có phiên: gửi Report và xem hàng đợi đều 401 | Chúc | ĐẠT | 401 UNAUTHENTICATED cả hai |
| AUTH-00 | Đăng nhập demo 3 vai qua /api/dev/session | Chúc | ĐẠT | REPORTER, STAFF, MANAGER |
| AUTH-06 | REPORTER và STAFF bị chặn ở hàng đợi quản lý (403, không lộ items) | Chúc | ĐẠT | reporter 403, staff 403 |
| API-01 | Gợi ý trùng qua web: ≤5, đúng field, H2-03 trên H2-04 | Chúc + Thành Lê | ĐẠT | 2 gợi ý, H2-03 trên H2-04, 326 ms |
| UI-01 | Trang /vi, /en, form báo sự cố và hàng đợi quản lý mở được | Sơn + Dương | ĐẠT | 8 trang HTTP 200 |
| UI-02 | / tự chuyển sang trang theo ngôn ngữ | Sơn | ĐẠT | HTTP 307 |
| OPT-01 | GET /api/report-options cho form: có A1 → tầng 2 → hành lang giữa | Dương | ĐẠT | 1 tòa, 2 danh mục |
| API-02 | Người báo gửi Report: 201, Issue SUBMITTED | Chúc + Hải Anh | ĐẠT | issue ec3475df-f225-4dae-aadb-f15411ebfe8b, 39 ms |
| API-03 | Quản lý thấy hàng đợi SUBMITTED đúng field, có Issue vừa tạo | Chúc + Sơn | ĐẠT | 4 Issue ở trang đầu, có Issue vừa tạo |
| FB-01 | AI tắt: gợi ý trả aiStatus unavailable, vẫn gửi được Report | Chúc | ĐẠT | aiStatus=unavailable sau 4021 ms; Report 201; quản lý thấy Issue |
| AUTH-R1 | Đăng ký @usth.edu.vn, xác minh qua Mailpit, đăng nhập thật, quyền REPORTER | Hải Anh | ĐẠT | chặn email ngoài, chặn đăng nhập trước xác minh, thư tới Mailpit, vai REPORTER, 403 hàng đợi, gợi ý ok, đăng xuất 401 |

Tổng: 15 đạt, 0 lỗi, 0 bỏ qua.
