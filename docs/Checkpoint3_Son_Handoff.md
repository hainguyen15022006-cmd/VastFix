# Sơn · CP3 manager overview

Nhánh `feat/cp3-manager-overview` bắt đầu từ `origin/main` tại `057ca4f`. Đây là phần frontend chuẩn bị trước khi có API CP3.

## Chạy thử

Chạy `npm run dev`, mở `/vi/manager/cp3-preview` hoặc `/en/manager/cp3-preview`. Đây là màn chỉ mở trong môi trường phát triển. Chọn vai mô phỏng hoặc tình huống có dữ liệu, tải, rỗng, lỗi để xem giao diện. Các thao tác đánh dấu đọc và ghi nhận phản hồi thay đổi dữ liệu trong bộ nhớ. Đổi vai đặt lại phiên xem thử. Không dùng preview để kết luận dữ liệu đã lưu sau refresh trình duyệt hoặc tài khoản thật đã được cách ly.

Các thẻ trạng thái mở hàng đợi CP2 với `?status=`, hàng đợi gửi bộ lọc hợp lệ lên API hiện có. Số trên thẻ là snapshot mẫu cố định. Thẻ quá hạn sẽ mở danh sách sau khi có bộ lọc server phù hợp. Chi tiết phiếu hiện có hiển thị cảnh báo nếu hạn do quản lý nhập đã qua tại lúc tải chi tiết, với phiếu chưa đóng và không đang là nguồn gộp. Đây là cảnh báo ở từng phiếu, chưa phải số liệu tổng quan hoặc cách tính SLA.

## Đầu vào cần bàn giao

| Mã | Đã có | Cần để nối thật |
| --- | --- | --- |
| 3-S1 | Chuông dùng chung nhận items, unreadCount, callbacks tải thêm, tải lại, đánh dấu đã đọc và phần điểm đến. Nội dung được dịch theo loại thông báo. | Chúc bàn giao response danh sách, cursor, unread count và mark-read. Cần đọc lại từ server và bảo toàn trạng thái sau reload. Adapter phải xóa dữ liệu và hủy request khi đổi phiên hoặc mất quyền. |
| 3-S2 | Bảng ánh xạ dựa trên vai, loại và UUID hợp lệ. Màn chi tiết CP2 của staff nhận Issue ID, báo cáo cá nhân nhận Report ID. | Dương/Hải Anh chốt route cho người theo dõi. Chúc chốt ID tham chiếu và route feedback cho manager. Xác nhận 401/403/404 và khi quyền hoặc phiếu đích thay đổi sau merge/reverse. |
| 3-S3 | Danh sách feedback, lọc chưa xem, chi tiết kết quả/ghi chú/thời điểm đóng và ghi nhận thử. | Chúc bàn giao list/detail/review, cursor và khóa lần đóng. Nối bước mở phiếu thật và tái dùng workflow CP2 để reopen có lý do/version. Kiểm luồng từ màn gửi feedback của Dương. |
| 3-S4 | Thẻ trạng thái/quá hạn, mốc asOf, tải lại và link lọc trạng thái. | Chúc bàn giao snapshot server, danh sách dùng cùng filter quá hạn và dữ liệu đối chiếu trước/sau merge/reverse. Không suy số tổng từ trang đang tải. |
| 3-S5 | Giữ các thao tác CP2 và hiển thị quá hạn theo dueAt đã nhập. | Hải Anh/Chúc xác nhận hành vi follow và quyền trên nguồn/đích khi thêm CP3. |
| 3-S6 | Nhãn VI/EN, chữ trên badge, dialog hỗ trợ đóng bằng Escape và đưa focus lại nút mở, lưới cho màn hẹp. | Dương xác nhận props và chuỗi dịch dùng chung. Hoàng Anh nhận checklist, ảnh/video khi đã nối trên bản tích hợp. |

Các kiểu trong `src/lib/manager-cp3.ts` là dữ liệu cho component, chưa phải hợp đồng HTTP. Đề nghị ví dụ JSON cho trang đầu, trang sau, mốc read, snapshot rỗng, 401/403/404 và xung đột 409. Sau khi chốt phiên và quyền, gắn chuông vào shell chung rồi mới kiểm đủ ba vai. Ưu tiên nối thông báo phân công, sau đó read/paging, feedback/reopen, và overview.

## Dữ liệu và nghiệm thu

- Build production và TypeScript đạt. Playwright Chrome đạt 38/38 ở hai bộ queue và workflow, gồm ca bộ lọc URL mới và các ca hồi quy dùng fixture CP2.
- Kiểm trực tiếp preview dev trên Chrome ở viewport 390 px: VI/EN, mở chuông bằng Enter, đóng bằng Escape và trả focus, tải thêm, đánh dấu đọc, lọc và ghi nhận feedback mẫu, đổi vai mô phỏng, trạng thái rỗng/lỗi và điều hướng overview. Đây là kiểm tra giao diện với dữ liệu mẫu.
- Nguồn thực tế của Sơn là một cụm mới cho CP3. Cần ghi nguồn, vị trí, thời điểm, quyền sử dụng và trạng thái trước/sau sửa rồi bàn giao Công Thành. Dữ liệu mô phỏng của màn preview không tính vào chỉ tiêu này.
- Kiểm chứng bản tích hợp gồm assign → thông báo staff, mark-read còn đúng sau reload, feedback đúng lần đóng và reopen có lý do, overview khớp danh sách sau merge/reverse, đổi tài khoản và VI/EN trên màn hẹp.
