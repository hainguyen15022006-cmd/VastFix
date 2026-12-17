# CP3 · Ma trận test vai × hành vi (3-QA1)

Người giữ: Hoàng Anh (QA/tích hợp). Bản 2, 17/12/2026 (bản 1 ngày 10/12). Căn cứ: bản phân công CP3/CP4 ngày 09/12/2026 (trang 2-4, 5-19), contract v1 đã chốt 16/11/2026, contract/handoff CP2 và handoff CP3 của Sơn (`3a9d1ea`).

Bản 2 đối chiếu [contract nền CP3 của Hải Anh](Checkpoint3_Foundation_Contract.md) và [backend Chúc](Checkpoint3_Chuc_Backend.md). Trạng thái ghi theo lần chạy 17/12 trên commit code `158e5da`. `PASS (QA …)` là script độc lập của QA `scripts/qa-cp3-g1g2.mjs`; `PASS (BE …)` là test của thành viên được QA chạy lại trên bản ghép. Không ghi PASS dựa trên preview/mock.

## Quy ước

- **Vai thử:** `RA` reporter A (người báo), `RB` reporter B (reporter thứ hai, không phải tác giả), `SA` staff được giao, `SB` staff khác, `MG` manager, `ANON` chưa đăng nhập.
- **Fixture CP3 riêng (F0):** DB tạm hoặc project Docker riêng. Có: Issue I1 do RA báo, chưa giao; I2 đã giao SA, đã đóng một lần (có `closeEventId` C1); I3/I4 là cặp nguồn/đích để merge; I5 thuộc tòa khác để kiểm phạm vi. Mỗi Report có ảnh riêng. Không dùng DB chung của nhóm.
- **Chế độ:** `API` gọi HTTP trực tiếp bằng session thật; `UI` qua Chrome trên bản tích hợp; `MOCK` chỉ để FE phát triển, không tính nghiệm thu.
- **Mức lỗi:** P0 lộ quyền/mất dữ liệu/không chạy; P1 hỏng luồng bắt buộc; P2 lỗi nhỏ có cách làm tiếp.
- **Trạng thái:** `WAITING-API` chưa có API/route trên remote; `READY` chạy được ngay; `PASS`/`FAIL` chỉ khi đã chạy và có bằng chứng ghi commit.
- **Ghi mỗi lần chạy:** ID, commit, môi trường, role, bước, input, expected, actual, evidence, owner sửa, retest.

## G1: Follow và assign có thông báo (3-QA2)

