# Sơn · CP3 manager overview

Nhánh `feat/cp3-manager-overview` bắt đầu từ `origin/main` tại `057ca4f`. Bản tích hợp local dùng API Chúc `5017f43` và nền Hải Anh `6baeb24` đã có trong lịch sử nhánh của Chúc. API lọc của bản bàn giao này dùng chung backend CP4, nên cần áp dụng cả hai migration đi kèm để chạy nền kết hợp.

## Chạy bản nối API

Trên PostgreSQL dev của dự án, chạy `npm run db:deploy`, `npm run db:generate` và `npm run dev`. Đăng nhập bằng tài khoản đúng vai. Chuông xuất hiện trên thanh trên của các trang ứng dụng khi có phiên. Từ hàng đợi quản lý mở **Tổng quan quản lý** hoặc **Phản hồi kết quả**. Thông báo theo dõi mở màn tóm tắt theo ID gốc và API xác minh lại quan hệ trước mỗi lần tải.

- Thông báo đọc theo phiên hiện tại, tải thêm theo cursor và lưu đánh dấu đã đọc. Mở lại chuông để làm mới. Danh sách được làm trống trong lúc xác minh lại phiên khi chuyển màn hoặc trở lại tab.
- Tổng quan lấy số liệu server. Thẻ quá hạn mở hàng đợi với `status=all&overdue=true&asOf=...` và giữ ba tham số khi tải trang kế tiếp. Mốc này cố định ngưỡng tính hạn, còn trạng thái phiếu được đọc lại ở mỗi truy vấn.
- Quản lý có thể lọc phản hồi chưa xem, xem chi tiết từng lần đóng và lưu ghi chú xử lý. Nếu phía server trả xung đột, giao diện tải lại chi tiết. Muốn mở lại công việc, mở phiếu rồi dùng thao tác **Mở lại** của CP2 có lý do và version.

## Chạy preview với dữ liệu mẫu

Chạy `npm run dev`, mở `/vi/manager/cp3-preview` hoặc `/en/manager/cp3-preview`. Đây là màn chỉ mở trong môi trường phát triển. Chọn vai mô phỏng hoặc tình huống có dữ liệu, tải, rỗng, lỗi để xem giao diện. Các thao tác đánh dấu đọc và ghi nhận phản hồi thay đổi dữ liệu trong bộ nhớ. Đổi vai đặt lại phiên xem thử. Không dùng preview để kết luận dữ liệu đã lưu sau refresh trình duyệt hoặc tài khoản thật đã được cách ly.

Các thẻ trạng thái mở hàng đợi hiện có với `?status=`. Số trên thẻ preview là snapshot mẫu cố định. Thẻ quá hạn trong trang tổng quan thật dùng snapshot server. Chi tiết phiếu hiện có hiển thị cảnh báo khi hạn nhập tay đã qua tại lúc tải chi tiết, với phiếu chưa đóng và không đang là nguồn gộp.

## Phần còn phối hợp

- Dương bàn giao màn theo dõi và gửi phản hồi của người báo để ghép luồng đầy đủ. Bản Sơn có màn tóm tắt chỉ đọc cho thông báo theo dõi, dùng API kiểm quyền đã có.
- Hoàng Anh kiểm trên bản tích hợp của nhóm, gồm tạo phiếu → theo dõi → phân công → đóng → gửi phản hồi → quản lý ghi nhận/mở lại. Kiểm thêm đổi tài khoản, VI/EN trên màn hẹp và số tổng quan trước/sau gộp.

## Dữ liệu và nghiệm thu

Chạy lại bài kiểm tích hợp bằng `npm run build` rồi `npm run test:cp3-foundation -- --manager-browser`. Cần Chrome local. Bài kiểm tạo PostgreSQL, tài khoản và dữ liệu thử riêng. Trên Windows, nếu đường dẫn Unicode ngăn PostgreSQL nhúng khởi động, mở repo qua một đường dẫn ASCII như `C:\Users\Asus\VastFix` rồi chạy `node --preserve-symlinks --preserve-symlinks-main scripts/check-cp3-foundation.mjs --manager-browser` từ đó.

- Build production và TypeScript đạt. Playwright Chrome đạt 41/41 ở các bộ queue, workflow và CP3 với API fixture, gồm lưu dấu đã đọc, ghi nhận feedback, mất quyền xem tóm tắt và giữ `asOf` khi phân trang quá hạn.
- Lượt kiểm trên PostgreSQL tạm và Better Auth đạt 11 nhóm khi bổ sung ca Chrome vào bài kiểm backend CP3. Đã kiểm số liệu quá hạn mở đúng danh sách, dấu đã đọc lưu trên server, ghi chú xử lý lưu qua UI quản lý, thông báo phân công mở công việc STAFF và thông báo follow mở đúng tóm tắt. Phản hồi đầu vào được tạo qua API bằng tài khoản người báo vì UI gửi phản hồi của Dương chưa có trên repo chung.
- Kiểm trực tiếp preview dev trên Chrome ở viewport 390 px: VI/EN, mở chuông bằng Enter, đóng bằng Escape và trả focus, tải thêm, đánh dấu đọc, lọc và ghi nhận feedback mẫu, đổi vai mô phỏng, trạng thái rỗng/lỗi và điều hướng overview. Đây là kiểm tra giao diện với dữ liệu mẫu.
- Sơn còn thiếu một cụm sự cố mới có nguồn xác minh, gồm vị trí, thời điểm, trạng thái trước/sau sửa và quyền sử dụng. Nhánh đánh giá của Công Thành `46bedea` ghi dữ liệu hiện có là kịch bản chưa xác minh và phần đọc nhãn A21 của Sơn đang chờ. Công Thành cần bàn giao gói A21 mù nhãn và xác nhận Sơn đủ điều kiện trước khi Sơn đọc nhãn độc lập.
- Kiểm chứng bản tích hợp gồm assign → thông báo staff, mark-read còn đúng sau reload, feedback đúng lần đóng và reopen có lý do, overview khớp danh sách sau merge/reverse, đổi tài khoản và VI/EN trên màn hẹp.
