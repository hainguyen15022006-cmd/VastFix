# CP5 · Sơn · 5-SO2 và 5-SO3

Bàn giao 19/12/2026. Nền `7041c99`, tiếp theo SO1 ở `bd8d927`, nhánh `feat/cp5-manager-finalization`. Bằng chứng được sinh ngày 18/12/2026 trên Chrome 390×844, Next.js production, Better Auth và PostgreSQL thử nghiệm tách biệt.

## SO2 — Thông báo, phản hồi và giao diện chung

- Chuông cập nhật số chưa đọc, tải thêm theo cursor, giữ trạng thái đã đọc sau reload. Kiểm lại user và role sau yêu cầu. Nếu phiên đổi trong lúc đang đọc/tải dữ liệu, chuông đóng phiên cũ và chỉ hiện dữ liệu phiên mới; lỗi quyền làm sạch danh sách. Khi quay lại tab hoặc trang lưu trong BFCache, dữ liệu được kiểm lại.
- Chi tiết phản hồi hiển thị mã Issue, mã lần đóng, thời gian, kết quả và ghi chú. Thử một Issue đóng hai lần với hai phản hồi chưa hài lòng: mở phản hồi cũ từ thông báo, ghi nhận đúng lần đóng cũ; phản hồi lần hai còn ở bộ lọc chưa xem. Trang danh sách, chi tiết và overview tải lại khi trở về tab để kiểm quyền.
- Đăng xuất bằng giao diện tài khoản, đăng nhập STAFF thật trong cùng hồ sơ Chrome; số đếm và nội dung theo STAFF, mở đúng màn công việc. Bộ test dùng hai phiên tài khoản độc lập với phiên kiểm API chính. Nếu Better Auth trả 429, bài kiểm chờ thời gian do server yêu cầu.
- Chuyển VI/EN giữ query URL, gồm bộ lọc đang dùng. Các tuyến deep link quản lý, nhân viên và reporter vẫn theo contract CP3. Bộ hồi quy có ca phân trang notification, tránh lấy nhầm cursor của phiên cũ và trường hợp đường dẫn đã bị thu hồi quyền.

## SO3 — Danh mục, phân vai, bản đồ, thống kê và SLA

- Danh mục xác nhận khi ngừng sử dụng; chặn bật mục con dưới cha inactive. API 409 khi tòa còn tầng active, UI hiển thị lý do VI/EN và tải lại phiên bản. Ngừng khu vực làm biến mất lựa chọn mới trong report-options, dữ liệu vị trí của báo cáo đã lưu được giữ.
- Role yêu cầu lý do và xác nhận; nếu sửa lý do, phải xác nhận lại. Chặn hạ quản lý cuối và hạ STAFF còn phiếu hiệu lực đang mở. Ca đổi vai hợp lệ ghi audit và vai mới được trả ngay ở `/api/me`.
- Thu hồi vai của một quản lý đang mở trang và thử lưu thật. Sau 403, danh sách danh mục/tài khoản và form đều biến khỏi UI. Nếu API role-history, SLA preview hoặc metrics từ chối quyền, màn ẩn cả vùng dữ liệu liên quan. Các truy vấn quản trị cập nhật lại khi trở về tab.
- Bộ lọc cùng `scope=work`, từ khóa, loại, tòa, priority, status, overdue và `asOf` truyền giữa map/metrics/overview/queue. Thử hai Issue, một quá hạn và một chưa đến hạn; cả bốn API cùng trả 1 Issue đúng bộ lọc. Màn bản đồ có điểm đại diện minh họa riêng trong DB thử; lỗi tile vẫn giữ danh sách và số đếm.
- SLA hiển thị lịch provisional và revision, preview 08:00 → 17:00 theo lịch minh họa P1. Override bắt buộc lý do, kiểm `dueAt` UTC đúng với giờ nhập UTC+07. Kiểm ranh giới `asOf == dueAt` chưa tính quá hạn, sau 1 giây tính quá hạn. Hồi quy SLA kiểm chu kỳ, policy revision, job lặp và chống nhắc trùng.

## Kết quả và bằng chứng

