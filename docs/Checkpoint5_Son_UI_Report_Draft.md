# Dự thảo báo cáo cuối kỳ — giao diện quản lý và thống kê (Sơn)

## Giao diện quản lý sự cố

VastFix cung cấp không gian làm việc cho người quản lý theo quy trình xử lý sự cố của khuôn viên. Hàng đợi hiển thị vị trí, mô tả, thời điểm tiếp nhận và sáu trạng thái của Issue (mới gửi, đã tiếp nhận, đã phân công, đang xử lý, chờ kiểm tra, đã đóng). Người quản lý có thể lọc trạng thái, tra cứu và mở chi tiết. Giao diện chi tiết chia thông tin thành báo cáo gốc, xử lý, ảnh, lịch sử và quan hệ gộp, giúp người dùng xem bằng chứng trước khi quyết định.

Report lưu mô tả, ảnh và vị trí do người báo cung cấp. Issue biểu diễn công việc đang được xử lý. Khi phát hiện hai Report mô tả cùng sự cố, quản lý so sánh nguồn và đích, xác nhận lý do rồi gộp Issue. Hệ thống giữ lại các Report gốc, kể cả mã báo cáo, mô tả và ảnh của người báo thứ hai. Nếu gộp nhầm, quản lý hủy đúng lần gộp theo mergeId. Issue nguồn trở lại hàng đợi và phải được rà lại trước khi phân công. Lịch sử lưu các quyết định để có thể truy vết.

Sau tiếp nhận, quản lý chọn loại sự cố, mức ưu tiên và hạn xử lý, rồi giao cho nhân viên. Khi nhân viên nộp kết quả, quản lý phải xem được ảnh minh chứng và xác nhận đã kiểm tra trước khi duyệt đóng. Quản lý có thể trả lại hoặc mở lại với lý do. API áp dụng kiểm soát quyền và expectedVersion; nếu dữ liệu đã thay đổi, giao diện thông báo xung đột, tải lại phiên bản hiện hành và yêu cầu kiểm tra lại. Ảnh được tải qua API bảo vệ quyền truy cập.

Thông báo cung cấp đường dẫn đến đúng phiếu hoặc phản hồi; trạng thái đã đọc được lưu trên server. Phản hồi của người báo gắn với closeEventId để phân biệt nhiều lần đóng của cùng một Issue. Quản lý ghi nhận đã xem phản hồi theo từng lần đóng. Khi thay đổi phiên hoặc thu hồi quyền, dữ liệu quản lý được xóa khỏi vùng hiển thị bị ảnh hưởng. Trang quản trị còn hỗ trợ chỉnh danh mục vị trí, loại sự cố, phân vai có xác nhận và lịch sử thay đổi, cấu hình SLA và xem trước hạn xử lý.

## Thống kê và theo dõi

Trang tổng quan lấy số Issue theo sáu trạng thái và số quá hạn từ API. Mỗi thẻ liên kết đến hàng đợi phù hợp. Trang bản đồ có danh sách vị trí sự cố và thống kê theo bộ lọc. Một mốc asOf được dùng khi đối chiếu bản đồ, metrics, overview và hàng đợi để tránh thay đổi số liệu do lệch thời điểm tính hạn. Issue nguồn đã gộp được loại khỏi hàng đợi công việc hiệu lực, đồng thời Report gốc vẫn truy xuất được từ Issue đích.

Hạn SLA phụ thuộc vào mức ưu tiên, lịch làm việc và phiên bản chính sách. Quản lý có thể xem trước hạn và phải nhập lý do nếu điều chỉnh hạn. Phiếu đến đúng thời điểm hạn chưa được tính quá hạn; sau thời điểm đó phiếu đang mở mới được tính quá hạn theo quy tắc backend. Hệ thống hiển thị nhãn chính sách tạm thời trên dữ liệu diễn tập. Các chỉ số trong bản này dùng để minh họa tính nhất quán của quy trình và sẽ được đối chiếu với Chúc khi nhóm chốt chính sách, tập dữ liệu và mốc thống kê.

Với sự cố trong nhà, vị trí theo cấu trúc tòa, tầng, khu vực và mô tả chi tiết giúp định vị công việc. Bản đồ chỉ hiện ghim khi có tọa độ phù hợp; danh sách vẫn sử dụng được nếu không tải được tile bản đồ. Chỉ dùng các tọa độ đã được nhóm xác thực trong bản chính thức.

## Khả năng sử dụng

Giao diện chung hỗ trợ VI/EN, giữ bộ lọc khi đổi ngôn ngữ. Trên màn chiếu, nội dung hàng đợi, nhãn trạng thái và nút thao tác được tăng khả năng đọc, bảng hạn chế cuộn ngang. Trên điện thoại, điều hướng chính thu gọn thành nút Menu có trạng thái mở/đóng và hỗ trợ bàn phím; các liên kết quản lý xếp thành hai cột và hàng đợi chuyển sang danh sách thẻ. Nội dung mô tả, mã phiếu dài và nhãn có thể xuống dòng.

## Minh họa và kiểm thử

Fixture diễn tập gồm hai báo cáo cùng bóng đèn hành lang A21 tầng 4. Mô tả và hình ảnh minh họa được tạo riêng để kiểm thử; dữ liệu không phải kết quả đi khảo sát. Các thao tác quản lý thực hiện qua trình duyệt trên PostgreSQL thử nghiệm, tài khoản theo đúng vai trò, API thật và bộ seed demo.

- Hình 1. [Hàng đợi trên máy chiếu](evidence/cp5-son-demo-2026-12-20/01-queue.png).
- Hình 2. [So sánh phiếu nguồn và đích](evidence/cp5-son-demo-2026-12-20/03-compare.png).
- Hình 3. [Báo cáo và ảnh gốc sau gộp](evidence/cp5-son-demo-2026-12-20/04-merged-originals.png) và [nguồn được khôi phục](evidence/cp5-son-demo-2026-12-20/06-restored-source.png).
- Hình 4. [Duyệt minh chứng](evidence/cp5-son-demo-2026-12-20/08-evidence.png) và [phiếu đã đóng](evidence/cp5-son-demo-2026-12-20/09-closed.png).
- Hình 5. [Thống kê theo bộ lọc](evidence/cp5-son-demo-2026-12-20/10-statistics.png).
- Hình 6. [Hàng đợi điện thoại](evidence/cp5-son-demo-2026-12-20/11-mobile-queue.png) và [chi tiết điện thoại](evidence/cp5-son-demo-2026-12-20/13-mobile-detail.png).

Tham chiếu số đo và mã fixture trong [kết quả kiểm thử](evidence/cp5-son-demo-2026-12-20/results.json). Các hình có thể đưa vào báo cáo chung sau khi đối chiếu giao diện ở commit tích hợp và nhận phản hồi của supervisor.

Kết quả diễn tập ngày 20/12/2026 cho thấy cả bốn API map, metrics, overview và queue cùng trả hai Issue tại mốc 16:09:33 UTC+7 (một mới gửi, một đã đóng). Đã kiểm xác nhận cả hai ảnh báo cáo gốc và ảnh hoàn thành tải được, Issue nguồn khôi phục đúng mã Report và Issue đích có một sự kiện đóng. Kiểm giao diện 1280×720 và 390×844 không phát sinh tràn ngang toàn trang. Đây là số liệu kiểm thử chức năng trên fixture và chính sách SLA tạm duyệt.
