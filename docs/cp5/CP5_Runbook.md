# CP5 · Runbook dựng, nâng cấp, sao lưu và khôi phục

Người viết: Hoàng Anh (QA, tích hợp, triển khai). Việc 5-QA1 và 5-QA3 trong kế hoạch CP5.
Bản áp dụng: `origin/main` **7041c99** (Hải Anh ghép CP3 + CP4, 17/12/2026). Khi Hải Anh chốt mã khác (5-HA1), thay mã ở mục 1 rồi chạy lại mục 4–7.

Tài liệu không chứa mật khẩu, URL riêng hay khóa thật. Các giá trị đó sinh vào `.env` (Git bỏ qua) hoặc chia sẻ qua kênh nhóm dùng cho thông tin truy cập.

## 1. Bản đang kiểm

| Mục | Giá trị |
| --- | --- |
| Commit ứng dụng | `7041c99` Merge VastFix checkpoint 3 and 4 integration |
| Nhánh QA | `test/cp5-release-qa` = 7041c99 + công cụ QA + tài liệu này (không đổi code ứng dụng) |
| Migration | 7 cái, mới nhất `20261211010000_cp4_platform` |
| Image đã build | `vastfix-web:cp5qa` 2.07 GB · `vastfix-ai:cp5qa` 201 MB |
| Chế độ AI | `baseline-v1` (đọc ở `GET :8000/health` → `model_version`) |
| Cờ tính năng mặc định | `VASTFIX_CP4_SLA=0`, `VASTFIX_CP4_ACTIVE_TARGET_MERGES=0`, `VASTFIX_DUPLICATE_MODE=single`, `VASTFIX_CAMPUS_BOUNDS` trống |

Cờ nào bật cho bản nộp là quyết định của Hải Anh và Chúc (5-HA3). Đổi cờ thì ghi vào release notes và chạy lại T04, T05, T10.

## 2. Yêu cầu máy

| Thành phần | Đã dùng khi kiểm 17/12 |
| --- | --- |
| Docker Desktop / Engine | 29.9.3, có `docker compose` hỗ trợ `!override` |
| Node.js | 24.19 (tối thiểu 24.11, dưới 25) |
| Python | 3.13+ (chỉ cho pytest AI và `scripts/qa/sla-oracle.py`) |
| Chrome | cho test UI và kiểm trình duyệt (`PLAYWRIGHT_CHANNEL=chrome`) |
| Tài nguyên khi chạy | web 464 MiB, DB 44 MiB, AI 35 MiB, Mailpit 7 MiB RAM; CPU gần 0 khi rảnh |
| Đĩa | khoảng 2.3 GB cho hai image, cộng dữ liệu DB và ảnh |

## 3. Dịch vụ, cổng và log

| Dịch vụ | Việc | Cổng bản chung `vastfix` | Cổng QA `vastfix-cp5` | Kiểm sống |
| --- | --- | --- | --- | --- |
| `db` | PostgreSQL 17 | 5434 | 5474 | `pg_isready` (healthcheck) |
| `migrate` | `db:deploy` → `db:seed` → `db:verify`, chạy một lần mỗi `up` | — | — | thoát mã 0 |
| `web` | Next.js, API, đăng nhập | 3000 | 3170 | `GET /api/health` → `{"status":"ok","database":"ok"}` |
| `ai` | FastAPI gợi ý trùng và phân loại | 8000 | 8170 | `GET /health` → `model_version` |
| `mailpit` | hộp thư thử cho email xác minh | 8025 | 8175 | mở UI |
| `sla-reminders` | job nhắc hạn (profile `sla`, cần `VASTFIX_CP4_SLA=1`) | — | — | log JSON `job: sla-reminders` |

Mọi cổng chỉ mở trên `127.0.0.1`. Trên máy đích, nếu cần cho máy thứ hai truy cập thì đặt reverse proxy hoặc đổi bind có chủ ý, rồi ghi lại vào mục 9.

Đọc log:

```powershell
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml ps -a
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml logs --tail=100 web
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml logs migrate
```

## 4. Cài mới (bản sạch)

```powershell
git fetch origin
git switch test/cp5-release-qa
npm ci
npm run demo:env        # tạo .env: BETTER_AUTH_SECRET và mật khẩu 3 tài khoản demo, sinh ngẫu nhiên
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml up -d --build --wait
```

