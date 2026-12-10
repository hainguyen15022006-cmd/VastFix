# CP4 · Báo cáo kiểm thử mức hệ thống (QA)

Người giữ bảng: Hoàng Anh (Tích hợp/QA). Trạng thái: **bản 1, chạy 10–11/12/2026** trên máy Windows của QA. Kế hoạch: [CP4_Test_Plan.md](CP4_Test_Plan.md).

Chỉ ghi PASS khi đã chạy và có bằng chứng; ca chờ tính năng ghi WAITING. Báo cáo này **không** kết luận hệ thống "production-ready": các tính năng SLA, job nhắc hạn, quản lý vai, tìm kiếm, recurrence, cache AI chưa có trên nhánh tích hợp.

## 1. Bản được kiểm

| Mục | Giá trị |
| --- | --- |
| Code ứng dụng được test | `origin/main` **057ca4f** ("Merge checkpoint 2 technical implementation; pilot pending"); nhánh QA không sửa code ứng dụng |
| Nhánh QA | `test/cp4-system-readiness` (worktree `C:\Users\ad\PROJECT\VastFix-cp4`), chỉ thêm `scripts/qa/`, `compose.cp4*.yaml`, `docs/cp4/`, bằng chứng, 4 script npm `qa:*` |
| Máy | Windows 11, Node 24.19.0, npm 11.17.0, Python 3.14.3 (venv `ai-service/.venv`), Docker Desktop (engine 29.9.3), Chrome cho Playwright |
| E1 | `embedded-postgres` PostgreSQL 17 tạm, `next start` production; cổng đặt riêng (3220–3224, 55539–55544) để không đụng phiên QA CP3 |
| E4 | `docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml`, image `vastfix-web:cp4qa`/`vastfix-ai:cp4qa`, DB 5444, web 3100, AI 8100 (baseline-v1), Mailpit 8125 |
| E5 | `-p vastfix-upg` (`compose.cp4e5.yaml`): bản gốc build từ `git archive 057ca4f` (image `cp4e5base`), nâng cấp sang `cp4qa` |
| Restore | `-p vastfix-restore` (`compose.cp4restore.yaml`), DB 5454, web 3110 |
| Project nhóm `vastfix` | Không đụng: không start/stop/down, không đọc/ghi DB, volume giữ nguyên (đã đối chiếu `docker compose ls`, `docker ps -a` trước và sau) |
| Bằng chứng | [`docs/qa-evidence/2026-12-10_057ca4f/`](../qa-evidence/2026-12-10_057ca4f/) |

## 2. Suite tự động

| Lệnh | MT | Kết quả | Thời gian | Log |
| --- | --- | --- | --- | --- |
| `npm run typecheck` | máy QA | PASS | | `typecheck.log` |
| `npm run build` | máy QA | PASS | | `build.log` |
| `npm run test:workflow` | E1 | PASS (1 nhóm tổng: auth, scope, transitions, evidence, concurrency, merge guard, pagination) | 24 s | `test-workflow.log` |
| `npm run test:merges` | E1 | PASS 13 dòng PASS (12 nhóm + tổng) | 25 s | `test-merges.log` |
| `npm run test:photos` | E1 | PASS 9 nhóm | 22 s | `test-photos.log` |
| `npm run test:reporter-flow` | E1 | PASS 7 nhóm | 11 s | `test-reporter-flow.log` |
| `npm run test:smtp` | máy QA | PASS 4/4 | 1 s | `test-smtp.log` |
| `npm run test:ui` (`PLAYWRIGHT_CHANNEL=chrome`) | E1 (`next start` cổng 3100, chạy trước khi bật E4) | PASS 69/69 | 39 s | `test-ui.log` |
| `pytest ai-service/tests` | venv Python 3.14 | PASS 18/18 (2 cảnh báo deprecation httpx/starlette) | 1 s | `pytest-ai.log` |
| `npm run check:integration -- --write --auth --fallback` | E4 (`COMPOSE_PROJECT_NAME=vastfix-cp4`) | PASS 15/15 | | `check-integration-e4.md` |
| `python scripts/qa/sla-oracle.py` | máy QA | PASS 14/14 (S01–S12, S14, phản ví dụ S09) | | `sla-oracle.txt` |
| `node scripts/qa/run-cp4-cases.mjs` | E4 | 11 PASS / 0 FAIL | ~18 s | `cases-e4.json`, `cases-e4.log` |
| Tải thử `scripts/qa/load-smoke.mjs` | E4 | xem §5 | | `load-e4.json` |

## 3. Bảng ca kiểm thử

