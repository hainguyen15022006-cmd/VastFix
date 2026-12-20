# Sơn — kịch bản demo CP5 và nội dung slide

Bản diễn tập nội bộ trước buổi góp ý của supervisor. Phần Sơn chiếm 05:00–07:00 và phối hợp Dương ở 07:00–09:00 trong khung demo 15 phút. Thống nhất mã phiếu, tài khoản và giờ trình diễn với nhóm trước khi ghi hình chính thức.

## Chuẩn bị

- Cùng một URL bản tích hợp; mở sẵn hai hồ sơ Chrome riêng của MANAGER và STAFF. Dương chuẩn bị thêm hồ sơ REPORTER. Xác nhận email/vai trò trước khi thao tác.
- Hai Issue ở hành lang A21 tầng 4, tiền tố tìm kiếm `CP5-DEMO`, nguồn B, đích A, mỗi Report có ảnh riêng. Dùng [results.json](evidence/cp5-son-demo-2026-12-20/results.json) để đối chiếu mã của lần diễn tập đã ghi. Sinh lại fixture sẽ có ID mới; lấy ID hiện tại từ hàng đợi và tab báo cáo gốc.
- Mở `/vi/manager/issues?status=all&q=CP5-DEMO`, kiểm có hai phiếu. Chuyển ngôn ngữ giữ bộ lọc. Mở trước `/vi/manager/map?status=all&q=CP5-DEMO` ở tab thứ hai. Nếu dùng dữ liệu nhóm, Hải Anh và Hoàng Anh chuẩn bị snapshot trước demo; các thao tác gộp/đóng thay đổi dữ liệu nên cần lượt khôi phục đã kiểm thử.
- Dự phòng: tải ảnh theo thứ tự số trong [thư mục bằng chứng](evidence/cp5-son-demo-2026-12-20) và [MP4 trình chiếu ảnh thật cùng fixture](evidence/cp5-son-demo-2026-12-20/manager-demo-screenshot-backup.mp4). Mỗi ảnh kéo dài 5 giây; số 01–10 minh họa luồng quản lý, 11–14 minh họa điện thoại. Mở ở 1280×720, Chrome zoom 100% và tắt thông báo ngoài buổi demo.

## 05:00–07:00 · Gộp, hủy và giao

| Mốc | Thao tác | Lời trình bày |
|---|---|---|
| 05:00–05:20 | Hàng đợi, mở A, tab Báo cáo gốc, Xử lý, tiếp nhận với loại điện và P1 | “Hai người báo cùng bóng đèn hành lang A21 tầng 4. Một Report giữ thông tin người báo, còn Issue là phiếu xử lý.” |
| 05:20–05:50 | Quan hệ gộp, nhập mã Issue nguồn B, xem nguồn, đối chiếu mô tả/vị trí, nhập lý do, xác nhận và gộp | “Quản lý đối chiếu và quyết định gộp. Hệ thống lưu nguồn, đích, lý do và phiên bản của hai phiếu.” |
| 05:50–06:15 | Tab Ảnh, chỉ mã Report và ảnh của cả hai; hàng đợi chỉ còn A | “Hai báo cáo gốc và ảnh vẫn còn đầy đủ, hàng đợi công việc chỉ có một phiếu hiệu lực.” |
| 06:15–06:40 | Quan hệ gộp, nhập lý do hủy, hủy, mở B và hiển thị ảnh gốc cùng mã Report | “Nếu đánh giá gộp chưa đúng, quản lý có thể hủy đúng lần gộp. Nguồn trở lại và cần rà lại trước khi giao.” |
| 06:40–07:00 | Mở A, Xử lý, chọn STAFF, Phân công; bàn giao mã A cho Dương | “Đích đã được phân công. Dương sẽ tiếp tục bằng tài khoản nhân viên trên cùng phiếu.” |

## 07:00–09:00 · Nhân viên, quản lý, người báo

| Mốc | Người | Thao tác và lời nói |
|---|---|---|
| 07:00–07:45 | Dương | STAFF bắt đầu A, ghi kết quả, tải ảnh, nộp hoàn thành. Báo mã A và thời điểm đã nộp. |
| 07:45–08:20 | Sơn | Tải lại A, xem ghi chú và ảnh đã nộp, xác nhận “Tôi đã xem ảnh minh chứng”, chọn Duyệt và đóng. “Giao diện yêu cầu xem được minh chứng trước khi đóng. Lịch sử ghi người thao tác và thời điểm.” |
| 08:20–09:00 | Dương | REPORTER mở báo cáo đã đóng, kiểm thông báo và gửi phản hồi theo lần đóng. |
| 09:00 | Chúc | Nhận phần SLA/thống kê. Sơn mở tab bản đồ/thống kê cùng bộ lọc khi Chúc cần minh họa. |