Trên máy đích dùng project `vastfix` và `compose.yaml` gốc (cổng 3000/8000/5434/8025): `npm run stack:up` rồi `npm run stack:ps`.

Đo ngày 17/12 trên máy QA: build và lên đủ dịch vụ healthy trong **1 phút 32 giây** (có cache lớp npm).

Smoke sau khi lên:

```powershell
$env:COMPOSE_PROJECT_NAME="vastfix-cp5"; $env:WEB_URL="http://127.0.0.1:3170"; $env:AI_URL="http://127.0.0.1:8170"; $env:MAIL_URL="http://127.0.0.1:8175"
npm run check:integration -- --auth --fallback --report docs/qa-evidence/<ngày>_<commit>/check-integration.md
```

Kết quả đúng: 15 đạt, 0 lỗi. Ca `FB-01` tạm dừng service `ai` của đúng project đã ghi rồi bật lại. **Không chạy `--fallback` khi một bộ test khác đang gọi AI của cùng project**: ngày 17/12 ca này làm hỏng một lần chạy `test:cp3-foundation` chạy song song (xem test report).

## 5. Tài khoản demo ba vai

`migrate` seed 3 tài khoản demo cố định (REPORTER, STAFF, MANAGER). Mật khẩu nằm trong `.env` (`VASTFIX_DEMO_*_PASSWORD`), không ghi ở đây. Đăng nhập demo qua `/api/dev/session` chỉ bật khi `VASTFIX_DEMO_AUTH=1` và truy cập từ loopback.

Tài khoản đăng ký thật (`@usth.edu.vn`) nhận email xác minh ở Mailpit, mặc định vai REPORTER. Cấp STAFF bằng `npm run auth:grant-staff`, quản lý đầu tiên bằng `npm run auth:bootstrap-manager` (đều ghi nhật ký đổi vai).

Dữ liệu QA lớn hơn (6 tài khoản `cp4qa.*`, 120 Issue đủ 6 trạng thái, 3 tòa, 18 khu, 12 ảnh):

```powershell
# thêm một lần: CP4_QA_PASSWORD=<chuỗi ngẫu nhiên ≥ 12 ký tự> vào .env
$env:CP4_QA_PASSWORD = (Select-String -Path .env -Pattern '^CP4_QA_PASSWORD=(.+)$').Matches[0].Groups[1].Value
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml run --rm --no-deps -e CP4_QA_PASSWORD -e VASTFIX_UPLOAD_DIR=/app/data/private/photos -v vastfix-cp5_vastfix_photo_data:/app/data/private/photos migrate node --import tsx scripts/qa/seed-cp4-fixture.ts
```

Chạy lại không tạo trùng. Fixture demo chính thức (ca A21 tầng 4, hai phiếu gộp/hủy, ca gần hạn) chờ Chúc, Dương và Sơn bàn giao; khi có, thêm lệnh seed vào đây.

## 6. Restart giữ dữ liệu

```powershell
node scripts/qa/checksum-snapshot.mjs --project vastfix-cp5 --out before.json
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml down        # KHÔNG thêm -v
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml up -d --wait --no-build
node scripts/qa/checksum-snapshot.mjs --project vastfix-cp5 --out after.json --compare before.json
```

Đúng khi `differences: 0`. Đo 17/12: down + up mất **21 giây**, 0 khác biệt trên 123 Report, 123 Issue, 12 file ảnh.

## 7. Sao lưu và khôi phục sang bản sao

```powershell
node scripts/qa/backup.mjs --project vastfix-cp5 --out backups\cp5-<ngày>
node scripts/qa/restore.mjs --from backups\cp5-<ngày> --project vastfix-cp5-restore --compose compose.yaml,compose.cp5restore.yaml
node --env-file=.env scripts/qa/restore-open-check.mjs --web http://127.0.0.1:3180 --project vastfix-cp5-restore
```

- `backup.mjs` dừng `web` để chụp nhất quán, `pg_dump -Fc`, tar volume ảnh, ghi `manifest.json` (sha256 từng file, số dòng, migration), rồi bật lại `web`. Từ chối project `vastfix` của nhóm.
- `restore.mjs` kiểm sha256 theo manifest, chỉ khôi phục vào project trống, rồi so checksum. Đúng khi `restoredDigest` bằng `backupDigest` và `differences: 0`.
- `restore-open-check.mjs` đăng nhập thật bằng `cp4qa.manager`, mở một Issue có ảnh, tải ảnh và kiểm người chưa đăng nhập bị chặn.