| ID | Vai | Bước / input | Expected | API/màn đề xuất | Owner | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| F01 | RB | Mở gợi ý trùng khi soạn báo cáo → bấm Theo dõi I1 | 200/201, `following=true`; số Report và Issue trong DB **không đổi**; form không bị submit | `POST /api/issues/:id/follow` · form Dương | Hải Anh/Dương | PASS (QA `qa-cp3-g1g2`) |
| F02 | RB | Follow I1 hai lần liên tiếp và song song (2 request) | Đúng 1 quan hệ; lần hai idempotent, không 500 | như trên | Hải Anh | PASS (QA `qa-cp3-g1g2`) |
| F03 | RB | Bỏ theo dõi, rồi bỏ lần nữa | Lần 1 xóa quan hệ; lần 2 trả kết quả an toàn, không lỗi dữ liệu | `DELETE /api/issues/:id/follow` | Hải Anh | PASS (QA `qa-cp3-g1g2`) |
| F04 | RB | Reload danh sách Đang theo dõi | Còn đúng quan hệ sau reload; paging/empty/error đúng | `GET /api/my/followed-issues` | Hải Anh/Dương | PASS (QA `qa-cp3-g1g2`) |
| F05 | RB | Gọi summary của I1 | Chỉ summary an toàn (status, vị trí tóm tắt); **không** mô tả gốc, ảnh, ghi chú nội bộ, danh tính RA | `GET /api/issues/:id/summary` | Hải Anh | PASS (QA `qa-cp3-g1g2`) |
| F06 | RB | Đổi UUID sang Issue ngoài phạm vi gợi ý/quan hệ (I5) | 403/404, không lộ tồn tại dữ liệu | summary/follow | Hải Anh | PASS (QA `qa-cp3-g1g2`) |
| F07 | RB | Sau follow, gọi trực tiếp URL ảnh Report của RA | 403/404; follow không mở quyền ảnh | photo API CP2 | Hải Anh | PASS (QA `qa-cp3-g1g2`) |
| F08 | SA, MG | Gọi follow | Theo quyết định contract (chấp nhận hoặc 403); ghi rõ khi khóa | follow | Hải Anh | Đã chốt: cả 3 vai follow theo quan hệ (contract §1); chưa thử riêng |
| F09 | ANON | Gọi follow/summary/list | 401, không 500 | các route trên | Hải Anh | PASS (QA `qa-cp3-g1g2`) |
| F10 | RA | Follow Issue do chính mình báo | Một user chỉ nhận một thông báo/event về sau (dedupe user) | follow + notification | Hải Anh/Chúc | PASS (H01: RA vừa báo vừa follow, 1 thông báo) |
| N01 | MG → SA | MG giao I1 cho SA | SA có 1 notification `assigned`, tham chiếu đúng Issue; ghi trong cùng giao dịch với event | assign CP2 + `GET /api/my/notifications` | Chúc | PASS (QA `qa-cp3-g1g2`) |
| N02 | MG | Giao lại cùng request (retry) / hai tab giao song song | Không có notification đôi; tab thua nhận 409 | assign CP2 | Chúc | PASS (BE `test:cp3-foundation`: unique recipient/event/type) |
| N03 | MG | Giao thất bại (version cũ → 409) | Không có notification "thành công" bị sót | assign CP2 | Chúc | PASS (QA `qa-cp3-g1g2`) |
| N04 | SA | Mark-read hai lần, reload | Idempotent; reload vẫn đã đọc; unreadCount giảm đúng 1 | `PATCH /api/my/notifications/:id/read` | Chúc/Sơn | PASS (QA `qa-cp3-g1g2`) |
| N05 | SB | Gọi list/mark-read notification của SA bằng ID | 403/404; không đổi trạng thái đọc của SA | như trên | Chúc | PASS (QA `qa-cp3-g1g2`) |
| N06 | SA | Bấm thông báo trên chuông | Mở `/staff/issues/:id`; nếu đã bị thu hồi việc thì báo mất quyền, không hiện dữ liệu cũ | chuông Sơn (3-S2) | Sơn/Dương | PARTIAL: test UI Sơn (fixture) PASS; chưa thử tay trên stack |
| N07 | SA → RB | Đăng xuất SA, đăng nhập RB cùng trình duyệt | Chuông không còn item/cache của SA | chuông Sơn | Sơn | PARTIAL: chưa thử tay đổi tài khoản trên stack |
| N08 | SA | Danh sách > 1 trang | Cursor/paging không trùng/sót item | list notifications | Chúc | PASS (BE `test:cp3-foundation`: paging, cursor lạ 400) |
| G1-M | Vận hành | Nâng cấp DB CP2 (bản sao) lên migration CP3 | Migration chạy; checksum Report/ảnh/event CP2 giữ nguyên; không cần reset | `db:deploy` | Hải Anh/QA | PASS (BE `test:cp3-foundation`, `test:cp4-platform`: nâng cấp giữ mọi dòng cũ) |

## G2: Đóng → thông báo → feedback → quản lý (3-QA3)

