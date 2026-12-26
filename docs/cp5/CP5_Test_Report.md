# CP5 · Báo cáo kiểm thử và checklist T01–T12

Người kiểm: Hoàng Anh (QA, tích hợp, triển khai). Việc 5-QA1, 5-QA2 và phần chạy được tại máy của 5-QA3.
Lần chạy: 17/12/2026, 23:07–23:20 (giờ Việt Nam). Bằng chứng: `docs/qa-evidence/2026-12-17_7041c99/`.

## 0. Cập nhật 26/12: bản ghép thử các nhánh CP5

Từ 17/12, `main` lên **c3cb605** (Hải Anh nhập phần QA CP3/CP4) và nhóm đẩy 5 nhánh CP5, chưa nhánh nào vào `main`. Để báo sớm cho Hải Anh (5-HA1), tôi ghép thử trên máy QA, không đẩy lên GitHub:

`c3cb605` + `demo/cp5-ai` (Hải Anh, gồm `feat/thanh-le-cp5-ai`) + `feat/cp5-chuc-workflow` + `feat/cp5-manager-finalization` (Sơn) + `feat/cp5-final-evaluation` (Công Thành) = bản thử **15441d0** (nhánh local `qa/cp5-trial-integration`).

- Chỉ có **một xung đột**, ở `scripts/check-cp4-platform.mjs`: Hải Anh/Thành Lê thêm cờ `--cp5-ai`, Sơn thêm `--cp5-manager-only`, `--cp5-so23-only`, `--cp5-demo-only` cùng một chỗ. Giữ cả hai khối là đủ; không đụng code sản phẩm.
- **Chưa có nhánh CP5 nào của Dương** (luồng người báo và nhân viên, 5-DU1 đến 5-DU5).

Kết quả trên 15441d0 (bằng chứng `docs/qa-evidence/2026-12-26_15441d0/`):

| Kiểm | Kết quả |
| --- | --- |
| typecheck, build | ĐẠT |
| Compose `compose.yaml` + `compose.cp5-demo.yaml` + profile `sla` (SLA và gộp mở rộng bật, seed demo A21/2H) | 6 dịch vụ lên, 2 phút 11 giây; migrate thoát 0; job SLA chạy mỗi 60 giây không lỗi |
| `check:integration --auth --fallback` | ĐẠT 15/15 |
| CP2 ba vai trên Chrome | ĐẠT 9 nhóm |
| CP3 `--manager-browser` | ĐẠT 11 nhóm |
| CP4 `--sla --manager-browser --cp5-manager-browser` | ĐẠT 21 nhóm |
| CP5 `--cp5-so23-only` / `--cp5-demo-only` | ĐẠT 8 nhóm / 5 nhóm |
| UI Playwright | ĐẠT 83/83 (thêm 7 ca CP5 của Sơn) |
| workflow, merges 12, photos 9, reporter-flow, SMTP 4 | ĐẠT |
| pytest AI | ĐẠT 29, bỏ qua 1 (máy QA chưa cài `requirements-embedding.txt`) |
| Backup → restore sang bản sao | 0 khác biệt, 6 s + 22 s; đăng nhập, mở phiếu, ảnh đúng, ẩn danh 401 |

Chưa chạy trên bản thử: chế độ **E5** (`ai-service/compose.e5.yaml` + `compose.cp5-ai.yaml`) và ca `--cp5-ai`, vì máy QA chưa có file model (`Xenova/multilingual-e5-small`, khoảng 135 MB, tải bằng `ai-service/prepare_model.py` có kiểm SHA-256). Theo bàn giao của Hải Anh, đây là việc Hoàng Anh cần dựng lại và tập trên máy trình chiếu.

Khi Hải Anh chốt commit chung, chạy lại bảng trên đúng mã đó; số của bản thử chỉ là cảnh báo sớm.

## 1. Tóm tắt (lần chạy 17/12 trên 7041c99)

