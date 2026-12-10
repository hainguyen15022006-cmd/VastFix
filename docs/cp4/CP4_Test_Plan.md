# CP4 · Kế hoạch kiểm thử mức hệ thống (System Readiness)

Người giữ bảng: Hoàng Anh (Tích hợp/QA). Nhánh QA: `test/cp4-system-readiness` (tách từ `origin/main` 057ca4f, bản đã merge CP2). Trạng thái: **bản 1, 10/12/2026**.

Nguyên tắc: chỉ ghi PASS khi đã chạy và có bằng chứng trong `docs/qa-evidence/`. Ca phụ thuộc tính năng chưa có trên nhánh tích hợp ghi **WAITING** (chờ code), không suy ra từ CP2. Tài liệu này không kết luận "production-ready".

## 1. Hiện trạng đầu vào (khảo sát `origin/main` 057ca4f, 10/12)

| Nhóm | Hiện trạng | Bằng chứng trong code |
| --- | --- | --- |
| (a) SLA/dueAt, lịch làm việc, ngày nghỉ, policy/calendar version, override | MỘT PHẦN: chỉ có cột `Issue.dueAt`, quản lý nhập tay khi triage; chưa có máy tính SLA, lịch, ngày nghỉ, version, override | `database-starter/prisma/schema.prisma:198`, `src/lib/workflow/actions.ts` (triage) |
| (b) Clock injectable, job near-due/overdue, one-shot, dedupe | CHƯA: code dùng `new Date()`/`Date.now()` trực tiếp; không có job, bảng Notification, endpoint one-shot | — (nhánh `feat/cp3-manager-overview` mới có kiểu `overdueCount`/`WorkspaceNotice` ở frontend) |
| (c) Catalog code/nameVi/nameEn/active, tòa→tầng→khu, tọa độ/bounds | MỘT PHẦN: có code/nameVi/nameEn và quan hệ Building→Floor→Area; chưa có `active`, chưa có tọa độ/bounds tòa/khu | `schema.prisma:122-160` |
| (d) Quản lý role, chặn mất manager cuối | MỘT PHẦN: cấp REPORTER→STAFF bằng CLI có nhật ký `UserRoleEvent`; chưa có UI/API đổi/hạ vai, chưa chặn manager cuối | `scripts/lib/staff-provisioning.ts`, `scripts/bootstrap-manager.ts`, `src/app/api/manager/staff/route.ts` (chỉ GET) |
| (e) Tìm không dấu, filter/paging server | MỘT PHẦN: paging cursor 25/trang + lọc `status`; chưa có tìm kiếm, lọc tòa/ưu tiên/loại | `src/lib/workflow/queries.ts` |
| (f) Recurrence, reopen cycle, merge mở rộng | Recurrence CHƯA (cột `recurrenceOfIssueId` chưa dùng); reopen CÓ đơn giản CLOSED→TRIAGED, không có cycle; merge chỉ SUBMITTED/TRIAGED chưa giao | `actions.ts:20,96`, `src/lib/workflow/merges.ts:24-27` |
| (g) AI top-5 / cache / AI off | top-5 CÓ; AI off CÓ (trả `aiStatus: "unavailable"`, không có cờ tắt riêng); cache CHƯA | `ai-service/app/ranking.py:9`, `src/app/api/duplicate-suggestions/route.ts:48` |
| (h) Backup/restore, dọn nháp dry-run | Backup/restore CHƯA có trong repo (QA bổ sung `scripts/qa/backup.mjs`, `restore.mjs`); dọn nháp CÓ (dry-run mặc định, `--apply`) | `scripts/cleanup-photo-drafts.ts` |

## 2. Môi trường