| ID | Vai | Bước / input | Expected | API/màn đề xuất | Owner | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| FB01 | MG | Đóng I2 sau khi SA nộp | RA và follower RB mỗi người 1 notification; manager không nhận thông báo của chính thao tác mình | close CP2 + notifications | Chúc | PASS (QA `qa-cp3-g1g2`) |
| FB02 | RA | Gửi feedback "Hài lòng" với `closeEventId` C1 | 201; một bản ghi gắn C1 | `POST /api/issues/:id/outcome-feedback` | Chúc/Dương | PASS (QA `qa-cp3-g1g2`) |
| FB03 | RA | Gửi "Chưa hài lòng" không có note | 400/422, không ghi | như trên | Chúc | PASS (QA `qa-cp3-g1g2`) |
| FB04 | RA | Gửi feedback lần hai cho C1 | 409, bản đầu giữ nguyên | như trên | Chúc | PASS (QA `qa-cp3-g1g2`) |
| FB05 | SB / người không liên quan | Gửi feedback cho I2 | 403/404 | như trên | Chúc | PASS (QA `qa-cp3-g1g2`) |
| FB06 | RB (follower) | Gửi feedback | Theo contract: được hay không được (chưa chốt "quyền feedback theo lần đóng") | như trên | Hải Anh/Chúc | PASS (QA): follower được phản hồi theo snapshot lúc đóng |
| FB07 | RA | Feedback "Chưa hài lòng" có note | MG có notification `feedbackReceived`; Issue **không tự reopen** | notifications + workflow | Chúc | PASS (QA `qa-cp3-g1g2`) |
| FB08 | MG | Mở list feedback, lọc chưa xem, ghi nhận đã xem | List/paging đúng; review idempotent | manager feedback list/review | Chúc/Sơn | PASS (QA `qa-cp3-g1g2`) |
| FB09 | MG | Reopen I2 qua workflow CP2 có lý do | Cycle mới; feedback C1 còn nguyên; RA/RB nhận thông báo reopen | reopen CP2 | Chúc | PASS (QA `qa-cp3-g1g2`) |
| FB10 | RA | Màn feedback mở từ trước khi reopen → gửi với C1 | 409 + màn tải trạng thái mới, không báo gửi thành công giả | feedback UI Dương | Dương/Chúc | PASS (QA API 409/400; UI test Dương `duong-cp34` revalidate) |
| FB11 | MG → RA | Đóng lần hai (C2) | RA gửi được feedback cho C2; C1 không đổi | close + feedback | Chúc | PASS (QA `qa-cp3-g1g2`) |
| FB12 | RA | Gọi ảnh/ghi chú nội bộ qua deep link feedback | Không lộ ghi chú nội bộ/ảnh minh chứng ngoài quyền | detail/photos | Chúc/Hải Anh | PASS một phần (QA: summary không lộ ảnh/danh tính); chưa kiểm ghi chú nội bộ qua UI |
| OV01 | MG | Mở overview | Count từng trạng thái khớp `GET` list với cùng filter tại cùng `asOf` | `GET /api/manager/overview` | Chúc/Sơn | PASS (QA: total = tổng theo trạng thái; BE `test:cp4-platform`: count khớp list/map cùng filter) |
| OV02 | MG | Merge I3 vào I4, xem lại overview; reverse rồi xem lại | Nguồn đang gộp không bị đếm đôi; sau reverse count về đúng | overview + merge CP2 | Chúc | PASS (QA `qa-cp3-g1g2`) |
| OV03 | MG | Phiếu quá `dueAt` nhập tay | Đếm vào quá hạn; nhãn không gọi là SLA tự động | overview | Chúc/Sơn | PASS (UI test Sơn + BE foundation: hàng đợi quá hạn theo dueAt) |
| OV04 | SA, RA | Gọi overview | 403 | overview | Chúc | PASS (QA `qa-cp3-g1g2`) |

## Ca khó (3-QA4)

| ID | Vai | Bước / input | Expected | Owner | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| H01 | RB, MG | RB follow nguồn I3 → MG merge I3 vào I4 → đóng I4 | RB nhận đúng 1 thông báo của đích hiệu lực; không báo trùng nếu RB cũng follow I4 | Hải Anh/Chúc | PASS (QA `qa-cp3-g1g2`) |
| H02 | RB, MG | Reverse merge I3 | Follow trở về nguồn I3; I3 `reviewRequired` vẫn khóa đúng; không sao chép kết quả đóng của đích | Hải Anh | PASS (QA `qa-cp3-g1g2`) |
| H03 | RB | Sau merge, gọi ảnh Report của I4 | Vẫn 403/404 (follow không mở ảnh) | Hải Anh | PASS (QA `qa-cp3-g1g2`) |
| H04 | MG, RB | Đóng I1 và RB follow I1 cùng lúc (song song) | Hoặc RB nhận thông báo đóng, hoặc follow sau đóng không nhận; không có trạng thái nửa vời/500 | Chúc/Hải Anh | PASS (BE `test:cp3-foundation`: follow và close song song) |
| H05 | MG | Lỗi giữa giao dịch đóng (rollback) | Không có notification nào được ghi | Chúc | PASS (BE `test:cp3-foundation`: lỗi ghi notification rollback assign) |
| H06 | RA | Notification của RB: RA gọi mark-read bằng ID | 403/404 | Chúc | PASS (QA N05: RB không mark-read của SA) |
| H07 | RA | Gợi ý loại khi AI tắt / trả null / timeout | Vẫn chọn tay và gửi được; không chặn submit | Thành Lê/Hải Anh/Dương | PASS với AI fixture (BE foundation: abstain/timeout/503/mã lạ vẫn gửi); E5 thật NOT RUN |
| H08 | RA | Đổi mô tả khi request gợi ý cũ chưa về | Response cũ không ghi đè loại của mô tả mới | Dương | PASS (UI test Dương `duong-cp34`) |
| H09 | RA | VI và EN: gợi ý loại, notification, feedback | Nhãn dịch đúng; nội dung người dùng giữ nguyên, không tự dịch | Sơn/Dương | PARTIAL: classify VI/EN PASS ở BE; chưa kiểm tay giao diện EN của chuông/feedback |