Bản chung `origin/main` **7041c99** dựng sạch bằng Compose, lên đủ web, PostgreSQL, AI và Mailpit, đăng nhập được ba vai. Toàn bộ bộ test sẵn có trong repo đều đạt trên commit này. Sao lưu, khôi phục sang bản sao, restart và nâng cấp DB từ CP2 đều giữ nguyên dữ liệu và ảnh.

Không có lỗi P0 hay P1. Hai lần chạy đầu bị lỗi do môi trường kiểm (mục 4), chạy lại đều đạt.

Chưa làm được: chạy trên máy đích, chạy từ máy thứ hai, thiết bị di động thật, video dự phòng, đáp án SLA trên fixture của Chúc, chạy lại evaluator cùng Công Thành. Các mục này chờ người hoặc tài nguyên ở mục 5.

## 2. Môi trường

| Mục | Giá trị |
| --- | --- |
| Commit ứng dụng | 7041c99 (nhánh QA `test/cp5-release-qa`, code ứng dụng không đổi) |
| Máy | máy QA Windows 11, Docker Desktop 29.9.3, 32 CPU, 7.4 GiB cho Docker |
| Stack | project `vastfix-cp5`, cổng web 3170, AI 8170, DB 5474, Mailpit 8175 (không đụng project `vastfix` của nhóm) |
| Node / Python / trình duyệt | Node 24.19, Python 3.14, Chrome qua Playwright 1.65.1 |
| Chế độ AI | `baseline-v1`, `VASTFIX_DUPLICATE_MODE=single` |
| Cờ | SLA, merge mở rộng tắt (mặc định); bộ test bật cờ trong DB riêng của nó |

## 3. Kết quả lệnh

| Lệnh | Kết quả | Log |
| --- | --- | --- |
| `npm run typecheck` | ĐẠT | `typecheck.log` |
| `npm run build` | ĐẠT | `build.log` |
| `docker compose … up -d --build --wait` | ĐẠT, 1 phút 32 giây, 7 migration, seed và verify đạt | `cp5-up.log`, `cp5-migrate.log`, `cp5-migrations.txt` |
| `npm run check:integration -- --auth --fallback` | ĐẠT 15/15 | `check-integration-cp5.md` |
| `npm run test:cp2` | ĐẠT 9 nhóm (có trình duyệt thật) | `test-cp2.log` |
| `npm run test:cp3-foundation` (AI thật) | ĐẠT 11 nhóm, lần 2 | `test-cp3-foundation.log` |
| `npm run test:cp4-platform` (AI thật) | ĐẠT 12 nhóm | `test-cp4-platform.log` |
| `node scripts/check-cp4-platform.mjs --sla --manager-browser` | ĐẠT 16 nhóm, gồm `check-cp4-sla-workflow` và `check-cp4-manager-browser` | `test-cp4-platform-sla-browser.log` |
| `npm run test:ui` | ĐẠT 76/76 | `test-ui.log` |
| `npm run test:workflow` | ĐẠT | `test-workflow.log` |
| `npm run test:merges` | ĐẠT 12 nhóm, lần 2 | `test-merges.log` |
| `npm run test:photos` | ĐẠT 9 nhóm | `test-photos.log` |
| `npm run test:reporter-flow` | ĐẠT | `test-reporter-flow.log` |
| `npm run test:smtp` | ĐẠT 4/4 | `test-smtp.log` |
| `pytest` trong `ai-service` | ĐẠT 29, bỏ qua 1 | `pytest-ai.log` |
| Restart giữ volume | 0 khác biệt, 21 giây | `restart-compare.txt` |
| Backup → restore sang `vastfix-cp5-restore` | 0 khác biệt, 4 s + 20 s; đăng nhập, mở phiếu, tải ảnh đúng sha256 | `restore-cp5.log`, `restore-open-check.json` |
| Nâng cấp CP2 057ca4f → 7041c99 có dữ liệu | dữ liệu giữ nguyên, chỉ thêm 2 danh mục do seed mới, 12 giây | `upg-compare.txt`, `upg-new-categories.txt` |
| Job SLA `--once` | tắt cờ: `disabled`; bật cờ: chạy 2 lần, không nhắc trùng | `sla-job-cp5.log` |