Cột Commit là code ứng dụng được kiểm; script QA ở nhánh `test/cp4-system-readiness`.

| ID | Lớp | Commit | MT | Bước | Expected | Actual | Kết quả | Bằng chứng | Owner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S01–S12, S14 | Oracle | — | máy QA | `sla-oracle.py` tính theo lịch mẫu | Đúng bảng đáp án §5 kế hoạch | 13/13 khớp, S09 khác phản ví dụ T3 14:00 | PASS (oracle) | `sla-oracle.txt` | QA |
| S01–S17 (hệ thống) | API | 057ca4f | — | — | Hệ thống tính hạn như oracle | Chưa có máy tính SLA, lịch, override, clock injectable | WAITING | — | Chúc (BE) |
| J01–J11 | Job | 057ca4f | — | — | Xem kế hoạch §6 | Chưa có job near-due/overdue, one-shot, dedupe | WAITING | — | Chúc (BE) |
| R01 | API | 057ca4f | E4 | 25 lời gọi trực tiếp: ẩn danh / sai vai / đối tượng của người khác trên manager, staff, my/reports, photos, merges | ẩn danh 401, sai vai 403, đối tượng người khác 404 | 25/25 đúng (vd. staff.a xem/`start` Issue giao staff.b → 404; reporter.a xem Report của reporter.b → 404; manager gọi `/api/staff/issues` → 403) | PASS | `cases-e4.json` R01 | Chúc, Hải Anh |
| R02 | API+DB | 057ca4f | E4 | sign-up gửi `role:"MANAGER", emailVerified:true`; reporter gọi `/api/auth/update-user {role}` | Vai giữ REPORTER, chưa xác minh, không có `UserRoleEvent` | sign-up 200 → REPORTER, `emailVerified=false`; update-user 400; vai giữ REPORTER, 0 event; hàng đợi manager 403 | PASS | `cases-e4.json` R02 | Hải Anh |
| R03 | UI/API | 057ca4f | — | Đổi/hạ vai qua UI/API | Có nhật ký, hiệu lực ngay | Chưa có UI/API; chỉ có CLI REPORTER→STAFF | WAITING | — | Hải Anh |
| R04 | API | 057ca4f | — | Hạ manager cuối | Bị chặn | Chưa có chức năng hạ vai; repo cũng chưa có CLI cấp MANAGER thứ hai (fixture phải cấp trực tiếp có nhật ký) | WAITING | `seed-cp4-role-events.txt` | Hải Anh |
| R05 | API | 057ca4f | — | Phiên cũ sau hạ vai | Mất quyền ngay | Chờ R03 (R06 cho thấy cơ chế đọc vai từ DB đã đúng) | WAITING | — | Hải Anh |
| R06 | API+DB | 057ca4f | E4 | staff.b gọi `/api/staff/issues`; đổi vai trong DB thành REPORTER; gọi lại; trả STAFF; gọi lại | 200 → 403 → 200, không cần đăng nhập lại | 200 → 403 → 200 | PASS | `cases-e4.json` R06 | Hải Anh |
| C01 | DB | 057ca4f | E4 | Trong transaction rồi ROLLBACK: xóa Building/Floor/Area/Category đang có con hoặc Report | Bị chặn (Restrict) | Cả 4 bị chặn `23503`; 18 khu đi được từ 3 tòa | PASS | `cases-e4.json` C01 | Hải Anh (DB) |
| C02 | API/UI | 057ca4f | — | Catalog inactive | Không chọn được khi báo mới, dữ liệu cũ vẫn hiển thị | Chưa có cột `active` | WAITING | — | Hải Anh, Dương |
| C03 | API | 057ca4f | — | Đổi code catalog | Report cũ giữ snapshot | Chưa có chức năng sửa catalog (snapshot đã lưu trong `Report.locationSnapshot`) | WAITING | — | Hải Anh |
| P01 | API | 057ca4f | E4 | Gộp Issue 2 (Report của reporter.b, ảnh 11) vào Issue 1 (reporter.a); đọc ảnh 11 bằng 5 vai | manager 200, chủ ảnh 200, reporter đích 404, staff không giao 404, ẩn danh 401; ảnh hiện trong chi tiết đích | Đúng cả 5; merge 201; ảnh 11 có trong chi tiết đích | PASS | `cases-e4.json` P01 | Hải Anh, Chúc |
| P02 | API | 057ca4f | E4 | Hủy gộp lần trên; đọc lại ảnh 11 | Quyền như trước; ảnh rời chi tiết đích, về lại nguồn | Đúng; reverse 200; nguồn `reviewRequired=true` | PASS | `cases-e4.json` P02 | Hải Anh, Chúc |
| M01 | API | 057ca4f | E4 | Duyệt cursor `/api/manager/issues` cho 6 trạng thái; `/api/staff/issues` cho staff.a | Không lặp, không sót | 120/120 Issue fixture được phủ, 0 lặp; SUBMITTED 35 mục/2 trang | PASS | `cases-e4.json` M01 | Chúc |
| M02 | API+DB | 057ca4f | E4 | So số mục API với `COUNT` SQL (Issue không phải nguồn gộp còn hiệu lực) | Bằng nhau | 7/7 cặp bằng nhau | PASS | `cases-e4.json` M02 | Chúc |
| M03–M07 | API/UI | 057ca4f | — | Tìm không dấu, filter tòa/ưu tiên/loại, bản đồ bounds, tile lỗi, filter+paging | — | Chưa có tìm kiếm/filter ngoài `status`, chưa có bản đồ | WAITING | — | Chúc, Sơn |
| A01 | API+AI | 057ca4f | E4 | `/api/duplicate-suggestions` cho mô tả đèn hành lang | ≤ 5, không lặp, `aiStatus` ok | 5 gợi ý, 5 khác nhau, ok | PASS | `cases-e4.json` A01 | Thành Lê, Chúc |
| A02 | API+AI | 057ca4f | E4 | Dừng container AI của E4; gọi gợi ý và gửi Report; bật lại | `aiStatus: "unavailable"`, Report 201, AI healthy lại | unavailable (0 gợi ý), Report 201, AI healthy | PASS | `cases-e4.json` A02, `check-integration-e4.md` FB-01 | Chúc |
| A03 | API+AI | 057ca4f | E4 | Mô tả mới gần 2 cụm trùng | Cả 3 Report mỗi cụm nằm trong top-5 | Cụm 1: 3/3 ở vị trí 1–3; cụm 2: 3/3 ở vị trí 1–3 | PASS | `cases-e4.json` A03 | Thành Lê |
| A04 | API | 057ca4f | — | Cache gợi ý | — | Chưa có cache | WAITING | — | Thành Lê |
| A05 | Eval | — | — | Benchmark theo model version | — | Chờ Thành Lê / Công Thành | WAITING | — | Thành Lê, Công Thành |
| A06 | API+AI | — | — | Mô tả VI/EN | — | Chờ bộ dữ liệu EN | WAITING | — | Thành Lê |
| O01 | Ops | 057ca4f | E5 | Build E5 từ `git archive 057ca4f` (image `cp4e5base`), up, seed fixture bằng image CP2, chụp checksum | Checksum lưu được | 5 migration, 123 Report/Issue, 378 event, 12 ảnh; digest 25f9ab80… | PASS | `o01-e5-*.json`, `o01-e5-build.log` | QA |
| O02 | Ops | 057ca4f → nhánh QA | E5 | Đổi image sang `cp4qa`, `up --no-build` (migrate + seed + verify chạy lại), chụp checksum, so sánh | Trước = sau | "No pending migrations"; verify ĐẠT; web/ai healthy; 0 khác biệt, digest trùng | PASS (giới hạn: không có thay đổi schema, xem §4) | `o02-e5-*.json`, `o02-e5-upgrade.log` | QA |
| O03 | Ops | 057ca4f | E4 | Restart lần lượt db, ai, mailpit, web; chờ healthy; so checksum | Healthy lại, checksum không đổi | Healthy sau 4–8 s mỗi service; `/api/health` ok; 0 khác biệt (digest 404a0141…) | PASS | `o03-*.json` | QA |
| O04 | Ops | 057ca4f | E4 | `scripts/qa/backup.mjs --project vastfix-cp4`: dừng web → `pg_dump -Fc` → tar volume ảnh → snapshot → bật web → manifest sha256 | Manifest đủ file, digest = digest O03 | db.dump 54 183 B, photos.tar 20 480 B, snapshot; digest 404a0141… trùng O03; web bật lại healthy | PASS | `o04-manifest.json`, `o04-backup.log` | QA |
| O05 | Ops | 057ca4f | Restore | `scripts/qa/restore.mjs` vào project trống `vastfix-restore`; đăng nhập manager, đọc ảnh, xem hàng đợi | Checksum khôi phục = backup; ứng dụng dùng được | 0 khác biệt, digest trùng; sign-in 200, ảnh 11 200 với sha256 trùng snapshot, hàng đợi 200 | PASS | `o05-restore-result.json`, `o05-restore-smoke.json` | QA |
| O06 | Ops | — | máy QA | Gọi backup/restore với `--project vastfix`; restore vào project đang có (`vastfix-cp4`); restore bản có `photos.tar` bị sửa 1 byte | Cả 4 bị từ chối, không đụng gì | Cả 4 dừng với thông báo; project `vastfix` vẫn `exited` như trước | PASS | `o06-refusals.log` | QA |
| T01 | Công cụ QA | — | Restore | `seed-cp4-fixture.ts clean` (dry-run rồi `--apply`) trên bản khôi phục `vastfix-restore` | Chỉ xóa dữ liệu [CP4-QA] | Kế hoạch 6 user/121 Issue (120 fixture + Report A02 do reporter [CP4-QA] tạo)/12 ảnh; sau apply: 0 dữ liệu fixture; còn 5 Issue và 4 user ngoài fixture (3 demo + 1 tài khoản check:integration) | PASS | `clean-cp4-on-restore.log` | QA |
| O07 | Ops | — | — | Người thứ hai chạy theo runbook | Chạy được không cần hỏi | Chưa có người thứ hai | NOT RUN | — | Hải Anh (đề xuất) |
| O08 | Ops | 057ca4f | E4 | `npm run photos:cleanup` (dry-run) trong container có gắn volume ảnh; so với danh sách SQL; so checksum | Liệt kê đúng 6 ảnh nháp cũ, không xóa | candidates 6 = 6 dòng SQL; 0 khác biệt checksum | PASS | `o08-*.json`, `o08-expected-candidates.txt` | QA |
| O09 | Ops | 057ca4f | E4 | `photos:cleanup -- --apply`; so checksum với trước dry-run | Chỉ xóa đúng 6 ảnh (dòng + file); 3 nháp mới, 3 ảnh đã gắn Report không đổi | removed 6; đúng 12 khác biệt = 6 dòng Photo + 6 file c4…0001–0006; còn lại trùng sha256 | PASS | `o09-*.json` | QA |

