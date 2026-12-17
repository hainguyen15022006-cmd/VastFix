# CP3 · Runbook dựng bản chung, nâng cấp và chạy kiểm thử (bản nháp)

Người viết: Hoàng Anh. Bản 2, 17/12/2026, áp dụng nhánh `test/cp3-integration` (commit code `158e5da`). Hướng dẫn CP2 đầy đủ vẫn ở [bàn giao CP2](Checkpoint2_Final_Handoff.md).

## 1. Yêu cầu máy

- Node `>=24.11 <25`. Docker Desktop đang chạy nếu dựng stack. Google Chrome cho Playwright.
- Windows: repo ở đường dẫn không dấu, không trong OneDrive. Linux: không chạy script API bằng `root` (`initdb` từ chối).
- Không commit `.env`, `data/private/`, model, DB dump. Không đưa mật khẩu/cookie/token vào log hay tài liệu.

## 2. Lấy bản chung và cài

```bash
git fetch origin
git switch test/cp3-integration      # hoặc nhánh ứng viên CP3 Hải Anh công bố
npm ci
npm run demo:env                     # bắt buộc trước typecheck/build, tạo .env không ghi đè giá trị có sẵn
```

**npm 11.21 trở lên (lỗi QA3-01):** nếu `npm ci` in `install-scripts ... not yet covered by allowScripts`, chạy tay các script cần thiết rồi mới test:

```bash
(cd node_modules/@embedded-postgres/linux-x64 && node scripts/hydrate-symlinks.js)   # Windows: @embedded-postgres/windows-x64 nếu có script tương ứng
(cd node_modules/@prisma/engines && node scripts/postinstall.js)
(cd node_modules/prisma && node scripts/preinstall-entry.js)
(cd node_modules/esbuild && node install.js)
(cd node_modules/@swc/core && node postinstall.js)
```

## 3. Kiểm thử không cần stack (mỗi lần có bản ghép mới)

```bash
npm run typecheck
npm run build
npm run test:smtp
npm run test:workflow
npm run test:photos
npm run test:merges
npm run test:reporter-flow
PLAYWRIGHT_CHANNEL=chrome npm run test:ui
npm run test:cp2
python -m pytest -q evaluation/duplicate-detection
(cd ai-service && python -m pytest -q tests)
```

Windows PowerShell: `$env:PLAYWRIGHT_CHANNEL="chrome"; npm.cmd run test:ui`. Các script API dùng PostgreSQL tạm, không đụng DB nhóm.

Kiểm CP3/CP4 (DB tạm, không đụng DB nhóm):

```bash
npm run test:cp3-foundation
npm run test:cp4-platform
node scripts/check-duong-cp2.mjs --cp34
node scripts/qa-cp3-g1g2.mjs --json test-results/qa-cp3-g1g2.json   # script QA độc lập, cần npm run build trước
```

`qa-cp3-g1g2` dùng cổng 3161/55493 (đổi bằng `QA_CP3_PORT`, `QA_CP3_DB_PORT`). Muốn thử classify với AI thật: chạy `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000` trong `ai-service`, rồi `CP3_REAL_AI_URL=http://127.0.0.1:8000 npm run test:cp3-foundation`.

Lưu log vào `docs/qa-evidence/<ngày>_<commit ngắn>/`, cập nhật [báo cáo CP3](Checkpoint3_Test_Report.md) và cột trạng thái trong [ma trận](Checkpoint3_Test_Matrix.md).

## 4. Docker: cài sạch trong project riêng

Không chạy test ghi dữ liệu vào stack đang dùng của nhóm (project `vastfix`, DB cổng 5434).

```bash
npm run demo:cp2-env      # tạo data/private/cp2-review.env: cổng 3300/55490/18026/18482, project vastfix-cp2-review
docker compose -p vastfix-cp2-review --env-file data/private/cp2-review.env -f compose.yaml -f compose.cp2.yaml up -d --build --wait
docker compose -p vastfix-cp2-review --env-file data/private/cp2-review.env -f compose.yaml -f compose.cp2.yaml ps -a
```

Kỳ vọng: `db`, `web`, `ai`, `mailpit` healthy; `migrate` exit 0. Thêm `-f ai-service/compose.e5.yaml` khi đã chạy `python ai-service/prepare_model.py .venv/e5-small` (cần Internet tới huggingface).

## 5. Restart giữ DB/session/ảnh

1. Đăng nhập REPORTER, tạo Report có ảnh; ghi `reportId`, SHA-256 của ảnh tải về và số dòng các bảng `Report`, `Photo`, `IssueEvent`.
2. `docker compose -p vastfix-cp2-review ... stop` rồi `... up -d --wait` (không `down -v`).
3. Reload trình duyệt: session còn; tải lại ảnh, so SHA-256; đếm lại các bảng.
4. Ghi kết quả vào E02 kèm commit và máy đã chạy.

Script có sẵn làm việc này trên project riêng: `CP2_RECORD_VIDEO=1 node --env-file=data/private/cp2-review.env scripts/check-cp2-integrated.mjs --write` (cần overlay E5).

## 6. Nâng cấp DB CP2 → CP3

Migration CP3 `20261211000000_cp3_foundation` và các migration CP4 chỉ thêm, không xóa dữ liệu (đã PASS trên DB tạm). Trên DB Docker thật:

1. Backup DB trước: `docker compose -p <project> exec db pg_dump -U vastfix_dev vastfix_dev > backup-<ngày>.sql` (để ngoài repo).
2. Tính checksum các bảng CP2 (Report, Photo, Issue, IssueEvent, merge) trước nâng cấp.
3. Chạy service `migrate` (`db:deploy` → `db:seed` → `db:verify`).
4. So checksum: dữ liệu CP2 không đổi. Luồng CP2 chính (`test:cp2`) vẫn đạt.
5. Không reset DB để né lỗi; lỗi migration báo Hải Anh kèm log.

## 7. Tài khoản thử

REPORTER A, REPORTER B, STAFF A, STAFF B, MANAGER, đều `@usth.edu.vn`, đăng ký và xác minh qua Mailpit. Cấp MANAGER đầu tiên và STAFF theo [bàn giao CP2](Checkpoint2_Final_Handoff.md) (`auth:bootstrap-manager`, `auth:grant-staff`), trỏ `DATABASE_URL` vào DB của project đang thử.

## 8. Dọn ảnh nháp

`npm run photos:cleanup` chỉ dry-run. Đọc kết quả trước, rồi mới thêm `-- --apply`. Ảnh gốc/evidence đã nộp không bị chọn.