## 4. Lần chạy lỗi và nguyên nhân

| Lần | Hiện tượng | Nguyên nhân | Xử lý |
| --- | --- | --- | --- |
| `test:cp3-foundation` lần 1 | ca gọi AI thật nhận `unavailable` | Tôi chạy `check:integration --fallback` song song; ca FB-01 tạm dừng AI của `vastfix-cp5` đúng lúc đó | Chạy lại khi AI sống: đạt. Đã ghi cảnh báo vào runbook mục 4. Log lần 1: `test-cp3-foundation-run1-ai-stopped-by-fallback.log` |
| `test:merges` lần 1 | thoát mã 1, chỉ in `undefined`, chưa chạy ca nào | PostgreSQL nhúng không khởi động; script nuốt lỗi khởi động nên không có thông báo | Chạy lại ngay: đạt 12 nhóm. Gợi ý cho owner script: in lỗi `onError` của embedded-postgres. Log: `test-merges-run1.log` |

Không có lỗi sản phẩm nào cần mở phiếu sửa từ lần chạy này.

## 5. Checklist T01–T12

Trạng thái: **ĐẠT**, **CẦN SỬA**, **CHỜ MINH CHỨNG** (đã có bằng chứng tự động, còn thiếu phần bắt buộc khác), **CHƯA CHẠY**.
Mọi ca dưới đây chạy trên commit 7041c99. "Tự động" nghĩa là bộ test trong repo, chạy trên DB riêng hoặc stack `vastfix-cp5`.