## 4. Nâng cấp E5 (O01–O02)

| Bước | Image web | Kết quả |
| --- | --- | --- |
| Dựng bản gốc | `vastfix-web:cp4e5base` (29211e54e277), build từ `git archive 057ca4f` trong thư mục tạm | up --wait: 4 service healthy |
| Seed fixture | image gốc + mount `scripts/qa` | 120 Issue, 12 ảnh, vai cấp qua CLI (manager2 cấp trực tiếp có nhật ký) |
| Checksum trước | — | digest `25f9ab80915fe8a1…` |
| Nâng cấp | `vastfix-web:cp4qa` (9691486f70a4), `vastfix-ai:cp4qa` | migrate: 5 migration, không có migration mới; seed upsert không đổi dữ liệu; verify ĐẠT |
| Checksum sau | — | digest trùng, 0 khác biệt (Report, Issue, IssueEvent, IssueMerge, Photo, User, UserRoleEvent, Catalog, 12 file ảnh) |

Giới hạn: nhánh QA không đổi code ứng dụng hay schema so với 057ca4f, nên O02 chỉ chứng minh **quy trình** nâng cấp (đổi image, chạy lại migrate/seed/verify, giữ volume) không làm mất hay đổi dữ liệu. Khi CP4 có migration mới (SLA, notification, catalog `active`...), phải chạy lại O01–O02 với nhánh tích hợp CP4 làm bản nâng cấp.

