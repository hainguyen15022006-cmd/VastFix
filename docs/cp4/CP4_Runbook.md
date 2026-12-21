# CP4 · Runbook vận hành stack QA riêng

Người viết: Hoàng Anh (Tích hợp/QA). Bản này áp dụng cho `main` sau khi ghép QA CP3 và CP4. Dựng một project Docker riêng với DB và volume ảnh riêng để chạy các lệnh tạo dữ liệu, dọn fixture, sao lưu và khôi phục.

Mọi lệnh chạy trong thư mục repo (PowerShell hoặc Git Bash). Không có secret trong tài liệu này: mật khẩu sinh ngẫu nhiên vào `.env` (không đưa lên Git).

## 1. Yêu cầu

| Thành phần | Phiên bản đã dùng |
| --- | --- |
| Node.js | 24.19 (tối thiểu 24.11) |
| Docker Desktop | engine 29.9, có `docker compose` hỗ trợ tag `!override` |
| Python (tùy chọn) | 3.13+ cho `pytest ai-service/tests` và `scripts/qa/sla-oracle.py` |
| Chrome | cho `npm run test:ui` (`PLAYWRIGHT_CHANNEL=chrome`) |

## 2. Biến cấu hình (không chứa secret)

| Biến | Nơi đặt | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `VASTFIX_IMAGE_TAG` | môi trường / `.env` | `local` | Tag image `vastfix-web`/`vastfix-ai` trong `compose.yaml`; đặt tag riêng khi build nhánh khác |
| `VASTFIX_DB_PORT`, `VASTFIX_WEB_PORT`, `VASTFIX_AI_PORT`, `VASTFIX_MAIL_UI_PORT` | `.env` | 5434, 3000, 8000, 8025 | Cổng stack chung; stack QA dùng file override thay vì đổi các biến này |
| `COMPOSE_PROJECT_NAME` | môi trường | — | Project mà `check:integration --fallback` sẽ dừng/bật service `ai` |
| `WEB_URL`, `AI_URL`, `MAIL_URL` | môi trường | 3000/8000/8025 | Địa chỉ cho `check:integration` |
| `PLAYWRIGHT_PORT` | môi trường | 3100 | Cổng `next start` của `npm run test:ui` |
| `PLAYWRIGHT_CHANNEL` | môi trường | — | `chrome` để dùng Chrome cài sẵn |
| `CP4_QA_PASSWORD` | `.env` | — | Mật khẩu 6 tài khoản fixture `[CP4-QA]` (≥ 12 ký tự, sinh ngẫu nhiên) |
| `*_TEST_PORT`, `*_TEST_DB_PORT`, `*_TEST_AI_PORT` | môi trường | xem từng `scripts/check-*.mjs` | Cổng của suite E1 khi có phiên khác chạy song song |

Bảng cổng stack QA:

| Project | File override | DB | Web | AI | Mailpit UI |
| --- | --- | --- | --- | --- | --- |
| `vastfix` (nhóm, không đụng) | — | 5434 | 3000 | 8000 | 8025 |
| `vastfix-cp4` (E4) | `compose.cp4qa.yaml` | 5444 | 3100 | 8100 | 8125 |
| `vastfix-restore` | `compose.cp4restore.yaml` | 5454 | 3110 | 8110 | 8135 |
| `vastfix-upg` (E5) | `compose.cp4e5.yaml` | 5464 | 3140 | 8140 | 8145 |

## 3. Chuẩn bị

```powershell
git fetch origin
git switch main
git pull --ff-only origin main
npm ci
npm run demo:env                          # tạo .env, BETTER_AUTH_SECRET và mật khẩu demo ngẫu nhiên
```

Thêm mật khẩu fixture vào `.env` (một lần):

```powershell
node -e "console.log('CP4_QA_PASSWORD=' + require('crypto').randomBytes(18).toString('base64url'))" >> .env
```

## 4. Dựng stack riêng E4

```powershell
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml up -d --build --wait
docker compose -p vastfix-cp4 ps
```

Kiểm: `http://127.0.0.1:3100/api/health` trả `{"status":"ok","database":"ok"}`. Image QA dùng tag `cp4qa` riêng cho web, migrate, AI và job SLA.

Để thử SLA với lịch minh họa, đặt `VASTFIX_CP4_SLA=1` trong cấu hình riêng và chạy:

```powershell
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml --profile sla up -d --build --wait
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml run --rm --no-deps migrate npm run db:seed:cp4-demo
```

Tạo và tiếp nhận phiếu mới để có chu kỳ SLA. Các fixture có sẵn chỉ cung cấp hạn thủ công. Lịch seed là lịch minh họa chờ xác nhận.

## 5. Seed fixture `[CP4-QA]`

Fixture ghi ảnh vào volume, nên chạy trong container `migrate` có gắn volume ảnh của E4 (Git Bash cần `MSYS_NO_PATHCONV=1`):

```powershell
$env:CP4_QA_PASSWORD = (Select-String -Path .env -Pattern '^CP4_QA_PASSWORD=(.+)$').Matches[0].Groups[1].Value
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml run --rm --no-deps -e CP4_QA_PASSWORD -e VASTFIX_UPLOAD_DIR=/app/data/private/photos -v vastfix-cp4_vastfix_photo_data:/app/data/private/photos migrate node --import tsx scripts/qa/seed-cp4-fixture.ts
```

Kết quả mong đợi: 6 tài khoản `cp4qa.*@usth.edu.vn`, 120 Issue (SUBMITTED 30, TRIAGED 20, ASSIGNED 20, IN_PROGRESS 20, AWAITING_REVIEW 15, CLOSED 15), 3 tòa, 18 khu, 12 ảnh. Chạy lại không tạo trùng (`createdIssues: 0`). Đếm lại: thêm tham số `counts`.