## Hồi quy CP2 và môi trường (3-QA5, Bước 3)

| ID | Phạm vi | Lệnh / cách thử | Expected | Trạng thái 10/12 |
| --- | --- | --- | --- | --- |
| R01 | Typecheck + build production | `npm run typecheck`, `npm run build` | Đạt | PASS (`158e5da`) |
| R02 | Workflow API | `npm run test:workflow` | Đạt | PASS |
| R03 | Ảnh riêng tư | `npm run test:photos` | 9/9 nhóm | PASS |
| R04 | Merge/reverse/review + race | `npm run test:merges` | 12/12 nhóm | PASS |
| R05 | Reporter flow, AI fixture và AI tắt | `npm run test:reporter-flow` | 7/7 nhóm | PASS |
| R06 | UI Chrome (fixture + route) | `PLAYWRIGHT_CHANNEL=chrome npm run test:ui` | 76/76 gồm test CP3 của Sơn/Dương | PASS |
| R07 | Ba vai qua UI, DB tạm, AI tắt | `npm run test:cp2` | 9 nhóm | PASS |
| R08 | SMTP | `npm run test:smtp` | 4/4 | PASS |
| R09 | AI unit + AI bật (baseline) | `pytest ai-service/tests`; uvicorn baseline `/health`, `/ready`, `/duplicates` | 31/31; 200; payload sai 422 | PASS |
| R10 | AI E5 thật | `npm run test:ai-integration` với E5 | model `multilingual-e5-small-q8-v1` | NOT RUN (không tải được model trong môi trường thử) |
| R11 | Validator dữ liệu | `pytest evaluation/duplicate-detection`; `prepare_pilot.py`; `evaluate_pilot.py`; `verify.py` bộ C01-C10 | 107 PASS/1 skip; validator độc lập cần dữ liệu riêng của Công Thành | PASS (test) / dữ liệu PARTIAL |
| E01 | Docker cài sạch | `docker compose -f compose.yaml -f compose.cp2.yaml up -d --build --wait` trong project riêng | web/db/ai/mailpit healthy | NOT RUN (lỗi tải image, xem báo cáo) |
| E02 | Restart giữ DB/session/ảnh | stop/up toàn stack, so checksum ảnh và session | Giữ nguyên | NOT RUN |
| E03 | Nâng cấp CP2 → CP3 | Bản sao DB CP2 + migration CP3 | Checksum bảng CP2 giữ nguyên | PASS trên DB tạm (BE foundation); chưa thử trên bản sao DB Docker thật |
| E04 | Preview CP3 không lộ ở production | `GET /vi/manager/cp3-preview` trên build production | 404 | PASS (`next start`, VI/EN đều 404) |

## Dữ liệu (D, theo Công Thành)

| ID | Nội dung | Trạng thái |
| --- | --- | --- |
| D01 | Hoàng Anh góp 2 cụm thực tế mới (mỗi cụm 4 VI + 2 EN) | WAITING: mẫu ở `docs/qa/cp3-du-lieu/`, chưa có quan sát thật |
| D02 | Hoàng Anh đọc độc lập gói được giao | WAITING: bộ CP3 của Công Thành (16 cụm SCENARIO) mới có 1 lượt review tham chiếu, chưa phát gói đọc độc lập |
| D03 | QA chạy lại validator/checksum trên gói Công Thành | PARTIAL: test 107 PASS; `workflow.py validate` cần `VASTFIX_EVAL_DATA` riêng ngoài repo |
