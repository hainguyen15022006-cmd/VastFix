# CP4 · Release notes nhánh QA `test/cp4-system-readiness`

Ngày: 17/12/2026. Người giữ: Hoàng Anh (Tích hợp/QA). Bản QA ban đầu dựa trên `main` **057ca4f**. Các mục dưới đây lưu trạng thái lần chạy lịch sử 17/12.

**Không phải bản production-ready.** Nhánh này thêm công cụ và bằng chứng QA cho CP4, cùng 3 sửa nhỏ ở script/config. Nó không chứa tính năng CP4 (SLA, thông báo, quản lý vai, bản đồ...): các tính năng đó đang nằm trên nhánh feature chưa merge vào `main`.

## Bản ghép QA CP3/CP4

Bản ghép trên nền `7041c99` giữ các tính năng CP3/CP4 và đưa hai nhánh QA vào cùng bản chạy. Bản này dùng cổng cấu hình cho toàn bộ Playwright, cùng tag image cho Web và job SLA khi dựng stack thử, và so backup v2 trước khi chạy các dịch vụ ghi dữ liệu. Phần kiểm mới và giới hạn được cập nhật trong [báo cáo CP4](CP4_Test_Report.md).

## 1. Nội dung của nhánh QA ban đầu

| Loại | Thay đổi |
| --- | --- |
| Sửa script/config | F1 `scripts/check-integration.mjs`: `--fallback` dừng/bật AI theo `--project`/`COMPOSE_PROJECT_NAME`, từ chối khi `WEB_URL` khác mặc định mà chưa chỉ rõ project, từ chối khi `AI_URL` không khớp cổng AI của project · F2 `playwright.config.ts`: cổng qua `PLAYWRIGHT_PORT` (mặc định 3100), test health so với `baseURL` · F5 `compose.yaml`: tag image qua `VASTFIX_IMAGE_TAG` (mặc định `local`), ghi chú trong `.env.example` |
| Công cụ QA (`scripts/qa/`) | `sla-oracle.py` (bảng đáp án SLA), `sla-reference-check.mjs` (so hàm SLA của một nhánh với oracle), `seed-cp4-fixture.ts` (seed/clean/counts `[CP4-QA]`), `checksum-snapshot.mjs`, `backup.mjs`, `restore.mjs`, `run-cp4-cases.mjs`, `load-smoke.mjs`; npm `qa:seed-cp4`, `qa:clean-cp4`, `qa:counts-cp4`, `qa:sla-oracle` |
| Compose QA | `compose.cp4qa.yaml` (E4), `compose.cp4restore.yaml`, `compose.cp4e5.yaml` |
| Tài liệu | `docs/cp4/CP4_Test_Plan.md`, `CP4_Test_Report.md`, `CP4_Runbook.md`, `CP4_Demo_Guide.md`, file này; bằng chứng `docs/qa-evidence/2026-12-10_057ca4f/`, `2026-12-17_057ca4f/` |
| `.gitignore` | bỏ qua `backups/`; giữ log trong `docs/qa-evidence/` |

Không đổi logic ứng dụng, schema, migration hay dữ liệu seed chung.

## 2. Known issues

| Mã | Mức | Mô tả | Trạng thái | Owner |
| --- | --- | --- | --- | --- |
| F1 | P2 | `check:integration --fallback` luôn nhắm project `vastfix` | **Đã sửa** trên nhánh này (af4a09f); kiểm 4 trường hợp từ chối/chạy (`f1-guards.log`) và 15/15 trên E4 | Hoàng Anh |
| F2 | P3 | Cổng Playwright cố định 3100 trùng web E4 | **Đã sửa** (af4a09f); `test:ui` 69/69 ở cổng 3150 khi E4 bật và 69/69 ở 3100 mặc định | Hoàng Anh |
| F3 | P3 | `photos:cleanup` dry-run chỉ in số lượng, không in danh sách | Còn mở; tạm dùng SQL + checksum theo Runbook §9 | Hải Anh |
| F4 | P2 | Chưa có cấp MANAGER thứ hai, hạ vai, chặn mất manager cuối trên `main` | Còn mở trên `main`; nhánh `feat/cp34-sla-manager-integration` đã có `src/lib/cp4/roles.ts` (chưa merge, chưa kiểm hệ thống) | Hải Anh |
| F5 | P3 | Tag image cố định trong `compose.yaml` | **Đã sửa** (af4a09f); build với `VASTFIX_IMAGE_TAG=cp4qa` không đổi ID `vastfix-*:local` (`f5-images.txt`) | Hoàng Anh |
| F6 | P3 | Repo chưa có backup/restore chính thức | Đề xuất dùng `scripts/qa/backup.mjs`/`restore.mjs` theo Runbook §7–8 (đã kiểm O04–O06); cần nhóm review trước khi gọi là chính thức | Hoàng Anh, Hải Anh |

## 3. Phần WAITING (chờ tính năng vào `main`)

| Ca | Tính năng cần | Hiện có ở đâu |
| --- | --- | --- |
| S01–S17 hệ thống | Máy tính SLA, lịch, override, version | `feat/cp34-sla-manager-integration` (b3d5e04): `src/lib/cp4/sla-calendar.ts`, `sla-policies.ts`, `sla-workflow.ts`. Hàm `calculateSlaDeadline` khớp oracle 13/13 (S01–S12, S14) khi chạy riêng — **chỉ tham khảo** |
| J01–J11 | Job nhắc hạn, one-shot, dedupe | cùng nhánh: `scripts/sla-reminders.ts` (`--once`/`--watch`, bật bằng `VASTFIX_CP4_SLA=1`), `src/lib/cp4/sla-reminders.ts` nhận thời điểm làm tham số; chưa có clock injectable cho toàn app |
| R03–R05 | Đổi/hạ vai, manager cuối | cùng nhánh: `src/lib/cp4/roles.ts`, `/api/manager/users` |
| C02–C03 | Catalog `active`, sửa catalog | cùng nhánh: migration `20261211010000_cp4_platform`, `/api/manager/catalog` |
| M03–M07 | Tìm không dấu, filter, bản đồ | cùng nhánh: `src/lib/cp4/map.ts`, migration CP4; chưa kiểm |
| A04 | Cache gợi ý | `codex/thanh-le-cp3-cp4` (embedding); chưa kiểm |
| A05, A06 | Benchmark theo model version, dữ liệu EN | `feat/cp4-final-evaluation` (ronaldo07az); chờ Thành Lê/Công Thành |
| O07 | Người thứ hai chạy Runbook | NOT RUN |

Khi các nhánh trên vào `main`: rebase nhánh QA, rebuild `cp4qa`, chạy lại toàn bộ suite, các ca WAITING và O01–O02 (nâng cấp 057ca4f → `main` mới có migration CP3/CP4).

## 4. Kết quả tải thử (không phải số production)

E4, 10/12/2026, `scripts/qa/load-smoke.mjs`: 700 request, 0 lỗi. `/api/manager/issues` p95 81 ms (10 đồng thời, 204 req/s); `/api/health` p95 51 ms; `/api/duplicate-suggestions` (AI baseline) p95 55 ms. Web chạy `next dev` trong Docker Desktop trên Windows, DB ~126 Issue. Không dùng số này để kết luận năng lực production.