| Ca | Điều kiện đầu và bước đã chạy | Kết quả mong đợi | Thực tế 17/12 | Bằng chứng | Còn thiếu | Owner sửa | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T01 · Tài khoản | Stack sạch, seed 3 tài khoản demo; đăng nhập từng vai; đăng ký `@usth.edu.vn` mới, xác minh qua Mailpit | Ba vai vào đúng màn hình, tự đăng ký nhận REPORTER, email xác minh tới Mailpit | AUTH-00 đăng nhập đủ 3 vai; AUTH-R1 chặn email ngoài, chặn đăng nhập trước xác minh, thư tới Mailpit, vai REPORTER, đăng xuất 401 | `check-integration-cp5.md` | Ảnh màn hình đầu tiên của từng vai trên máy đích | Hải Anh / hai FE | CHỜ MINH CHỨNG |
| T02 · Quyền | Người ngoài, nhân viên ngoài phân công, reporter gọi thao tác quản lý; đổi vai rồi đăng nhập lại | Bị chặn đúng, không lộ dữ liệu; phiên sau đổi vai nhận quyền mới | AUTH-06 reporter và staff 403 ở hàng đợi; CP3 chặn ảnh riêng, grant ký, giả mạo; CP4 đổi vai có kiểm phiên bị thu hồi, không hạ được quản lý cuối; ảnh trên bản sao trả 401 khi chưa đăng nhập | `check-integration-cp5.md`, `test-cp3-foundation.log`, `test-cp4-platform.log`, `restore-open-check.json` | Một ca sai quyền quay trên giao diện cho buổi trình bày | Hải Anh / Chúc | ĐẠT |
| T03 · Tạo và ảnh | Tạo Report trong nhà có ảnh; upload lỗi; đọc lại Report gốc; vị trí ngoài trời | Report gốc giữ nguyên mô tả, vị trí, ảnh; ảnh lỗi bị từ chối | API-02 tạo 201; `test:photos` 9 nhóm; `test:cp2` giữ vị trí trong nhà chính xác; `test:reporter-flow` tạo với ảnh thật | `test-photos.log`, `test-cp2.log`, `test-reporter-flow.log` | Pin ngoài trời: `VASTFIX_CAMPUS_BOUNDS` chưa có ranh giới đã khảo sát; chạy lại khi Hải Anh chốt | Dương / Hải Anh | CHỜ MINH CHỨNG |
| T04 · Gợi ý và follow | Gợi ý qua web với AI thật; theo dõi từ gợi ý; tắt AI rồi gửi | Tối đa 5 Issue khác nhau có lý do; follow không tạo Report; AI lỗi vẫn gửi được | API-01 2 gợi ý đúng thứ tự; CP4 top 5 Issue không lặp với AI thật; FB-01 AI tắt vẫn gửi và quản lý thấy phiếu; CP3 phân loại abstain, timeout, 503 vẫn gửi | `check-integration-cp5.md`, `test-cp4-platform.log`, `test-cp3-foundation.log` | Chế độ chạy demo (baseline hay E5, single hay multisource) do Thành Lê chốt; nếu đổi thì chạy lại | Thành Lê / Dương | ĐẠT (với baseline-v1, single) |
| T05 · Gộp/hủy | Hai Report cùng sự cố; gộp, hủy gộp, so ID, mô tả, ảnh, vị trí trước và sau | Report gốc không đổi, lịch sử giữ, quyền phục hồi theo quan hệ | `test:merges` 12 nhóm, Report gốc không đổi; CP2 giao diện quản lý gộp và hủy trên DB thật; CP3 hủy gộp trả lại follow; CP4 gộp mở rộng giữ việc của Issue đích | `test-merges.log`, `test-cp2.log`, `test-cp4-platform.log` | Quyết định bật `VASTFIX_CP4_ACTIVE_TARGET_MERGES` cho bản nộp (5-HA3) | Hải Anh / Sơn | ĐẠT |
| T06 · Giao và xử lý | Quản lý giao, nhân viên bắt đầu, tải minh chứng, gửi duyệt, bị trả lại, nộp lại; hai tab cùng thao tác | Đúng trạng thái, một kết quả nhất quán | `test:workflow` đạt; CP2 hai tab quản lý: tab cũ nhận 409 và chỉ một sự kiện đóng; trả lại và nộp lại giữ cả hai lịch sử minh chứng | `test-workflow.log`, `test-cp2.log` | Không | Chúc / hai FE | ĐẠT |
| T07 · Đóng và phản hồi | Đóng phiếu; người đủ quyền gửi phản hồi; phản hồi chưa hài lòng; reopen | Một phản hồi mỗi lần đóng, chưa hài lòng lên hàng quản lý, reopen có vòng mới | CP3 phản hồi chỉ người đủ quyền, một phản hồi mỗi vòng, quản lý xem xét; reopen và đóng lại tạo snapshot độc lập; CP4 reopen mở chu kỳ SLA mới | `test-cp3-foundation.log`, `test-cp4-platform-sla-browser.log` | Ảnh luồng phản hồi trên giao diện người báo | Chúc / hai FE | ĐẠT |
| T08 · Tái phát | Từ Issue đã đóng tạo Report/Issue mới có liên kết | Ca mới độc lập, tra được ca trước | CP4: chỉ tạo được từ ca đã đóng mà người đó có quyền; ca mới độc lập, không sửa ca cũ | `test-cp4-platform.log` | Ảnh giao diện nút báo tái phát | Hải Anh / Dương | ĐẠT |
| T09 · Lọc, bản đồ, VI/EN | Search không dấu, filter, phân trang, mất tile; VI/EN; Chromium và một thiết bị di động thật | Số đếm khớp giữa danh sách, dashboard, bản đồ trong cùng phạm vi | CP4 search không dấu, bản đồ không pin vẫn có danh sách, số đếm khớp; UI 76 ca gồm VI/EN và khung 390 px | `test-cp4-platform.log`, `test-ui.log` | Thiết bị di động thật (ghi tên máy và trình duyệt) | Chúc / hai FE | CHỜ MINH CHỨNG |
| T10 · SLA và job | Giờ làm, ưu tiên, override, đóng/mở, đổi revision; chạy job lặp | Hạn đúng đáp án, job không nhắc trùng | Bộ test bật `--sla`: tự nhận, ghim policy theo chu kỳ, override cần lý do và đúng vai, nhắc hạn không trùng giữa các worker, reopen mở chu kỳ mới; job trên stack chạy 2 lần không trùng | `test-cp4-platform-sla-browser.log`, `sla-job-cp5.log` | Đáp án SLA trên fixture demo của Chúc (5-CH3) và quyết định bật `VASTFIX_CP4_SLA` | Chúc / Sơn | CHỜ MINH CHỨNG |
| T11 · Nâng cấp và restore | Cài sạch; nâng cấp bản sao CP2 có dữ liệu; restart; backup rồi restore sang project khác, mở một phiếu | Dữ liệu và ảnh giữ nguyên, mở lại được | Cài sạch 1:32; restart 0 khác biệt; nâng cấp CP2 → 7041c99 giữ nguyên dữ liệu; restore 0 khác biệt, đăng nhập và mở phiếu, ảnh đúng sha256 | `cp5-up.log`, `restart-compare.txt`, `upg-compare.txt`, `restore-result.json`, `restore-open-check.json` | Lặp lại trên máy đích và máy dự phòng (5-QA3, 28/12–03/01) | Hoàng Anh / Hải Anh | CHỜ MINH CHỨNG (máy QA đạt) |
| T12 · Runtime và kết quả AI | Đọc chế độ AI; chạy pytest; chạy lại evaluator | Biết mode, model, version; tái lập được số đã chốt | `/health` trả `baseline-v1`; pytest 29 đạt; gọi `classify` nguội 45 ms, ấm 4–7 ms trên máy QA | `pytest-ai.log`, `ai-classify-cold-warm.txt`, `check-integration-cp5.md` | Model manifest và lệnh thử của Thành Lê; chạy lại evaluator cùng Công Thành (5-QA4) | Thành Lê / Công Thành | CHƯA CHẠY (phần tái lập số) |