## 5. Tải thử (4-QA6)

Script `scripts/qa/load-smoke.mjs`, chạy trên E4 khi E5 và restore đã dừng. Chỉ đọc và gọi gợi ý trùng, không tạo dữ liệu.

| Kịch bản | Số request | Đồng thời | Mã trả về | p50 | p95 | max | req/s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| GET `/api/manager/issues` (6 trạng thái xoay vòng) | 300 | 10 | 200 × 300 | 39 ms | 81 ms | 287 ms | 204 |
| GET `/api/health` | 300 | 20 | 200 × 300 | 38 ms | 51 ms | 77 ms | 512 |
| POST `/api/duplicate-suggestions` (AI baseline-v1) | 100 | 5 | 200 × 100 | 40 ms | 55 ms | 60 ms | 119 |

Số liệu chỉ mô tả máy QA (Windows 11, Docker Desktop, web chạy `next dev --webpack` theo `Dockerfile`, AI baseline, DB ~126 Issue). Không suy ra năng lực production; muốn đo thật cần image `next start` (`Dockerfile.cp2`), dữ liệu lớn hơn và model E5.

## 6. Lỗi và rủi ro tìm thấy

| Mã | Mức | Mô tả | Ảnh hưởng | Đề xuất | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | P2 | `scripts/check-integration.mjs` (`--fallback`) gọi `docker compose stop ai` / `start ai` không kèm `-p`, nên luôn nhắm project `vastfix` từ `compose.yaml`, kể cả khi `WEB_URL` trỏ sang stack khác | Chạy check trên stack thử có thể dừng AI của stack nhóm, còn ca FB-01 lại đo sai stack | Nhận tham số project (hoặc đọc `COMPOSE_PROJECT_NAME`) và từ chối khi URL và project không khớp. QA đã chạy với `COMPOSE_PROJECT_NAME=vastfix-cp4` | Hoàng Anh |
| F2 | P3 | `playwright.config.ts` cố định cổng 3100 cho `next start` của `test:ui`, trùng cổng web đề xuất cho E4 | Không chạy được `test:ui` khi E4 đang bật | Đọc cổng từ biến môi trường | Hoàng Anh |
| F3 | P3 | `photos:cleanup` ở dry-run chỉ in số lượng, không in danh sách ID/storageKey | Người vận hành không duyệt được danh sách trước khi `--apply` | In danh sách (giới hạn 500) ở dry-run | Hải Anh |
| F4 | P2 | Chưa có cơ chế cấp MANAGER thứ hai, hạ vai, chặn mất manager cuối (CLI bootstrap chỉ chạy khi chưa có manager đã xác minh) | Không có quy trình có kiểm soát khi manager nghỉ/đổi người | Thực hiện R03–R05 | Hải Anh |
| F5 | P3 | Image tag trong `compose.yaml` cố định (`vastfix-web:local`, `vastfix-ai:local`) | Build nhánh khác dưới project khác vẫn ghi đè image của stack nhóm | Dùng biến tag; QA dùng `compose.cp4qa.yaml` | Hoàng Anh |
| F6 | P3 | Repo chưa có script backup/restore chính thức | Vận hành dựa vào thao tác tay | Xem xét đưa `scripts/qa/backup.mjs`/`restore.mjs` thành runbook chính thức sau review | Hoàng Anh, Hải Anh |

