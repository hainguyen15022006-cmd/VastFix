# CP5 · Sơn · 5-SO1 (18/12/2026)

Nền tích hợp `7041c99`, nhánh `feat/cp5-manager-finalization`. Phạm vi là hàng đợi, chi tiết, tiếp nhận, gộp/hủy, giao việc và duyệt/đóng. Kiểm hai quản lý có phiên độc lập trên cùng phiếu, đối chiếu báo cáo và ảnh trước/sau gộp.

## Thay đổi giao diện

- Hủy gộp dùng phiên bản đích đang hiển thị và phiên bản nguồn đọc từ API. Nếu quản lý khác vừa thay đổi đích, API trả 409, UI tải lại và yêu cầu nhập lại lý do cho đúng lần gộp. Mỗi lần gộp có ô lý do riêng.
- Khóa thao tác khi đang gửi yêu cầu. Khi có 409, lý do, lựa chọn và xác nhận ảnh được đặt lại theo chi tiết mới. Khi API trả 401/403, chi tiết được ẩn, kèm thông báo mất phiên/quyền.
- Quản lý chỉ xác nhận duyệt khi tất cả ảnh minh chứng của lần gửi duyệt mới nhất đã tải và giải mã thành công. Nếu ảnh không khả dụng, có thể tải lại phiếu hoặc trả việc. Ảnh trong tab riêng được nhóm theo mã Report gốc và mốc gửi minh chứng.
- Bổ sung nhãn lịch sử VI/EN cho gửi báo cáo, bắt đầu, cập nhật tiến độ, gửi duyệt, đưa về tiếp nhận và các trường audit. Trạng thái trước/sau và giờ hạn xử lý được định dạng theo ngôn ngữ và giờ Việt Nam.

## Ca kiểm và bằng chứng

Môi trường Windows, Chrome, Next.js production, Better Auth và PostgreSQL tạm. SLA dùng lịch minh họa, cờ gộp mở rộng được bật, ảnh 16×16 và mô tả phát sinh từ fixture kiểm thử. ID trong [results.json](evidence/cp5-son-2026-12-18/results.json) thuộc cơ sở dữ liệu đã dùng cho bài kiểm, cần tạo lại khi chạy demo mới.

| Ca | Kết quả kiểm ngày 18/12 | Bằng chứng |
|---|---|---|
| SO1-01 / T06 | PASS. Hai quản lý tiếp nhận với cùng phiên bản, thao tác thứ hai bị 409, UI tải lại ưu tiên đã lưu. | [Xung đột tiếp nhận](evidence/cp5-son-2026-12-18/01-triage-conflict.png) |
| SO1-02 / T05 | PASS. Gộp hai phiếu, giữ nguyên ID Report, mô tả, vị trí và ảnh nguồn/đích, nguồn rời hàng đợi hiệu lực. | [Hai báo cáo và ảnh](evidence/cp5-son-2026-12-18/02-merged-original-photos.png) |
| SO1-03 / T05 | PASS. Quản lý khác giao đích trong lúc mở form hủy. Hủy phiên bản cũ trả 409; tải lại, nhập lý do mới, hủy thành công. Nguồn trở lại hàng đợi, hiển thị `reviewRequired` và ảnh gốc, có thể rà lại; đích giữ nhân viên. | [409](evidence/cp5-son-2026-12-18/03-reverse-conflict.png), [nguồn chờ rà](evidence/cp5-son-2026-12-18/04-restored-source-review.png), [ảnh nguồn](evidence/cp5-son-2026-12-18/04b-restored-source-photo.png) |
| SO1-04 / T06–T07 | PASS. Quản lý giao việc từ UI, nhân viên bắt đầu/gửi ảnh qua API thật. Quản lý trả việc, nhân viên nộp lại, quản lý xem ảnh lần mới, xác nhận và đóng bằng UI. Có đúng một event đóng và lịch sử rõ người thao tác. | [Lịch sử phiếu đóng](evidence/cp5-son-2026-12-18/05-closed-history.png) |
| SO1-05 / T02 | PASS. Reporter đăng nhập bị từ chối cả màn chi tiết quản lý và thao tác mở lại. | [Kết quả máy đọc](evidence/cp5-son-2026-12-18/results.json) |

Kiểm thêm 42 ca Playwright của hàng đợi, chi tiết và CP3. Lượt đầu 41/42 qua, một ca mới vướng locator trùng văn bản phiên bản. Sửa locator, chạy lại hai ca xung đột đạt 2/2. Ma trận 6 trạng thái, 403, ảnh 404, tiếng Việt/Anh và viewport 390 px được kiểm bằng fixture. Build production/TypeScript đạt. Lượt SO1 riêng đạt 7/7 nhóm gồm 2 nhóm thiết lập DB và 5 nhóm chức năng trên API thật. Lượt tích hợp cuối đạt 21/21 nhóm gồm 16 nhóm hồi quy CP4 (bật SLA, kiểm Chrome) và 5 nhóm SO1.

## Chạy lại cho Hoàng Anh

Từ gốc repo, dùng Node 24 và Chrome đã cài. Sau khi cài dependencies theo lockfile và cấu hình môi trường build, chạy:

```sh
npm run build
npm run test:cp4-platform -- --sla --cp5-manager-only
npm run test:cp4-platform -- --sla --manager-browser --cp5-manager-browser
npm run test:ui -- tests/ui/manager-workflow-fixture.spec.ts tests/ui/manager-queue.spec.ts tests/ui/cp3-manager.spec.ts
```

Script riêng dựng DB thử, hai quản lý, reporter và staff mới. Cổng mặc định web 3144, PostgreSQL 55494; có thể đặt `CP4_TEST_PORT`, `CP4_TEST_DB_PORT`. Nếu PostgreSQL nhúng gặp đường dẫn Unicode trên Windows, dùng đường dẫn ASCII của repo và `node --preserve-symlinks --preserve-symlinks-main scripts/check-cp4-platform.mjs --sla --cp5-manager-only`. Ảnh và JSON được sinh trong `data/private/cp4-platform-*/cp5-manager/`. Khởi tạo lại fixture bằng cách chạy lại script, giữ dữ liệu demo tách biệt.

## Phối hợp và giới hạn

- Hoàng Anh retest trên commit tích hợp và máy đích. T06–T07 vẫn cần nối giao diện nhân viên/người báo với Dương khi chạy đủ ba vai. Chúc xác nhận chính sách SLA chính thức, Hải Anh xác nhận cờ merge khi chốt bản chạy.
- SO2 tiếp tục kiểm thông báo/feedback và chuyển tài khoản. SO3 tiếp tục kiểm catalog/role/SLA/metrics, bao gồm trường hợp quyền quản trị bị thu hồi giữa hai yêu cầu. SO4–SO5 chuẩn bị ảnh, báo cáo, slide và tập demo theo lịch nhóm.