Tổng: 6 ĐẠT, 5 CHỜ MINH CHỨNG, 1 CHƯA CHẠY, 0 CẦN SỬA.

Bốn minh họa tối thiểu theo kế hoạch: ca sai quyền (T02, đạt tự động), lỗi AI không chặn gửi (T04 FB-01, đạt trên stack), hai người thao tác đồng thời (T06, đạt), restore thật trên bản sao (T11, đạt trên máy QA). Còn cần ảnh hoặc clip giao diện cho slide 8.

## 6. Việc tiếp theo của QA

| Việc | Cần từ ai | Hạn theo kế hoạch |
| --- | --- | --- |
| Đổi sang mã commit Hải Anh chốt và chạy lại mục 0 và mục 3 (26/12: chưa chốt, các nhánh CP5 chưa vào `main`) | Hải Anh (5-HA1) | quá hạn 20/12 |
| Ghép luồng người báo/nhân viên CP5 (chưa có nhánh) rồi chạy lại T03, T04, T06, T07 trên giao diện | Dương | 27/12 |
| Dựng chế độ E5 bằng 4 file Compose, chạy `--cp5-ai`, đo lại startup và p50/p95 trên máy trình chiếu | file model đã kiểm SHA-256; Thành Lê | 28/12–03/01 |
| Seed fixture demo chính thức và chụp bản sao lưu "demo sạch" | Chúc, Dương, Sơn | 21–27/12 |
| Điền máy đích, người có quyền, URL; chạy lại T11 trên máy đích; chạy demo từ máy thứ hai | Hải Anh | 28/12–03/01 |
| T09 trên một điện thoại thật | Dương | 21–27/12 |
| T10 với đáp án SLA cố định | Chúc | 21/12–03/01 |
| T12 chạy lại evaluator theo manifest | Thành Lê, Công Thành | 04–08/01 |
| Quay video dự phòng sau khi khóa bản | Dương, Sơn | trước 04/01 |
| Rà VF-OBS-020 đến 022 | cần bảng 25 phiếu (chưa có trong thư mục dự án) | 04–12/01 |
