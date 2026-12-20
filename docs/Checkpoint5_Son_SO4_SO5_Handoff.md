# CP5 · Sơn · SO4 và SO5

Nhánh `feat/cp5-manager-finalization`, tiếp theo SO1 tại `bd8d927` và SO2/SO3 tại `5a7d7d6` trên nền nhóm `7041c99`. Bàn giao chuẩn bị nội bộ 20/12/2026.

## SO4 — Chuẩn hóa giao diện và báo cáo

- Shell chung thu gọn điều hướng trên màn nhỏ, mở bằng nút Menu (có aria-expanded, điều khiển được bằng bàn phím), đóng sau khi chọn liên kết. Thanh điều hướng quản lý trên điện thoại chia hai cột; đường dẫn hiện tại có chỉ báo.
- Tăng độ đọc của bảng, badge trạng thái và nút thao tác trên máy chiếu. Mã và mô tả dài xuống dòng trong chi tiết. Sửa nhãn kết quả số ít/số nhiều tiếng Anh, thông báo lưu ở VI/EN.
- [Dự thảo báo cáo UI và thống kê](Checkpoint5_Son_UI_Report_Draft.md) có nội dung quy trình, quyền, dữ liệu và cách diễn giải số liệu.
- [Kịch bản và nội dung slide](Checkpoint5_Son_Demo_And_Slide_Draft.md) gồm mốc 05:00–09:00, điểm chuyển giao với Dương/Chúc, ba slide và câu hỏi dự kiến.

## SO5 — Diễn tập và tư liệu dự phòng

Script `scripts/check-cp5-demo-browser.mjs` chạy cùng harness CP4, dùng Chrome, Better Auth, Next production và PostgreSQL tách biệt. Fixture dùng đúng danh mục A21, tầng 4, khu vực HALL từ seed minh họa. Các thẻ ảnh có nhãn synthetic, dùng để xác nhận đúng ảnh theo mã báo cáo.

Luồng tái lập gồm tiếp nhận, so sánh, gộp, kiểm báo cáo và ảnh gốc, hủy gộp, khôi phục nguồn, phân công, nộp minh chứng qua API STAFF và duyệt đóng qua màn MANAGER. Script đối chiếu trạng thái server, Report ID, ảnh đã decode và bốn API thống kê. Bước STAFF được mô phỏng thao tác bằng API thật để tập trung kiểm phần giao diện quản lý; Dương sẽ diễn tập màn STAFF và REPORTER trên bản tích hợp nhóm.

## Kết quả kiểm thử và bằng chứng

| Phạm vi | Kết quả |
|---|---|
| Production build và TypeScript | PASS |
| Playwright toàn repo | 82/83 đạt lượt đầu; ca tìm kiếm tiếng Việt bị ERR_NETWORK_IO_SUSPENDED lúc Chrome điều hướng. Chạy lại đúng ca này đạt 1/1. Tổng 83/83 ca đã đạt qua hai lượt. |
| SO4/SO5 trên PostgreSQL tách biệt | PASS 5/5 nhóm, gồm 2 nhóm setup/migration/seed và 3 nhóm kiểm quản lý, thống kê và layout. |
| Màn chiếu và điện thoại | PASS 1280×720 và 390×844, không tràn ngang toàn trang; menu bàn phím, VI/EN giữ bộ lọc. Tiêu đề queue trên điện thoại ở y=464,5 px với phiên thật, trong vùng nhìn ban đầu. |
| Gộp và khôi phục, duyệt đóng | Hai Report ID và ảnh gốc được giữ. Sau hủy gộp B đúng Report ID và cờ reviewRequired. A đã giao, nhận ảnh minh chứng và đóng một lần. |
| Thống kê | Map 2, metrics 2, overview 2, queue 2 tại asOf 2026-12-20T09:09:33.502Z. Một SUBMITTED và một CLOSED. |