Không tìm thấy lỗi P0/P1 trong các ca đã chạy.

## 7. Bảng G6 · Hiện trạng theo nhóm {#g6}

| Nhóm | Tính năng trên 057ca4f | Ca chạy được | Kết quả | Còn chờ |
| --- | --- | --- | --- | --- |
| 4-QA1 SLA | MỘT PHẦN (chỉ `dueAt` nhập tay) | Oracle S01–S12, S14 | Oracle PASS 14/14 | S01–S17 trên hệ thống; khóa O9 (biên 12:00/13:00, P0 liên tục, lịch chính thức) |
| 4-QA2 Job nhắc hạn | CHƯA | — | — | J01–J11 |
| 4-QA3 Quyền/catalog/ảnh | MỘT PHẦN | R01, R02, R06, C01, P01, P02 | 6/6 PASS | R03–R05, C02–C03 |
| 4-QA4 Danh sách/bản đồ/AI | MỘT PHẦN | M01, M02, A01–A03 | 5/5 PASS | M03–M07, A04–A06 |
| 4-QA5 Vận hành | Backup/restore do QA bổ sung; dọn nháp CÓ | O01–O06, O08, O09 | 8/8 PASS | O07 (người thứ hai); chạy lại O01–O02 khi có migration CP4 |
| 4-QA6 Suite/tải | — | 11 suite + tải thử nhỏ | Suite PASS hết; tải thử 700 request, 0 lỗi | Tải thử trên cấu hình gần thật (`next start`, không chạy `next dev`) |

## 8. Cách chạy lại

```powershell
git worktree add -b test/cp4-system-readiness ..\VastFix-cp4 057ca4f   # hoặc checkout nhánh QA
npm ci; npm run demo:env
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml up -d --build --wait
# seed fixture trong container có gắn volume ảnh (cần CP4_QA_PASSWORD trong .env)
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml run --rm --no-deps -e CP4_QA_PASSWORD -e VASTFIX_UPLOAD_DIR=/app/data/private/photos -v vastfix-cp4_vastfix_photo_data:/app/data/private/photos migrate node --import tsx scripts/qa/seed-cp4-fixture.ts
node --env-file=.env scripts/qa/run-cp4-cases.mjs --out cases-e4.json
node scripts/qa/backup.mjs --project vastfix-cp4 --out backups\cp4
node scripts/qa/restore.mjs --from backups\cp4 --project vastfix-restore --compose compose.yaml,compose.cp4restore.yaml
```