## 6. Kiểm thử

```powershell
npm run typecheck; npm run build
npm run test:workflow; npm run test:merges; npm run test:photos; npm run test:reporter-flow; npm run test:smtp
$env:PLAYWRIGHT_CHANNEL="chrome"; $env:PLAYWRIGHT_PORT="3150"; npm run test:ui
$env:COMPOSE_PROJECT_NAME="vastfix-cp4"; $env:WEB_URL="http://127.0.0.1:3100"; $env:AI_URL="http://127.0.0.1:8100"; $env:MAIL_URL="http://127.0.0.1:8125"
npm run check:integration -- --write --auth --fallback
node --env-file=.env scripts/qa/run-cp4-cases.mjs --out cases-e4.json
python scripts/qa/sla-oracle.py
```

`check:integration --fallback` xác minh cổng Web và AI thuộc cùng project. Khi có `--auth`, nó kiểm cả cổng Mailpit. Script in project và tạm dừng đúng container AI đã xác minh.

## 7. Backup đồng bộ

```powershell
node scripts/qa/backup.mjs --project vastfix-cp4 --out backups\cp4-<ngày>
```

Chọn thư mục đầu ra mới cho mỗi lượt. Script tạm dừng Web và job SLA đang chạy, lưu DB và ảnh, chụp checksum, rồi bật lại đúng dịch vụ đã dừng. Manifest v2 ghi hash từng file, migration và hash các bảng CP3/CP4. `backups/` nằm ngoài Git và Docker build context. Script từ chối project `vastfix`.

## 8. Khôi phục vào project mới

```powershell
node scripts/qa/restore.mjs --from backups\cp4-<ngày> --project vastfix-restore --compose compose.yaml,compose.cp4restore.yaml
```

Script kiểm manifest và chỉ khôi phục vào project trống. Sau khi phục hồi DB và ảnh, nó so migration, các bảng nghiệp vụ và ảnh trước khi khởi động Web, migrate hoặc job SLA. Kết quả khôi phục phải có `differences: 0` và hai digest khớp nhau. Với archive v1, phạm vi đối chiếu bảng giữ theo snapshot CP2.

Khi kiểm **nâng cấp**, lưu snapshot v2 trước khi đổi image bằng `checksum-snapshot.mjs --project vastfix-upg --out before.json`. Sau khi migrate, truyền `--compare before.json --upgrade` vào cùng script để chấp nhận migration và dữ liệu seed mới, đồng thời kiểm toàn bộ dòng cũ và ảnh. Dùng chế độ mặc định để so khôi phục hoặc restart cùng phiên bản.

## 9. Dọn ảnh nháp

```powershell
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml run --rm --no-deps -e VASTFIX_UPLOAD_DIR=/app/data/private/photos -v vastfix-cp4_vastfix_photo_data:/app/data/private/photos migrate npm run photos:cleanup
# xem số candidates; chỉ khi đúng mới chạy:
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml run --rm --no-deps -e VASTFIX_UPLOAD_DIR=/app/data/private/photos -v vastfix-cp4_vastfix_photo_data:/app/data/private/photos migrate npm run photos:cleanup -- --apply
```

Lưu ý: dry-run chỉ in số lượng (known issue F3). Để duyệt danh sách, chạy SQL `SELECT id FROM "Photo" WHERE "reportId" IS NULL AND "submissionEventId" IS NULL AND "createdAt" < now() - interval '7 days'` trên DB của stack QA và chụp checksum trước/sau bằng `scripts/qa/checksum-snapshot.mjs`.

## 10. Dọn fixture và gỡ stack QA

```powershell
# Xem trước dữ liệu thuộc đúng các tài khoản và danh mục fixture
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml run --rm --no-deps -e VASTFIX_UPLOAD_DIR=/app/data/private/photos -v vastfix-cp4_vastfix_photo_data:/app/data/private/photos migrate node --import tsx scripts/qa/seed-cp4-fixture.ts clean
# Thêm --apply sau khi xem kế hoạch. Script dừng nếu có liên kết ngoài fixture.

# gỡ hẳn stack QA (KHÔNG BAO GIỜ dùng với project vastfix)
docker compose -p vastfix-cp4 -f compose.yaml -f compose.cp4qa.yaml down -v
docker compose -p vastfix-restore -f compose.yaml -f compose.cp4restore.yaml down -v
docker compose -p vastfix-upg -f compose.yaml -f compose.cp4e5.yaml down -v
docker image rm vastfix-web:cp4qa vastfix-ai:cp4qa vastfix-web:cp4e5base vastfix-ai:cp4e5base
```

`down -v` xóa volume vĩnh viễn: kiểm tên project trước khi chạy.

## 11. Nâng cấp (E5)

1. Xuất bản cũ: `git archive <commit cũ> | tar -x -C <thư mục tạm>`, chép `.env` và `compose.cp4e5.yaml` vào đó.
2. Trong thư mục tạm: `$env:CP4_E5_TAG="cp4e5base"; docker compose -p vastfix-upg -f compose.yaml -f compose.cp4e5.yaml up -d --build --wait`, seed fixture, `node scripts/qa/checksum-snapshot.mjs --project vastfix-upg --out before.json` (chạy từ repo).
3. Trong repo: `$env:CP4_E5_TAG="cp4qa"; docker compose -p vastfix-upg -f compose.yaml -f compose.cp4e5.yaml up -d --wait --no-build`.
4. `node scripts/qa/checksum-snapshot.mjs --project vastfix-upg --out after.json --compare before.json` → `differences: 0` (trừ khi migration mới có chủ ý đổi dữ liệu; khi đó ghi rõ dòng nào đổi).
