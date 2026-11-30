> Bàn giao cá nhân tại thời điểm nộp; trạng thái tích hợp hiện tại và phần đã sửa nằm trong [finircp2](Checkpoint2_Final_Handoff.md) và [kết quả cuối](Checkpoint2_Final_Verification.md). Các câu “chưa push/chưa ghép” bên dưới là lịch sử.

# Dương - bàn giao CP2 đã nối backend

Ngày 30/11/2026. Đã fetch GitHub và merge local `feat/cp2-manager-workflow-ui` tại `6576c42`, mang theo workflow `11809a6` và photo/merge `80fbe7b`. Thay thế nhận định cũ “checkout thiếu backend CP2”. Chưa push hoặc mở PR.

## Đã làm

- `/vi|en/reports/new`: upload REPORT, gửi photoIds đúng backend; xóa ảnh nháp gọi DELETE.
- `/vi|en/my-reports` và `/:id`: danh sách, lọc/phân trang, ảnh gốc, trạng thái/kết quả; thêm API đọc giới hạn chủ sở hữu vì remote chưa có.
- `/vi|en/staff/issues` và `/:id`: list/detail/start/progress/materials/submit nối API thật; ảnh WORK_EVIDENCE; request dùng expectedVersion.
- Hiển thị lý do trả lại, minh chứng cũ, lịch sử tiến độ/vật tư; khóa sau submit/closed/merged/reviewRequired. Xử lý 401/403/404/409 và kết quả ghi chưa chắc; chống gửi lặp.
- Việt/Anh, 390px, mô tả/ghi chú giữ nguyên. Build và kiểm thử theo Verification.
- Script `scripts/check-duong-cp2.mjs`: PostgreSQL thử riêng, Better Auth thật, Chrome và byte ảnh thật (ảnh synthetic diễn tập), không sửa DB nhóm.

## Chạy

```powershell
npm run typecheck
npm run build
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:ui
node scripts/check-duong-cp2.mjs
```

Script tạo tài khoản thử đã xác minh trong PostgreSQL riêng rồi đăng nhập qua Better Auth. Không phải kiểm thử đăng ký/xác minh email. Không ghi .env, không dùng DB đang cấu hình. DB thử được giữ dưới data/private/duong-cp2-* sau khi server dừng để điều tra; không commit thư mục này. Cổng mặc định web 3138, DB 55488; đổi bằng DUONG_TEST_PORT/DUONG_TEST_DB_PORT. AI tắt trong test này để kiểm báo cáo vẫn gửi được.

## Demo Dương 3-4 phút trên stack chung

1. REPORTER riêng tạo [CP2-DEMO] Đèn H2-03 không sáng, chọn vị trí thật trong catalog, upload ảnh diễn tập, gửi, mở Báo cáo của tôi kiểm nguyên văn/ảnh.
2. Sơn MANAGER tiếp nhận và phân công STAFF A; Dương chuyển profile STAFF A, vào Công việc được giao và bắt đầu.
3. Ghi tiến độ có xuống dòng, vật tư “Bóng LED: 1 cái”, lưu rồi reload. Nhập ghi chú hoàn thành, upload ảnh và nộp chờ duyệt.
4. Sơn trả lại có lý do; Dương reload, xem lý do và ảnh cũ, bổ sung ảnh mới rồi nộp. Sơn duyệt đóng; Dương reload để thấy CLOSED và form khóa.

Không gọi ảnh diễn tập là bằng chứng sửa thiết bị thật. Bằng chứng local trong `docs/evidence/cp2-duong-2026-11-30/real/`.

## Còn lại trước DONE theo kế hoạch

- Chúc/Hải Anh review API my-reports và adapter; Sơn review shell/locale. Hoàng Anh chạy trên stack chung/máy thứ hai và xác nhận bàn giao.
- Push/PR, ghép main, video demo; chưa làm và chưa tự coi có xác nhận nhóm.
- Dữ liệu chung: cp2-duong-scenario.json mới là AI-generated synthetic draft; Dương/Công Thành cần kiểm. Không có nhãn độc lập thay người thật; cần cụm của Hải Anh/Chúc để Dương đọc nhãn.
- Chưa tuyên bố toàn CP2 của nhóm hoàn tất: AI runtime/evaluation mới có nhánh riêng, không thuộc lần merge frontend này.

## Tin nhắn bàn giao để Dương gửi

> [CP2] Dương / 30-11: đã ghép workflow + ảnh + manager mới nhất, nối reporter/staff UI và bổ sung my-reports theo quyền chủ sở hữu. Luồng tạo báo cáo có ảnh → start → progress → submit → return → nộp lại → close đã chạy trên DB/API thật ở máy local. Xem Verification và evidence/real. Nhờ Chúc/Hải Anh review API đọc, Sơn review UI chung, Hoàng Anh chạy stack nhóm. Chưa có PR/push hoặc xác nhận nghiệm thu.
