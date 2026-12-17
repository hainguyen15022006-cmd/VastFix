# Bàn giao Dương · CP3 và CP4 · 14/12/2026

Nhánh `feat/duong-cp3-cp4` lấy nền tích hợp của Sơn `f4eea90`, gồm workflow và notification của Chúc, catalog/map/follow của Hải Anh. Đã ghép dịch vụ AI Thành Lê `c3e56e8`. Nhánh đánh giá của Công Thành được đọc để xác nhận nguồn và việc còn thiếu. Mã của Dương nằm trên nhánh cục bộ riêng.

| Mã | Phần bàn giao |
| --- | --- |
| 3-DU1 | Thẻ gợi ý gửi follow token đến API theo dõi, có trạng thái đang gửi và xử lý lỗi. Nút theo dõi tách khỏi thao tác gửi Report. |
| 3-DU2 | `/[locale]/followed-issues` có phân trang. `/[locale]/issues/:id/summary` hiển thị tóm tắt nguồn, trạng thái và mã đích hiệu lực. Tải lại sau khi bỏ theo dõi hoặc quay lại tab. |
| 3-DU3 | Tóm tắt và chi tiết báo cáo cho phản hồi theo closeEventId, bắt buộc lý do khi chưa hài lòng. Gửi vào Issue hiệu lực và tải lại trạng thái nếu lần đóng cũ trả 409. |
| 3-DU4 | Yêu cầu gợi ý loại độc lập. Loại chỉ đổi khi người dùng bấm dùng gợi ý. Đổi mô tả hủy yêu cầu cũ. Null, lỗi và timeout vẫn chỉnh form/gửi được. |
| 3-DU5 | Dùng các đích của chuông Sơn: `/my-reports/:reportId`, `/issues/:id/summary`, `/staff/issues/:id`. Các màn đọc lại dữ liệu có phân quyền khi mở hoặc quay lại tab. |
| 3-DU6 | VI/EN, bàn phím, 390 px, thông báo trạng thái và lỗi. Giữ luồng ảnh CP2. Khi đổi tài khoản, form xóa bản nháp, kết quả gợi ý và ảnh của phiên cũ. |
| 4-DU1 | Catalog động chỉ lấy mục active. Đổi cha xóa con. Ghi lựa chọn gần nhất sau lần gửi thành công theo ID tài khoản. Chỉ khôi phục lựa chọn còn active trong cây catalog hiện hành. |
| 4-DU2 | `/[locale]/issues/map` dùng Leaflet/OSM và danh sách cùng response, có nhóm tòa/tầng. Form ngoài trời cho chọn/xóa ghim và nhập tọa độ bằng bàn phím. Không đề xuất tầng từ tọa độ. |
| 4-DU3 | Tra cứu phía server theo q, vị trí, loại, trạng thái, ngày tạo giờ Việt Nam và thứ tự mới/cũ. Tổng và cursor lấy từ cùng bộ lọc. Tải lại/back khôi phục URL. Reporter chỉ gọi scope related. |
| 4-DU4 | `/[locale]/staff/issues` dùng scope work theo phân công, bộ lọc quá hạn, hạn hiện tại và mốc bắt đầu chu kỳ khi backend có bản ghi. Việc cũ dùng hạn đã lưu và có thể không có mốc chu kỳ. |
| 4-DU5 | Tạo Report mới với recurrenceOfIssueId và recurrenceOfCloseEventId. Form kiểm lại lần đóng, chỉ gửi ảnh mới, nhận phiếu mới, và chi tiết liên kết về tóm tắt phiếu trước có kiểm quyền. |
| 4-DU6 | Có fallback danh sách khi thiếu ghim hoặc lỗi tile, giữ nguyên mô tả tự do. Kiểm browser, API thật và phân quyền theo phạm vi. |

## Chạy và demo

```powershell
npm run demo:env
$env:VASTFIX_DUPLICATE_MODE = 'multisource'
docker compose up -d --build --wait
```

Mở `http://127.0.0.1:3000/vi/reports/new`. Đăng ký tài khoản thử và xác minh trong Mailpit cổng 8025. Dùng tài khoản riêng cho Reporter, Staff và Manager. Biến multisource bật backend CP4 đã ghép. Docker mặc định dùng AI baseline nếu chưa cấu hình model E5.

- CP3. Người báo kiểm tra gợi ý loại và chọn tay. Theo dõi một gợi ý, mở Đang theo dõi và tải lại. Quản lý phân công STAFF, STAFF mở qua chuông và hoàn thành. Quản lý đóng. Người báo mở chi tiết, gửi phản hồi có lý do.
- CP4. Mở Bản đồ và tra cứu, thử bộ lọc tòa/tầng và từ khóa không dấu, tải lại URL. Thử ngoài trời nhập/chọn/xóa ghim. STAFF lọc quá hạn. Từ kết quả đã đóng, bấm Báo hỏng lại, nhập mô tả/vị trí mới và kiểm tra liên kết phiếu trước.
- `CampusMap` dùng chung nhận `points: {latitude,longitude,label}[]` và callback tùy chọn `onPick(latitude,longitude)`. Bản đồ hiển thị ghim của các trang đã tải, số lượng và phân tầng lấy từ API. Sơn có thể tái sử dụng component khi tích hợp màn quản lý CP4.

## Kiểm chứng và phần chờ

Chạy `npm run build`, `npm run test:ui` và `node scripts/check-duong-cp2.mjs --cp34`. Script dùng PostgreSQL thử riêng, phiên Better Auth thật và ảnh diễn tập. Quản lý thao tác qua API. Để ghi video trình duyệt của người báo, cài FFmpeg Playwright và đặt `DUONG_RECORD_VIDEO=1`. Log và ảnh nằm trong `test-results/duong-cp34-real`.

Bằng chứng được lưu ở `docs/evidence/cp34-duong-2026-12-14/`. Phần vận hành chung G3/G6, review của Sơn/Hải Anh/Chúc, E5 trên môi trường đích và kiểm tra thiết bị thật vẫn cần xác nhận. Bốn cụm thực địa và nhãn độc lập đang chờ nguồn và gói mù. Xem [phiếu thu thập](Checkpoint3_4_Duong_Data_Intake.md).

Kết quả ngày 14/12. Build production và TypeScript đạt. Chrome đạt 73 ca hồi quy và 3 ca bổ sung chạy riêng, gồm lần đóng hết hiệu lực, AI phản hồi muộn và lỗi tile với bàn phím ở 390 px. Hai lượt script tích hợp đều đạt 7 nhóm, gồm AI tắt và FastAPI baseline thật. Bộ backend CP4 đạt 12 nhóm, có nối HTTP thực đến FastAPI cho xếp hạng nhiều nguồn. Bộ Python AI đạt 29 ca, 1 ca bỏ qua. Các kết quả dùng dữ liệu diễn tập và PostgreSQL riêng.
