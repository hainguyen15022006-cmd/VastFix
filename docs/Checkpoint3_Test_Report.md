# CP3 · Báo cáo QA và tích hợp (bản nháp)

Người giữ: Hoàng Anh (QA/tích hợp). **Bản nháp 1, 10/12/2026.** Chỉ ghi PASS khi đã chạy trên commit ghi bên dưới và có log. PASS của CP2 không thay cho test CP3.

## Kết luận ngắn

- **Kỹ thuật G3: CHƯA ĐẠT.** Trên remote hiện mới có giao diện chuẩn bị của Sơn (`feat/cp3-manager-overview`, dữ liệu mẫu). Chưa có contract/migration/API follow, notification, feedback, overview và `/classify`, nên G1, G2 và ca khó đều WAITING-API.
- **Baseline CP2 trên bản ghép mới nhất: không có lỗi hồi quy.** Mọi suite tự động CP2 chạy lại đều đạt, kể cả 70/70 UI có test mới của Sơn.
- **Docker sạch/restart: NOT RUN** trong lượt này vì không tải được image nền (Docker Hub trả 429) và build image không ra được mạng. Cần chạy lại trên Windows của Hoàng Anh trong project Docker riêng.
- **Dữ liệu: WAITING.** 0/10 cụm thật, 0 nhãn người. Công cụ validator chạy đúng và từ chối dữ liệu thiếu.

## 1. Bản được kiểm

| Mục | Giá trị |
| --- | --- |
| Nhánh QA | `test/cp3-integration` (tạo từ `origin/feat/cp3-manager-overview`) |
| Commit code được test | `3a9d1ea` (Sơn, 10/12/2026), nền `main` `057ca4f` (CP2 đã ghép 01/12) |
| Nhánh remote đã đối chiếu (10/12, 17:45 UTC) | `main` 057ca4f · `feat/cp3-manager-overview` 3a9d1ea · `data/cp2-pilot-review` 87a53e6. Không có nhánh `feat/cp3-follow-foundation`, `feat/cp3-feedback-notifications`, `feat/cp3-reporter-follow-feedback`, `feat/cp3-category-suggestions` hay `data/cp3-independent-evaluation`. |
| Xung đột khi ghép | Không có: nhánh Sơn đi thẳng từ `main`. Không sửa code thành viên. |
| Môi trường E1 | Linux x86_64 cloud (Ubuntu 24.04), Node 24.24.0, npm 11.21.3, PostgreSQL 17 tạm qua `embedded-postgres`, Google Chrome for Testing 158 (Playwright channel `chrome`), Python 3.13.18. User thường, không root. |
| Thiết bị/trình duyệt thật | **Chỉ E1.** Chưa chạy trên Windows, Safari/iOS, điện thoại thật hay màn hẹp thủ công trong lượt này. |
| Bằng chứng | [`docs/qa-evidence/2026-12-10_3a9d1ea/`](qa-evidence/2026-12-10_3a9d1ea/) |

## 2. Bước 1: smoke CP2 baseline (E1, commit 3a9d1ea)

| Lệnh | Kết quả | Thời gian | Log |
| --- | --- | --- | --- |
| `npm run typecheck` | PASS | 7 s | `typecheck.log` |
| `npm run build` | PASS, 38 route gồm `/[locale]/manager/cp3-preview` | 14 s | `build.log` |
| `npm run test:smtp` | PASS 4/4 | 1 s | `smtp.log` |
| `npm run test:workflow` | PASS (auth, scope, chuyển trạng thái, evidence, event, ghi song song, merge guard, paging) | 15 s | `workflow.log` |
| `npm run test:photos` | PASS 9/9 nhóm | 16 s | `photos.log` |
| `npm run test:merges` | PASS 12/12 nhóm, gồm 6 ca cạnh tranh | 16 s | `merges.log` |
| `npm run test:reporter-flow` | PASS 7/7 nhóm, gồm AI tắt vẫn tạo đúng 1 Report | 7 s | `reporter-flow.log` |
| `npm run test:ui` (Chrome) | PASS 70/70 (CP2 có 69; thêm ca lọc URL của Sơn) | 51 s | `ui.log` |
| `npm run test:cp2` | PASS 9 nhóm: ba vai qua UI thật, DB tạm, session thật, AI tắt | 31 s | `cp2.log` |
| `pytest ai-service/tests` | PASS 18/18 | 1 s | `ai-pytest.log` |
| `pytest evaluation/duplicate-detection` | PASS 45/45 | 1 s | `eval-pytest.log` |

Kết luận baseline: không có lỗi cũ còn mở trong phạm vi suite tự động. Lỗi phát hiện sau này trên các luồng CP2 sẽ được coi là lỗi mới do CP3, trừ khi tái hiện được trên `057ca4f`.

## 3. Bước 3: hồi quy workflow/merge/ảnh, AI on/off, validator