| Mã | Mô tả | Cách dựng | Không được |
| --- | --- | --- | --- |
| E1 | PostgreSQL 17 tạm qua `embedded-postgres`, `next start` production, Better Auth thật | `npm run build` rồi các suite `test:*`; đặt cổng riêng bằng `*_TEST_PORT`/`*_TEST_DB_PORT` để không đụng phiên khác | dùng DB chung |
| E4 | Stack Compose riêng `-p vastfix-cp4`, image `vastfix-web:cp4qa`, `vastfix-ai:cp4qa`; cổng DB 5444, web 3100, AI 8100, Mailpit 8125; volume `vastfix-cp4_*` | `docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml up -d --build --wait` | đụng project `vastfix`, image `vastfix-*:local` |
| E5 | Stack nâng cấp `-p vastfix-upg`: dựng bản CP2 057ca4f (image `cp4e5base`, build từ `git archive`), seed, checksum; nâng cấp sang image nhánh QA (`cp4qa`), checksum lại; cổng DB 5464, web 3140, AI 8140, Mailpit 8145 | `compose.cp4e5.yaml`, biến `CP4_E5_TAG` | — |
| Restore | Project đích `vastfix-restore` (DB 5454, web 3110) chỉ dùng cho khôi phục | `scripts/qa/restore.mjs` + `compose.cp4restore.yaml` | khôi phục vào project đã có dữ liệu hoặc `vastfix` |

Lưu ý: `playwright.config.ts` cố định cổng 3100 cho `next start` của `test:ui`, trùng cổng web E4 → chạy `test:ui` khi E4 chưa bật web (hoặc đổi cổng E4).

## 3. Quy ước

Kết quả: **PASS** (đã chạy, khớp expected, có bằng chứng) · **FAIL** (đã chạy, sai expected) · **NOT RUN** (chạy được nhưng chưa chạy, ghi lý do) · **WAITING** (chờ tính năng/quyết định).
Mức lỗi: **P0** mất/hỏng dữ liệu, lộ dữ liệu, sai quyền · **P1** sai nghiệp vụ chính, không có cách tránh · **P2** sai có cách tránh hoặc thiếu kiểm soát · **P3** hiển thị/tài liệu/cấu hình.

## 4. Fixture `[CP4-QA]`

`npm run qa:seed-cp4` (`scripts/qa/seed-cp4-fixture.ts`), dọn bằng `npm run qa:clean-cp4 [-- --apply]`. Guard `scripts/lib/development-db.ts` (chỉ localhost/127.0.0.1/db). ID cố định tiền tố `c4…`, chạy lại không trùng.

| Thành phần | Nội dung |
| --- | --- |
| Tài khoản | `cp4qa.manager`, `cp4qa.manager2`, `cp4qa.staff.a`, `cp4qa.staff.b`, `cp4qa.reporter.a`, `cp4qa.reporter.b` @usth.edu.vn, đã xác minh, mật khẩu từ `CP4_QA_PASSWORD`. Manager đầu: CLI `bootstrap-manager`; STAFF: CLI `auth:grant-staff`; manager2: chưa có CLI → cấp trực tiếp có `UserRoleEvent` |
| Catalog | 3 tòa `CP4QA-*` × 3 tầng × 2 khu (18 khu), 3 loại `CP4QA_*`, tên có dấu |
| Issue | 120: SUBMITTED 30, TRIAGED 20, ASSIGNED 20, IN_PROGRESS 20, AWAITING_REVIEW 15, CLOSED 15; P0/P1/P2 xoay vòng; hạn xen kẽ quá hạn/còn 30 phút/3 giờ/2 ngày; lịch sử sự kiện khớp trạng thái (version = số event) |
| Cụm trùng | 2 cụm × 3 Report (điều hòa phòng 01; ổ cắm hành lang tầng 1) |
| Ảnh | 12: 6 nháp 8 ngày không tham chiếu, 3 nháp mới, 3 đã gắn Report |

Giới hạn fixture: Issue AWAITING_REVIEW/CLOSED không có ảnh minh chứng nên thao tác `close` trên chúng sẽ bị 409 (đúng quy tắc).

## 5. 4-QA1 · Bảng đáp án SLA (WAITING: chưa có máy tính SLA, clock injectable)

Lịch mẫu QA (chưa chính thức): T2–T6 08:00–12:00 và 13:00–17:00 giờ VN (UTC+7); P0 = 4 giờ liên tục; P1 = 480 phút làm việc; P2 = 1440 phút làm việc; ngày nghỉ giả định 01/01/2027. Bộ tính tham chiếu: `scripts/qa/sla-oracle.py` (Python chuẩn, tự assert).

