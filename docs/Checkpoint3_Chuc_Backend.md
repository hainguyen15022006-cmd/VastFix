# Bàn giao backend của Chúc cho CP3 và chuẩn bị CP4

## CP3 — API tổng quan (3-C6)

`GET /api/manager/overview` yêu cầu phiên MANAGER. API trả sáu trạng thái, kể cả trạng thái có 0 phiếu. Các phiếu đang là nguồn gộp không tham gia số đếm. Sau hủy gộp, phiếu nguồn được đếm lại như một phiếu độc lập.

```json
{
  "asOf": "2026-12-10T03:00:00.000Z",
  "total": 11,
  "byStatus": {
    "SUBMITTED": 4,
    "TRIAGED": 2,
    "ASSIGNED": 0,
    "IN_PROGRESS": 3,
    "AWAITING_REVIEW": 1,
    "CLOSED": 1
  },
  "overdueCount": 2,
  "requestId": "56ba63aa-4bea-4650-a764-ff1402cdf210"
}
```

- Quá hạn khi phiếu chưa đóng và `dueAt < asOf`. CP3 dùng hạn do quản lý nhập. Phiếu chưa có hạn và phiếu đúng tại thời điểm đến hạn không tính là quá hạn.
- `status` nhận mã trạng thái hoặc `all`. Overview mặc định lấy tất cả. Danh sách quản lý mặc định lấy `SUBMITTED` như CP2. `overdue=true` chỉ lấy phiếu quá hạn. Nếu truyền `asOf`, dùng ISO 8601 có múi giờ. API dùng đồng hồ máy chủ khi không truyền.
- Để xem danh sách tương ứng với ô quá hạn, gọi `GET /api/manager/issues?status=all&overdue=true&asOf=<asOf từ overview>`. Dùng cùng bộ lọc và cùng `asOf` khi chuyển trang. `asOf` cố định ngưỡng kiểm tra hạn. Các lần gọi vẫn đọc trạng thái hiện tại.
- Thiếu phiên trả `401`, sai vai trả `403`, giá trị lọc không hợp lệ trả `400 BAD_REQUEST`.

Chạy `npm run build` rồi `npm run test:workflow`. Bài test dùng PostgreSQL riêng và kiểm tra quyền, biên đúng hạn, phiếu đã đóng, số liệu khớp danh sách và ảnh hưởng của gộp/hủy gộp.

## CP3 — Điểm nối và quyết định cho 3-C1 đến 3-C5

| Sự kiện | Người nhận theo phân công | Điểm nối CP2 |
|---|---|---|
| Giao phiếu | Nhân viên được giao | `ISSUE_ASSIGNED` |
| Đổi trạng thái, đóng, mở lại | Người báo và người theo dõi có quyền | Các transition đổi trạng thái, gồm `ISSUE_CLOSED` và `ISSUE_REOPENED` |
| Phản hồi chưa hài lòng | Quản lý theo phạm vi quyền đã chốt | Khi ghi phản hồi thành công |

Cần nhóm xác nhận resolver người theo dõi khi gộp/hủy gộp, cách lưu danh sách đủ quyền tại lần đóng, quyền đối với phiếu đã đóng trước CP3, và schema/API do Hải Anh bàn giao. Ràng buộc cần có là một phản hồi cho mỗi cặp người dùng/lần đóng và một thông báo cho mỗi bộ người nhận/sự kiện/loại. Phản hồi giữ liên kết lần đóng cũ khi phiếu mở lại. Thao tác đánh dấu đã đọc và theo dõi không đi vào lịch sử dùng để tính version của phiếu.

## CP4 — Ca kiểm SLA để Hải Anh và QA đối chiếu

Ví dụ dưới đây dùng lịch minh họa của tài liệu phân công. Các giờ địa phương là UTC+07:00. Giả định ca T2–T6 từ 08:00–12:00 và 13:00–17:00, P0 cộng 4 giờ liên tục, P1 cộng 480 phút làm việc, P2 cộng 1.440 phút làm việc. Các ca độc lập. Cần nhóm xác nhận lịch và chính sách trước khi dùng để tính hạn trên web.

| Ca | Đầu vào | Hạn dự kiến |
|---|---|---|
| Trong giờ | P1 bắt đầu T2 14/12/2026 lúc 08:00 | T2 14/12 lúc 17:00 |
| Qua trưa | P1 bắt đầu T2 14/12 lúc 11:00 | T3 15/12 lúc 11:00 |
| Cuối ngày | P2 bắt đầu T2 14/12 lúc 16:00 | T5 17/12 lúc 16:00 |
| Qua cuối tuần | P1 bắt đầu T6 18/12 lúc 16:00 | T2 21/12 lúc 16:00 |
| Ngày nghỉ giả lập | Ca trước, thêm ngày nghỉ T2 21/12 | T3 22/12 lúc 16:00 |
| P0 | T6 18/12 lúc 16:00 | T6 18/12 lúc 20:00 |
| Đổi ưu tiên | Chu kỳ bắt đầu T2 14/12 lúc 14:00 với P1. Đổi thành P2 vào T3 15/12 lúc 09:00 | T5 17/12 lúc 14:00, tính từ đầu chu kỳ |
| Mở lại | Chu kỳ mới P1 bắt đầu T5 17/12 lúc 10:00 | T6 18/12 lúc 10:00, giữ hạn của chu kỳ cũ trong lịch sử |