| Ca | Kết quả | Bằng chứng |
|---|---|---|
| SO2 / thông báo | PASS — lưu trạng thái đã đọc, đếm trên DB, giữ sau reload | [Chuông](evidence/cp5-son-so23-2026-12-18/01-notification-read.png) |
| SO2 / feedback | PASS — đúng ID lần đóng và phản hồi đã chọn, kiểm bộ lọc chưa xem | [Phản hồi lần đóng](evidence/cp5-son-so23-2026-12-18/02-feedback-first-closure.png) |
| SO2 / chuyển vai | PASS — đăng xuất và đăng nhập STAFF, không thấy thông báo quản lý | [Sau đổi phiên](evidence/cp5-son-so23-2026-12-18/03-staff-after-switch.png) |
| SO3 / catalog | PASS — tòa còn con bị chặn, deactivate khu vực giữ bản ghi lịch sử | [Chặn ngừng tòa](evidence/cp5-son-so23-2026-12-18/04-catalog-parent-block.png) |
| SO3 / roles | PASS — xác nhận, chặn STAFF còn việc và manager cuối, audit đổi vai hợp lệ | [STAFF còn việc](evidence/cp5-son-so23-2026-12-18/05-staff-open-work-block.png), [manager cuối](evidence/cp5-son-so23-2026-12-18/06-last-manager-block.png) |
| SO3 / mất quyền | PASS — thu hồi quyền thật, biến mất catalog/account sau 403 | [Catalog](evidence/cp5-son-so23-2026-12-18/07-catalog-revoked.png), [roles](evidence/cp5-son-so23-2026-12-18/08-role-revoked.png) |
| SO3 / SLA | PASS — lịch provisional, preview, lý do override, đúng ranh giới hạn | [Preview](evidence/cp5-son-so23-2026-12-18/09-sla-preview.png), [override](evidence/cp5-son-so23-2026-12-18/10-sla-override.png) |
| SO3 / map & metrics | PASS — bộ lọc VI/EN giữ nguyên, total khớp server, fallback tile và queue | [Metrics](evidence/cp5-son-so23-2026-12-18/11-filtered-map-metrics.png), [tile lỗi](evidence/cp5-son-so23-2026-12-18/11a-map-tile-fallback.png), [queue](evidence/cp5-son-so23-2026-12-18/12-matching-queue.png) |

- Build production và TypeScript PASS.
- Playwright toàn repo PASS **81/81**, gồm test UI fixture mới về đổi phiên, lỗi role-history 403, SLA preview 403 và metrics mất quyền.
- Lượt SO2/SO3 trên DB thật thử riêng PASS **8/8** nhóm (2 nhóm setup DB và 6 nhóm chức năng).
- Hồi quy CP4 + SO1, bật SLA và chạy Chrome, PASS **21/21** nhóm.
- [Kết quả máy đọc](evidence/cp5-son-so23-2026-12-18/results.json) lưu ID fixture, hai lần đóng, `asOf` và bốn số đếm. Các ID, ảnh và tọa độ kiểm thử thuộc fixture; cần dựng lại khi kiểm trên DB demo mới.

## Chạy lại cho QA

Từ gốc repository với Node 24 và Chrome:

```sh
npm run build
npm run test:ui
npm run test:cp4-platform -- --sla --cp5-so23-only
npm run test:cp4-platform -- --sla --manager-browser --cp5-manager-browser
```

Trên Windows nếu PostgreSQL nhúng vướng đường dẫn Unicode, mở repo bằng đường dẫn ASCII và chạy `node --preserve-symlinks --preserve-symlinks-main scripts/check-cp4-platform.mjs --sla --cp5-so23-only`. Cổng mặc định 3144/55494, có thể thay qua `CP4_TEST_PORT`/`CP4_TEST_DB_PORT`. Script tự tạo phiên và DB thử, sinh ảnh trong `data/private/cp4-platform-*/cp5-so23/`.

## Phối hợp còn lại

- Hoàng Anh đối chiếu ca T02, T07, T09, T10 trên commit chung và máy đích, thử điện thoại thực tế. Dương kiểm tuyến và chuỗi VI/EN trên luồng nối đủ ba vai.
- Chúc/Hải Anh xác nhận lịch SLA và địa điểm/tọa độ dùng trên bản nộp. Lịch hiện đang ở chế độ provisional; số đếm trên fixture dùng để đối chiếu, không phải số liệu khảo sát.
- SO4 và SO5 tiếp tục chuẩn bị UI cho máy chiếu/điện thoại, phần báo cáo, slide, video dự phòng và trình bày theo lịch nhóm.