| ID | Đầu vào (giờ VN) | Ưu tiên | Hạn kỳ vọng (VN) | Hạn kỳ vọng (UTC) | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| S01 | T2 14/12/2026 09:00 | P1 | T3 15/12 09:00 | 2026-12-15T02:00Z | |
| S02 | T2 14/12 12:30 | P1 | T3 15/12 12:00 | 2026-12-15T05:00Z | bắt đầu từ 13:00; kết thúc đúng biên 12:00 |
| S03 | T2 14/12 16:30 | P1 | T3 15/12 16:30 | 2026-12-15T09:30Z | |
| S04 | T6 11/12 15:00 | P1 | T2 14/12 15:00 | 2026-12-14T08:00Z | qua cuối tuần |
| S05 | T7 12/12 10:00 | P1 | T2 14/12 17:00 | 2026-12-14T10:00Z | ngoài ngày làm việc |
| S06 | T5 31/12 14:00 | P1 | T2 04/01/2027 14:00 | 2027-01-04T07:00Z | qua ngày nghỉ 01/01 |
| S07 | T6 11/12 16:00 | P0 | T6 11/12 20:00 | 2026-12-11T13:00Z | liên tục, bỏ qua lịch |
| S08 | T2 14/12 10:00 | P2 | T5 17/12 10:00 | 2026-12-17T03:00Z | |
| S09 | Mốc T2 14/12 09:00, đổi P2→P1 lúc 14:00 | P1 | T3 15/12 09:00 | 2026-12-15T02:00Z | không phải T3 14:00 (mốc giữ nguyên) |
| S10 | T2 14/12 07:30 | P1 | T2 14/12 17:00 | 2026-12-14T10:00Z | trước giờ làm |
| S11 | T2 14/12 17:00 | P1 | T3 15/12 17:00 | 2026-12-15T10:00Z | đúng cuối ngày |
| S12 | T6 11/12 22:00 | P0 | T7 12/12 02:00 | 2026-12-11T19:00Z | qua nửa đêm |
| S13 | Override dueAt | — | Có lý do → lưu + audit (người, lý do, cũ/mới); thiếu lý do → 400 | — | |
| S14 | Reopen T4 16/12 10:00 | P1 | Cycle mới T5 17/12 10:00; cycle cũ giữ nguyên | 2026-12-17T03:00Z | |
| S15 | Sửa calendar | — | Không đổi ngầm hạn của việc đang mở; ghi version | — | |
| S16 | Reverse merge | — | Chỉ tính lại hạn khi manager xác nhận; không chép dueAt của đích | — | |
| S17 | assign/start | — | Không reset dueAt | — | |

Điểm cần khóa (O9): biên 12:00 hay 13:00 khi phút cuối rơi đúng cuối ca sáng; P0 liên tục hay theo lịch; lịch chính thức (giờ, ngày nghỉ năm 2027).

## 6. 4-QA2 · Job nhắc hạn (WAITING: chưa có job, clock, one-shot, dedupe)

| ID | Ca | Expected |
| --- | --- | --- |
| J01 | Issue còn > 60 phút | Không tạo near-due |
| J02 | Issue còn ≤ 60 phút | Đúng 1 near-due cho assignee/manager |
| J03 | Chạy job 3 lần liền | Không có thông báo trùng (dedupe theo issue + loại + revision) |
| J04 | Quá hạn | Đúng 1 overdue |
| J05 | Đổi dueAt (revision mới) | Được nhắc lại theo revision mới, không nhắc lại revision cũ |
| J06 | Issue CLOSED | Bỏ qua |
| J07 | Issue là nguồn đã gộp | Bỏ qua |
| J08 | 4 worker × 20 lần chạy song song | Không trùng, không lỗi khóa |
| J09 | Race close/merge trong lúc job chạy | Không nhắc issue vừa đóng/gộp |
| J10 | Job lỗi giữa chừng rồi restart | Chạy lại không trùng, không bỏ sót |
| J11 | Reopen | Nhắc theo cycle mới |

## 7. 4-QA3 · Quyền, catalog, ảnh