Đo 17/12: sao lưu **4 giây**, khôi phục và so checksum **20 giây**. Ảnh tải từ bản sao có sha256 trùng bản gốc; người chưa đăng nhập nhận 401.

Trên máy đích: chép thư mục `backups\cp5-<ngày>` sang máy dự phòng qua kênh có quyền (chứa dữ liệu thật), không đưa lên Git.

## 8. Nâng cấp DB có dữ liệu

Thử từ bản CP2 `057ca4f` (main trước khi ghép CP3/4) lên 7041c99 trên cùng volume:

```powershell
# 1. Bản cũ, trong thư mục tạm
git archive 057ca4f | tar -x -C <thư mục tạm>
# chép .env, compose.cp5upg.yaml và scripts/qa vào thư mục tạm, rồi trong thư mục đó:
$env:CP5_UPG_TAG="cp5upgbase"; docker compose -p vastfix-cp5-upg -f compose.yaml -f compose.cp5upg.yaml up -d --build --wait
# seed fixture như mục 5 (đổi project và volume thành vastfix-cp5-upg)
# 2. Trong repo
node scripts/qa/checksum-snapshot.mjs --project vastfix-cp5-upg --out upg-before.json
$env:CP5_UPG_TAG="cp5qa"; docker compose -p vastfix-cp5-upg -f compose.yaml -f compose.cp5upg.yaml up -d --wait --no-build
node scripts/qa/checksum-snapshot.mjs --project vastfix-cp5-upg --out upg-after.json --compare upg-before.json
```

Kết quả 17/12: chuyển image, chạy 2 migration mới và healthy trong **12 giây**. Report, Issue (gồm `dueAt` cũ), sự kiện, ảnh và vai giữ nguyên. Khác biệt duy nhất là 2 danh mục `HVAC` và `CIVIL` do seed mới thêm, đúng chủ ý. Đăng nhập và mở phiếu có ảnh sau nâng cấp đều được.

Lùi bản: migration CP3/4 chỉ thêm bảng và cột, nhưng image cũ không biết cột mới. Cách lùi an toàn là khôi phục bản sao lưu chụp trước khi nâng cấp (mục 7), không chạy image cũ trên DB đã nâng cấp.

## 9. Máy đích và máy thứ hai (điền khi Hải Anh chốt)

| Mục | Giá trị |
| --- | --- |
| Máy chủ đích | _chưa chốt_ |
| Người có quyền truy cập | _chưa chốt_ |
| URL từ máy thứ hai | _chưa chốt_ (ghi ở kênh nhóm nếu là URL riêng) |
| Máy dự phòng | _chưa chốt_ |
| Commit đang chạy | xem `git rev-parse --short HEAD` trong thư mục triển khai và `model_version` ở `/health` của AI |

## 10. Job SLA

```powershell
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml run --rm --no-deps -e VASTFIX_CP4_SLA=1 migrate npm run -s sla:reminders -- --once
```

Khi cờ tắt, job in `status: disabled` và không làm gì. Khi bật, mỗi lần in `checked`, `created`, `conflicts`. Chạy liên tiếp hai lần không tạo nhắc trùng. Chạy nền bằng profile: `--profile sla up -d` kèm `VASTFIX_CP4_SLA=1` trong `.env`.

## 11. Đặt lại dữ liệu demo

Cách nhanh và chắc nhất là khôi phục bản sao lưu "demo sạch" chụp ngay sau khi seed fixture demo:

```powershell
docker compose -p <project demo> -f compose.yaml -f <override> down -v      # xóa vĩnh viễn volume của project đó: kiểm tên trước
node scripts/qa/restore.mjs --from backups\demo-sach --project <project demo> --compose compose.yaml,<override>
```

Chỉ xóa dữ liệu `[CP4-QA]`: `node --import tsx scripts/qa/seed-cp4-fixture.ts clean` (dry-run), thêm `--apply` sau khi xem kế hoạch.

## 12. Gỡ stack QA

```powershell
docker compose -p vastfix-cp5 -f compose.yaml -f compose.cp5qa.yaml down -v
docker image rm vastfix-web:cp5qa vastfix-ai:cp5qa
```

`down -v` xóa volume vĩnh viễn. Không bao giờ chạy với project `vastfix` của nhóm.
