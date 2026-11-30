# Dương CP2 - kết quả kiểm chứng

Ngày 30/11/2026 (Asia/Saigon). Nền Git `e489814`; thay đổi CP2 local chưa commit.
Môi trường: Windows, Node v24.21.0, npm 11.19.0, Next 16.4.6, Playwright dùng Chrome.

## Kết quả thực chạy

| Kiểm tra | Kết quả | Phạm vi |
| --- | --- | --- |
| `npm run typecheck` | PASS | Prisma generate + Next route types + TypeScript |
| `npm run build`, cờ ảnh true | PASS | Build có frontend ảnh để kiểm thử fixture |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:ui` | PASS: **39/39**, 21.0 giây | 13 ca CP2 mới + 26 ca sẵn có; phần CP2 dùng API fixture |
| Build mặc định, không đặt cờ ảnh | PASS | Build cuối đã trở lại chế độ tương thích backend CP1 không nhận photoIds |
| `git diff --check` | PASS | Không lỗi whitespace |
| `npm run test:reporter-flow` | FAIL ở harness, chưa chạy luồng | Lượt ngoài sandbox dừng ở `scripts/check-reporter-flow.mjs:155`: catch đọc `error.message` khi error undefined. Không đủ log để kết luận nguyên nhân khởi tạo PostgreSQL. Không tuyên bố DB/auth tích hợp đạt. |

Build/test trong sandbox Windows gặp lỗi junction Access denied hoặc không khởi động server. Đã chạy lại ngoài sandbox với quyền được cấp. Lượt UI đầu 34/37: 3 lỗi locator chọn thêm route announcer của Next.js; đã giới hạn locator vào main, bổ sung 2 ca, chạy lại đủ 39 ca đạt.

## CP2 đã kiểm bằng fixture

1. STAFF start chỉ gửi một POST dù double-click; expectedVersion đúng.
2. Ghi tiến độ/vật tư giữ nguyên dấu, khoảng trắng và xuống dòng; dùng version mới sau response.
3. Chặn nộp thiếu ảnh; upload đúng purpose/issueId; nộp đúng evidencePhotoIds; AWAITING_REVIEW khóa form, reload giữ trạng thái từ API fixture.
4. 409 khóa ghi cho đến tải lại.
5. 401 và 403 sau thao tác xóa chi tiết riêng tư.
6. merged và reviewRequired khóa thao tác.
7. Nhánh trả lại hiện lý do, ảnh cũ và history; giao diện English 390×844 không tràn ngang.
8. Ảnh SVG/quá 5 MiB bị chặn; lỗi upload có retry; lỗi 422 giữ ghi chú và ảnh đã upload.
9. Tải trang tiếp theo lỗi giữ bản ghi cũ; lỗi quyền khi tải tiếp xóa danh sách.
10. Chi tiết REPORTER chỉ đọc; URL ảnh được dựng từ ID cùng origin; không có nút start/xóa ảnh gốc.
11. Response sai kiểu version không mở hành động.
12. Mất quyền ngay trong upload xóa dữ liệu công việc.
13. Ảnh báo cáo: chặn gửi khi chưa upload; lỗi submit giữ bản nháp; gửi lại không upload ảnh lần hai.

## Bằng chứng giao diện

- `docs/evidence/cp2-duong-2026-11-30/staff-mobile-en-fixture.png`: STAFF trả lại, tiếng Anh, viewport 390px.
- `docs/evidence/cp2-duong-2026-11-30/report-desktop-vi-fixture.png`: REPORTER chỉ đọc, desktop Việt.

Đã mở xem cả hai ảnh: nội dung vừa chiều ngang, không chồng chữ. Ảnh hiện trạng là PNG trắng 1×1 trong test, không phải ảnh sửa chữa. Screenshot chỉ chứng minh bố cục; không chứng minh backend hoặc lưu ảnh thật.

## Chưa kiểm / blocker

| Hạng mục | Trạng thái | Người cần tiếp nhận |
| --- | --- | --- |
| Contract được nhóm chốt; API my-reports/staff/upload/photo/report có ảnh | BLOCKED: chưa có trong checkout | Chúc + Hải Anh |
| Luồng STAFF/REPORTER bằng tài khoản thật trên DB, manager return/close | NOT RUN | Hoàng Anh + BE + Sơn |
| Quyền ảnh server, MIME signature, orphan cleanup, volume/restart | NOT RUN | Hải Anh + Hoàng Anh |
| Hai phiên cạnh tranh, stale version tại DB, merge/unmerge và quyền ảnh sau reverse | NOT RUN | Chúc + Hải Anh + Hoàng Anh |
| Test reporter-flow với PostgreSQL thử riêng | BLOCKED: harness lỗi như trên | Hoàng Anh |
| Máy thứ hai, Safari, iOS/Android thật | NOT RUN | Hoàng Anh + Dương |
| Video demo, người nhận xác nhận, merge bản chung | NOT DONE | Nhóm |
| Nhãn độc lập/dữ liệu quan sát thực | NOT DONE | Dương + Công Thành |

Giới hạn: ảnh đã hiển thị không tự biến mất ngay khi vai đổi ở nơi khác; quyền đọc phải được server kiểm mỗi request và response ảnh phải no-store. Các lỗi 401/403 từ thao tác JSON/upload sẽ xóa nội dung. Chưa có polling/realtime thu hồi ảnh đang nằm trong bộ nhớ trình duyệt.

## Chạy lại

Xem `Checkpoint2_Duong_Handoff.md`. Để test đủ 39 ca cần build với `NEXT_PUBLIC_CP2_UPLOADS_ENABLED=true`; ở build mặc định, ca upload báo cáo sẽ SKIP có lý do. Không coi SKIP là PASS. Fixture chỉ nằm trong Playwright, không có fallback mock trong frontend sản phẩm.
