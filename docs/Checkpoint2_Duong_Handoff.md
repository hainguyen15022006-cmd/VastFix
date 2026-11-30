# Dương - bàn giao frontend CP2

Ngày thực hiện: 30/11/2026. Kế hoạch gốc: 23-29/11/2026, trang 11-12. Nền code: `e489814`.

## Đã triển khai local

- `/vi|en/my-reports`, `/vi|en/my-reports/:id`: danh sách theo trạng thái, tải thêm, chi tiết nguyên văn, ảnh riêng tư, lịch sử.
- `/vi|en/staff/issues`, `/vi|en/staff/issues/:id`: danh sách, bắt đầu, tiến độ/vật tư dạng text, ghi chú + ảnh hoàn thành, nộp chờ duyệt. Hiển thị lý do trả lại và minh chứng cũ; không có nút STAFF tự đóng.
- Khóa thao tác sau nộp, CLOSED, merged hoặc reviewRequired; 409 yêu cầu tải lại; chống bấm lặp; không tự retry nghiệp vụ khi kết quả không chắc.
- Upload JPEG/PNG/WebP tối đa 5 MiB, 3 ảnh; chọn/xóa bản nháp, upload từng ảnh, retry; giữ ID ảnh khi submit lỗi.
- Giao diện Việt/Anh và CSS mobile; mô tả, ghi chú không dịch, giữ xuống dòng.
- Đề xuất contract/component/luồng và điểm cần xác nhận trong `Checkpoint2_Duong_Contract.md`.

## Mức hoàn thành theo DU-01…07

| Mã | Trạng thái thực tế |
| --- | --- |
| DU-01 | Đã viết luồng, component và nhu cầu field local; chưa gửi/xác nhận với BE |
| DU-02 | Đã dựng routes/states và fixture trong test; contract chưa khóa |
| DU-03 | Frontend gọi endpoint đề xuất; API my-reports/staff/upload chưa có nên tích hợp thật BLOCKED |
| DU-04 | Có form và xử lý response; luồng thật trên DB BLOCKED |
| DU-05 | Đã xử lý khóa, lỗi và vi/en ở FE; backend quyền vẫn cần QA |
| DU-06 | Xem kết quả kiểm thử thực chạy trong Verification; fixture không thay QA backend |
| DU-07 | Có kịch bản dưới đây; demo ba vai thật/ảnh thực chưa chạy |

Chưa đánh dấu DONE toàn phần: chưa lên bản chung, chưa có người nhận xác nhận, chưa có API CP2 trong checkout. Không có push/PR hoặc tin nhắn đã gửi thay Dương.

## Chạy và review

Tại gốc review-source dùng Node 24 theo package engines. Các dependency đã có trong checkout.

```powershell
npm run typecheck
# Chỉ bật sau BE tích hợp, hoặc để chạy test fixture:
$env:NEXT_PUBLIC_CP2_UPLOADS_ENABLED = 'true'
npm run build
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:ui
```

Không bật flag ảnh trên build dùng backend CP1. Muốn trở lại build không ảnh: bỏ biến và build lại. Cờ là build-time, không phải runtime.

### Đầu việc cần người nhận

1. Chúc: xác nhận DTO/envelope/vật tư và triển khai list/detail/start/progress/submit đúng quyền/version. Không trả ghi chú nội bộ cho REPORTER nếu không được phép.
2. Hải Anh: upload/read ảnh, liên kết photoIds khi tạo Report, TTL ảnh nháp; kiểm quyền và lưu volume.
3. Sơn: review shell/namespace CP2/viewer và ghép với manager review/return/close.
4. Hoàng Anh: test tài khoản thật REPORTER A/B và STAFF A/B, 401/403/409, gộp/hủy gộp, reload/restart, thử máy sạch.

## Kịch bản Dương 3-4 phút (chỉ chạy khi BE sẵn sàng)

1. REPORTER riêng: tạo “[CP2-DEMO] Đèn H2-03 không sáng”, chọn A1/tầng 2/hành lang từ catalog thật. Chọn ảnh diễn tập không có người/biển số, tải lên rồi gửi. Vào Báo cáo của tôi, mở chi tiết và kiểm tra nguyên văn/ảnh.
2. Sơn MANAGER tiếp nhận và phân công STAFF A. Dương đăng nhập STAFF A ở profile riêng; mở Công việc được giao → chi tiết → Bắt đầu.
3. Ghi “Đã kiểm tra nguồn điện\nThay bóng thử nghiệm”, vật tư “Bóng LED: 1 cái”; lưu, tải lại để kiểm tra event. Ghi chú hoàn thành + ảnh minh chứng diễn tập; tải ảnh rồi gửi quản lý duyệt.
4. Sơn trả lại có lý do. Tải lại chi tiết, đọc lý do, giữ ảnh cũ, bổ sung ảnh/ghi chú và nộp lại. Sơn đóng; tải lại để thấy CLOSED và không còn form sửa.

Không gọi diễn tập là sửa thiết bị thật. Không sửa DB thủ công để làm bằng chứng luồng. Chưa có video hoặc ảnh demo backend thật.

## Tin nhắn bàn giao để Dương tự gửi

> [CP2] Dương / 30-11 / DU-01…DU-07: đã làm frontend my-reports/staff/ảnh/tiến độ/nộp minh chứng local. Contract hiện là đề xuất, cần Chúc/Hải Anh xác nhận endpoint và DTO trước nối thật. Bằng chứng UI fixture và lệnh kiểm ở Checkpoint2_Duong_Verification.md. Sơn review shell/locale/viewer; Hoàng Anh kiểm lại trên stack chung sau khi có BE. Chưa có commit/PR của thay đổi CP2 và chưa nghiệm thu tích hợp thật.

## Đóng góp dữ liệu chung

`docs/cp2-duong-scenario.json` có 4 cách diễn đạt Việt, 1 Anh và một negative khó. Nguồn **AI-generated synthetic scenario**, vị trí demo; không phải khảo sát. Dương cần kiểm tra/sửa và Công Thành quyết định có nhận vào nhóm synthetic không. Chưa có nhãn độc lập; không giả danh Dương/Sơn/Thành Lê đã duyệt. Việc Dương đọc cụm của Hải Anh/Chúc cần dữ liệu thật từ nhóm, chưa thể thay thế bằng tự tạo nhãn.
