# CP5 · Chúc · Workflow, thông báo, SLA và thống kê

Nhánh `feat/cp5-chuc-workflow` bắt đầu từ `c3cb605` trên main. Đây là phần backend nghiệp vụ của Chúc để tích hợp vào bản CP5 chung.

## 5-CH1 và 5-CH2 · Bàn giao hợp đồng cho Dương và Sơn

| Luồng | Trạng thái và quyền |
|---|---|
| Báo sự cố | Người có phiên tạo Report và Issue `SUBMITTED`. Gợi ý AI chỉ đọc. Theo dõi không sinh Report/Issue. |
| Tiếp nhận, giao việc | Quản lý tiếp nhận `SUBMITTED → TRIAGED`, rồi giao cho STAFF đã xác minh `TRIAGED → ASSIGNED`. |
| Xử lý | Nhân viên đang được giao bắt đầu `ASSIGNED → IN_PROGRESS`, ghi tiến độ, nộp minh chứng để chuyển sang `AWAITING_REVIEW`. |
| Duyệt | Quản lý đóng `AWAITING_REVIEW → CLOSED` khi đã xem minh chứng, hoặc trả về `IN_PROGRESS` kèm lý do. |
| Phản hồi, mở lại | Người đủ quyền gửi feedback cho `closeEventId` của lần đóng hiện tại. Việc chưa hài lòng sinh thông báo cho quản lý. Quản lý ghi nhận hoặc mở lại `CLOSED → TRIAGED` bằng thao tác riêng. |

- Trước khi ghi workflow, lấy `version` trên chi tiết rồi gửi `expectedVersion`. Khi hai yêu cầu ghi dùng cùng version, một yêu cầu được áp dụng. Yêu cầu còn lại nhận `409`, tải lại, rồi người dùng xác nhận thao tác dựa trên dữ liệu mới.
- Sai vai trả `403`. STAFF có đúng vai nhưng ngoài phân công nhận `404`. Có thể đối chiếu quyền và dữ liệu qua các API trong [hợp đồng CP3](Checkpoint3_Chuc_Backend.md).
- Khi gửi feedback, dùng `effectiveIssueId` và `closeEventId` từ chi tiết Report hoặc summary. Cùng nội dung cho lần đóng hiện tại giữ cùng ID phản hồi. Nếu yêu cầu đồng thời nhận `409`, tải lại phản hồi hiện tại. Mở lại giữ lịch sử, còn lần đóng sau có ID riêng.
- Mục **Lịch sử** của chi tiết quản lý hiển thị chu kỳ, phiên bản chính sách và phiên bản hạn dùng cho mỗi lần đặt hạn có audit. Dữ liệu lịch sử từ bản cũ có thể thiếu các trường này.

## 5-CH3 và 5-CH4 · SLA và dashboard

Dùng cơ sở dữ liệu thử, lịch `provisional` và cờ SLA chỉ bật trong bộ kiểm thử bên dưới. Lịch mẫu dùng giờ Việt Nam UTC+07. Ngày làm việc thứ Hai đến thứ Sáu, 08:00–12:00 và 13:00–17:00.

**Ví dụ cho báo cáo và slide 4.** Tiếp nhận P1 lúc 11:00 thứ Hai 14/12/2026. Hạn cần 480 phút làm việc. Thứ Hai tính 60 phút trước trưa và 240 phút buổi chiều. Còn 180 phút, tính từ 08:00 thứ Ba. Hạn là 11:00 thứ Ba 15/12, tức `2026-12-15T04:00:00Z`. Các ca ngoài giờ, ngày nghỉ, P0 và mở lại có trong [bảng đáp án SLA](Checkpoint3_Chuc_Backend.md#cp4--ca-kiểm-sla-để-hải-anh-và-qa-đối-chiếu).

- Khi đổi ưu tiên, dùng thời điểm bắt đầu của chu kỳ hiện tại và phiên bản lịch đã lưu cho chu kỳ. Khi quản lý sửa hạn, lưu lý do vào phiên bản hạn mới. Khi mở lại, chu kỳ mới dùng chính sách mới nhất.
- Job nhắc hạn kiểm lại phiếu đang xử lý, người nhận và phiên bản hạn trong transaction. Bộ kiểm thử chạy lặp và chạy đồng thời rồi so từng bản ghi theo người nhận, chu kỳ, phiên bản hạn và loại nhắc. Lệnh quét một lượt trên môi trường demo đã cấu hình là `npm run sla:reminders -- --once`.
- Sơn dùng cùng `scope`, `status`, `q`, bộ lọc vị trí, ưu tiên và `asOf` cho `/api/manager/issues`, `/api/manager/overview`, `/api/manager/metrics`, `/api/issue-map`. Fixture `buildingId=<mã tòa thử>&q=Paging+scope&status=all` trả tổng 26, danh sách/bản đồ 25 + 1, và thống kê cùng tổng. Chỉ số thời gian xử lý trên bản tích hợp tính từ đầu đến cuối các chu kỳ có lần đóng tương ứng.

### Chạy lại trên đúng bản nộp

```sh
git rev-parse HEAD
git status --short
npm ci
npm run build
npm run test:workflow
npm run test:cp3-foundation -- --manager-browser
npm run test:cp4-platform -- --sla --manager-browser
```

Hai lệnh có `--manager-browser` dùng Chrome và PostgreSQL thử riêng. Bộ CP4 in đường dẫn thư mục ảnh `manager-browser` chứa ca xem trước, xung đột sửa hạn và lịch sử SLA. Khi bàn giao, ghi mã commit, môi trường và ghép log API với ảnh của cùng lần kiểm. Bài kiểm qua HTTP dùng dịch vụ AI giả lập để thử contract và lỗi.

## 5-CH5 · Demo và phần cần xác nhận

Phần nói 09:00–10:00. Mở ca P1 đã chuẩn bị, chỉ giờ tiếp nhận, lịch minh họa, hạn và thông báo. Khi có câu hỏi, mở lịch sử để chỉ phiên bản hạn sau ghi đè và hai chu kỳ trước/sau mở lại. Dùng đúng tên chính sách và trạng thái xác nhận trên bản trình chiếu.

Hải Anh xác nhận commit bản nộp và quy tắc lịch SLA với nhóm. Hoàng Anh kiểm lại trên máy chủ đích và thiết bị demo. Cần bảng gốc 25 phiếu từ Công Thành để rà `VF-OBS-001` đến `VF-OBS-004`; dữ liệu thử kỹ thuật không dùng để xác nhận nguồn hay nhãn của các phiếu này.