Nếu thao tác gộp trả 409, tải lại phiếu, xem phiên bản mới và xác nhận lại. Nếu ảnh tải lỗi, kiểm phiên và tải lại phiếu; quản lý chỉ duyệt khi xem được ảnh. Nếu demo trực tiếp bị gián đoạn, chuyển sang MP4 trình chiếu ảnh kiểm thử cùng fixture và giải thích rằng đây là lần chạy trên môi trường thử nghiệm. Sau khi phối hợp đủ vai, ghi thêm video thao tác liên tục trên bản tích hợp nhóm.

## Slide để ghép vào deck của Hải Anh

### Slide — Quản lý quy trình trên một phiếu

- Sáu trạng thái từ tiếp nhận đến đóng.
- Gộp theo quyết định của quản lý; mã báo cáo, mô tả và ảnh gốc được giữ.
- Hủy gộp khôi phục nguồn và yêu cầu rà lại.

Bố cục đề xuất là ảnh [so sánh nguồn/đích](evidence/cp5-son-demo-2026-12-20/03-compare.png) bên phải, ba ý ngắn bên trái. Dùng [ảnh nguồn đã khôi phục](evidence/cp5-son-demo-2026-12-20/06-restored-source.png) làm hình bổ sung nếu đủ chỗ. Ghi chú nói 20–30 giây về Report/Issue và khả năng truy vết.

### Slide — Duyệt kết quả có minh chứng

- STAFF nộp ghi chú và ảnh hoàn thành.
- MANAGER xem ảnh, xác nhận rồi đóng hoặc trả lại.
- REPORTER nhận thông báo và phản hồi theo lần đóng.

Ảnh chính là [giao diện duyệt](evidence/cp5-son-demo-2026-12-20/08-evidence.png), có thể bổ sung ảnh [đã đóng](evidence/cp5-son-demo-2026-12-20/09-closed.png). Ghi chú chuyển phần cho Dương; nhấn mạnh thao tác trên cùng Issue.

### Slide — Theo dõi tiến độ và giao diện đa thiết bị

- Thống kê theo trạng thái, quá hạn và mốc asOf.
- Bản đồ, thống kê và hàng đợi cùng bộ lọc.
- VI/EN; giao diện thích ứng máy chiếu và điện thoại.

Ghép [thống kê](evidence/cp5-son-demo-2026-12-20/10-statistics.png) với [màn điện thoại](evidence/cp5-son-demo-2026-12-20/11-mobile-queue.png). Ghi chú bàn giao phần giải thích SLA và số liệu chính thức cho Chúc. Tất cả hình phải có chú thích “Fixture diễn tập”; trước khi chốt slide, thay số liệu bằng số đã được nhóm xác nhận và áp dụng mẫu trình bày chung.

## Câu hỏi dự kiến để phối hợp trả lời

| Câu hỏi | Trả lời chuẩn bị |
|---|---|
| AI quyết định gộp phiếu không? | AI đưa gợi ý. Quản lý kiểm tra mô tả, vị trí và quyết định gộp; luồng báo sự cố vẫn gửi được nếu dịch vụ AI không khả dụng. Phần đánh giá mô hình do Thành Lê/Công Thành trình bày. |
| Gộp nhầm thì ảnh của người báo thứ hai có mất không? | Hủy theo mergeId. Report ID, mô tả và ảnh gốc vẫn giữ; nguồn hiện lại và cần rà đánh giá trước khi giao. |
| Hai quản lý cùng thao tác thì sao? | Backend kiểm expectedVersion. 409 được hiển thị, tải lại dữ liệu hiện hành và yêu cầu xác nhận lại trước khi gửi. |
| Làm sao biết phòng nào nếu GPS không chính xác trong nhà? | Chọn tòa, tầng, khu vực, thêm mô tả vị trí; tọa độ đại diện hiện khi có dữ liệu xác thực. |
| Tại sao số phiếu giảm sau khi gộp? | Thống kê công việc hiệu lực tính Issue; các Report nguồn vẫn lưu và xem được từ đích. |
| Hạn SLA tính như thế nào? | Theo ưu tiên, lịch làm việc và revision chính sách. Quản lý xem trước hạn, override có lý do. Lịch dùng trong diễn tập còn provisional; Chúc xác nhận lịch chính thức và các số trước khi báo cáo. |

Sau buổi supervisor, ghi lại góp ý cụ thể, chỉnh UI hoặc slide tương ứng, chạy lại các ca bị ảnh hưởng, cập nhật ảnh/video và mã commit.