| ID | Phạm vi | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| R01-R08 | Workflow/merge/ảnh/UI/ba vai CP2 | PASS | Bảng mục 2. |
| R09a | AI tắt | PASS | `test:cp2` và `test:reporter-flow` chạy với AI không phản hồi: Report vẫn tạo đúng một lần. |
| R09b | AI bật, runtime baseline | PASS | Uvicorn baseline: `/health` 200 `baseline-v1`, `/ready` 200, `/duplicates` mẫu `h2-03` trả 2 gợi ý, payload sai 422. Log `ai-on-baseline.log`. |
| R10 | AI E5 thật | NOT RUN | Không tải được model từ huggingface trong môi trường thử. Chạy lại trên máy có model đã chuẩn bị. |
| R11 | `/classify` (CP3) | WAITING-API | Service trả 404; nhánh Thành Lê chưa có. |
| R12 | Validator dữ liệu | PASS (công cụ) | `prepare_pilot.py` trả INVALID `INSUFFICIENT_CLUSTERS 0/10`, không ghi đè; `evaluate_pilot.py` NOT_RUN, metrics null; `verify.py` bộ C01-C10 PASS: 50 mô tả, 980 cặp, **0 lượt đọc người độc lập**. Không sửa nhãn để validator xanh. |
| E04 | Preview CP3 ở production | PASS | `next start`: `/vi` và `/en/manager/cp3-preview` đều 404. |
| E01-E02 | Docker cài sạch, restart giữ DB/session/ảnh | NOT RUN | Mục 5. |

## 4. G1, G2 và ca khó

Toàn bộ ca F/N/FB/OV/H trong [ma trận test](Checkpoint3_Test_Matrix.md) là **WAITING-API**. Đầu vào cần có trước khi chạy:

| Cần | Từ | Dùng cho |
| --- | --- | --- |
| Phụ lục API CP3 đã khóa: route, field, mã lỗi, ví dụ JSON thành công/sai quyền/stale | Hải Anh + Chúc (G0) | Chốt expected toàn ma trận |
| Migration follow/feedback/notification + seed demo riêng | Hải Anh | G1-M, E03 |
| Quyết định mở: follower có được feedback không; STAFF/MANAGER có follow không | Hải Anh/Chúc | F08, FB06 |
| API notification assign + mark-read | Chúc | N01-N08 |
| Route điểm đến cho follower/feedback | Dương/Sơn | N06, FB10 |
| `/classify` v1 + proxy web | Thành Lê/Hải Anh | H07-H09 |

UI của Sơn hiện chỉ chạy với dữ liệu mẫu ở `/manager/cp3-preview` (dev). QA không nghiệm thu từ preview.

## 5. Môi trường Docker

`docker compose -f compose.yaml -f compose.cp2.yaml up -d --build --wait` trên E1 không hoàn tất: Docker Hub trả `429 Too Many Requests` khi lấy `node:24-bookworm-slim`, `python:3.13-slim`, `axllent/mailpit`; sau khi lấy được image nền, bước `apt-get install openssl` trong `Dockerfile.cp2` không ra được mạng. Đây là giới hạn của môi trường thử, không phải lỗi code. Log `docker-up.log`.

Việc tiếp: chạy E01/E02 trên Windows của Hoàng Anh với **project và cổng riêng** (`npm run demo:cp2-env`, project `vastfix-cp2-review`), không đụng stack/DB đang dùng của nhóm, không `down -v`.

## 6. Lỗi và ghi chú

| ID | Mức | Mô tả | Owner | Trạng thái |
| --- | --- | --- | --- | --- |
| QA3-01 | P2 (runbook) | Với npm 11.21, `npm ci` không chạy install script của `embedded-postgres`, `@prisma/engines`, `prisma`, `esbuild`, `@swc/core`, `@parcel/watcher` (cảnh báo `install-scripts ... not yet covered by allowScripts`). Script API sau đó lỗi. Cách làm tiếp: chạy tay các script đó (xem runbook CP3 mục 2) hoặc dùng npm 11 bản cũ hơn. Nhóm nên chốt `allowScripts` trong `package.json`. | Hải Anh (quyết định) / QA | OPEN |
| QA3-02 | Ghi chú | Thiếu `.env` thì `typecheck`/`build` lỗi `Cannot resolve environment variable: DATABASE_URL`. Runbook đã yêu cầu `npm run demo:env` trước. | QA | Đã ghi vào runbook |
| QA3-03 | Chặn G3 | Chưa có API/migration CP3 trên remote. | Hải Anh/Chúc | WAITING |

Không có P0/P1 mới trong phạm vi đã chạy. Vì G1/G2 chưa chạy được, **không** kết luận P0/P1 = 0 cho CP3.

## 7. Dữ liệu

| Mục | Trạng thái |
| --- | --- |
| Cụm thật CP3 cả nhóm | 0/10 (WAITING) |
| 2 cụm của Hoàng Anh | WAITING: mẫu ở [`qa/cp3-du-lieu/`](qa/cp3-du-lieu/), cần quan sát thật |
| Đọc gói độc lập | WAITING: chưa có gói CP3 |
| Bộ C01-C10 | Giả lập + nhãn đề xuất của trợ lý; không tính vào pilot/nhãn người |