| ID | Ca | Expected | Chạy được |
| --- | --- | --- | --- |
| R01 | Ma trận API 401/403/404 gọi trực tiếp (không qua UI) | Không đăng nhập 401; sai vai 403; staff khác/issue không giao 404 | Có |
| R02 | Không tự nâng vai (sign-up gửi `role`, gọi API với vai khác) | Vai giữ REPORTER, không có `UserRoleEvent` | Có |
| R03 | Đổi/hạ vai qua UI/API | Có nhật ký, hiệu lực ngay | WAITING |
| R04 | Hạ manager cuối | Bị chặn | WAITING |
| R05 | Phiên cũ sau khi hạ vai | Mất quyền ngay | WAITING |
| R06 | Quyền đọc lấy từ DB (đổi role trong DB → request kế tiếp theo vai mới) | Không tin vai trong cookie | Có |
| C01 | FK cha-con tòa→tầng→khu (xóa cha còn con) | Bị chặn (Restrict) | Có |
| C02 | Đánh dấu inactive: không chọn được khi báo mới, dữ liệu cũ vẫn hiển thị | — | WAITING |
| C03 | Đổi code catalog không đổi snapshot của Report cũ | — | WAITING |
| P01 | Ảnh private sau merge: chỉ người có quyền đọc được | 401/404 cho người ngoài | Có |
| P02 | Ảnh sau reverse merge: quyền trở về như trước | — | Có |

## 8. 4-QA4 · Danh sách, bản đồ, AI

| ID | Ca | Expected | Chạy được |
| --- | --- | --- | --- |
| M01 | Paging cursor qua 120 Issue | Không lặp, không sót, thứ tự ổn định | Có |
| M02 | Tổng theo trạng thái khớp DB | Đếm từ API = đếm SQL | Có |
| M03 | Tìm không dấu ("dieu hoa" ra "điều hòa") | — | WAITING |
| M04 | Filter tòa/ưu tiên/loại phía server | — | WAITING |
| M05 | Bản đồ theo bounds | — | WAITING |
| M06 | Tile bản đồ lỗi → danh sách vẫn dùng được | — | WAITING |
| M07 | Kết hợp filter + paging | — | WAITING |
| A01 | Gợi ý trùng tối đa 5, không lặp | ≤ 5, report_id duy nhất | Có |
| A02 | AI tắt | Web vẫn tạo Report; `aiStatus: "unavailable"` | Có |
| A03 | Cụm nhiều nguồn | Các Report cùng cụm xuất hiện trong gợi ý | Có |
| A04 | Cache gợi ý | — | WAITING |
| A05 | Benchmark theo model version | — | WAITING (Thành Lê / Công Thành) |
| A06 | Mô tả VI/EN | — | WAITING (chờ bộ dữ liệu EN) |

## 9. 4-QA5 · Vận hành

| ID | Ca | Expected |
| --- | --- | --- |
| O01 | Dựng E5 từ CP2 057ca4f, seed fixture, chụp checksum | Checksum lưu được |
| O02 | Nâng cấp E5 sang image nhánh QA | Checksum trước = sau; migration không mất dữ liệu |
| O03 | Restart từng service (db, ai, web, mailpit) | Web healthy lại; dữ liệu không đổi |
| O04 | Backup đồng bộ: dừng web, `pg_dump -Fc` + tar volume ảnh + manifest sha256 | Manifest đủ file, sha256 khớp |
| O05 | Restore vào project mới `vastfix-restore` | Checksum khôi phục = checksum backup |
| O06 | Từ chối restore/backup vào project `vastfix`, từ chối project đích đã có dữ liệu | Script dừng với thông báo |
| O07 | Người khác chạy theo runbook | Chạy được không cần hỏi thêm (cần người thứ hai) |
| O08 | Dọn nháp dry-run | Liệt kê đúng 6 ảnh nháp cũ, không xóa gì |
| O09 | Dọn nháp `--apply` | Chỉ xóa đúng danh sách dry-run; 3 nháp mới và 3 ảnh đã gửi không đổi (sha256) |

## 10. 4-QA6 · Suite và tải thử

| Lệnh | Môi trường |
| --- | --- |
| `npm run typecheck`, `npm run build` | máy QA |
| `npm run test:workflow`, `test:merges`, `test:photos`, `test:reporter-flow`, `test:smtp` | E1 |
| `npm run test:ui` (`PLAYWRIGHT_CHANNEL=chrome`) | E1 |
| `pytest ai-service/tests` | Python 3.14 venv |
| `npm run check:integration` (`WEB_URL`/`AI_URL`/`MAIL_URL` trỏ E4) | E4 |
| Tải thử | E4 riêng, ghi số liệu (p50/p95, lỗi); không chạy vào DB chung; không dùng kết quả để gọi "production-ready" |

## 11. Bảng G6 (hiện trạng từng nhóm)

Cập nhật ở [CP4_Test_Report.md](CP4_Test_Report.md#g6).