- [Kết quả máy đọc và mã fixture](evidence/cp5-son-demo-2026-12-20/results.json).
- [Hàng đợi máy chiếu](evidence/cp5-son-demo-2026-12-20/01-queue.png), [so sánh nguồn/đích](evidence/cp5-son-demo-2026-12-20/03-compare.png), [hai ảnh gốc sau gộp](evidence/cp5-son-demo-2026-12-20/04-merged-originals.png), [nguồn khôi phục](evidence/cp5-son-demo-2026-12-20/06-restored-source.png).
- [Phân công](evidence/cp5-son-demo-2026-12-20/07-assigned.png), [duyệt ảnh](evidence/cp5-son-demo-2026-12-20/08-evidence.png), [đã đóng](evidence/cp5-son-demo-2026-12-20/09-closed.png), [thống kê](evidence/cp5-son-demo-2026-12-20/10-statistics.png).
- [Hàng đợi mobile](evidence/cp5-son-demo-2026-12-20/11-mobile-queue.png), [menu](evidence/cp5-son-demo-2026-12-20/12-mobile-menu.png), [chi tiết](evidence/cp5-son-demo-2026-12-20/13-mobile-detail.png), [thống kê](evidence/cp5-son-demo-2026-12-20/14-mobile-statistics.png).
- [Video dự phòng MP4 từ ảnh kiểm thử](evidence/cp5-son-demo-2026-12-20/manager-demo-screenshot-backup.mp4), 14 ảnh thật theo thứ tự thao tác, mỗi ảnh 5 giây. Lượt ghi hình trực tiếp bị Chrome timeout; bản video này là trình chiếu ảnh của lượt kiểm cuối đã đạt. Video thao tác liên tục và lời thuyết trình chung sẽ bổ sung sau khi nhóm tập đủ vai.

## Chạy lại

Từ gốc repo với Node 24, Chrome:

```sh
npm run build
npm run test:ui
npm run test:cp4-platform -- --sla --cp5-demo-only
```

Harness tự tạo DB thử và ảnh trong `data/private/cp4-platform-*/cp5-demo/`. Trên Windows nếu PostgreSQL nhúng vướng đường dẫn Unicode, dùng đường dẫn ASCII của repo và chạy `node --preserve-symlinks --preserve-symlinks-main scripts/check-cp4-platform.mjs --sla --cp5-demo-only`. Có thể đổi cổng bằng CP4_TEST_PORT/CP4_TEST_DB_PORT. Nếu cần ghi video Playwright, cài ffmpeg bằng `npx playwright install ffmpeg` và đặt CP5_RECORD_VIDEO=1 trước khi chạy.

## Phần cần phối hợp

| Người | Bàn giao/xác nhận cần thiết |
|---|---|
| Dương | Cùng chốt bộ phiếu và tên tài khoản demo, kiểm VI/EN toàn luồng, tập STAFF nộp A và REPORTER phản hồi sau khi Sơn đóng. |
| Chúc | Lịch SLA chính thức, mốc và số đếm demo, quy tắc thống kê và câu trả lời API cho phần vấn đáp. |
| Hải Anh | Bản tích hợp cuối, cờ merge/SLA, danh mục và vai trò tài khoản demo, vị trí đã kiểm chứng và template slide/báo cáo chung. |
| Hoàng Anh | Chạy cùng commit trên máy đích, kiểm máy chiếu và điện thoại vật lý, kiểm khôi phục snapshot demo/ảnh/video khi mất mạng. |
| Supervisor và cả nhóm | Tập chung trước buổi báo cáo, ghi góp ý từ đợt supervisor 05–07/01, chỉnh UI/slide có liên quan và kiểm lại trước 11/01. |

Các phiếu VF-OBS-009 đến VF-OBS-012 đã được rà nội dung mô tả trong lượt trước; xác nhận vị trí, thiết bị, tình trạng hỏng và mốc thực tế cần người đi kiểm xác nhận. Bộ ảnh/tọa độ và chính sách minh họa dùng trong diễn tập không phải số liệu khảo sát thực tế.
