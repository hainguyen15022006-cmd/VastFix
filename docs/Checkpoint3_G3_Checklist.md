# CP3 · Checklist nghiệm thu G3 và gói demo (bản nháp)

Người giữ: Hoàng Anh; đối chiếu cùng Hải Anh. Bản nháp 1, 10/12/2026, theo trang 19 bản phân công. Tách ba trạng thái: **kỹ thuật**, **dữ liệu**, **thầy nghiệm thu**. Không ghi đạt G3 khi còn lỗi chặn hoặc thiếu bằng chứng.

## Tình trạng hiện tại

| Hạng mục | Trạng thái 10/12 |
| --- | --- |
| Kỹ thuật G3 | **CHƯA ĐẠT**: chưa có API/migration CP3 trên remote |
| Dữ liệu CP3 | **WAITING**: 0/10 cụm thật, 0 nhãn người |
| Thầy nghiệm thu | Chưa |

## Ma trận G3

| Luồng / ca bắt buộc | Kết quả cần có | Owner sửa | Test ID | Trạng thái | Commit / bằng chứng |
| --- | --- | --- | --- | --- | --- |
| Gợi ý → theo dõi | Không có Report/Issue mới; quan hệ đúng sau reload; bỏ follow lặp an toàn | Hải Anh/Dương | F01-F07 | WAITING-API | |
| Merge/reverse → follow | Hiệu lực đúng nguồn/đích; không báo trùng; ảnh giữ quyền; nguồn reviewRequired vẫn khóa | Hải Anh/Chúc | H01-H03 | WAITING-API | |
| Assign → đóng → notification | Đúng staff/reporter/follower; mark-read/paging đúng; rollback không có notification thành công | Chúc/Sơn | N01-N08, FB01, H05 | WAITING-API | |
| Feedback → quản lý | Sai quan hệ/cycle bị chặn; reason bắt buộc khi chưa đạt; không tự reopen; đóng lần hai giữ lịch sử | Chúc/Dương/Sơn | FB02-FB12 | WAITING-API | |
| Overview | Count/filter/asOf khớp DB/list, không đếm đôi nguồn gộp; dueAt vẫn là hạn thủ công | Chúc/Sơn | OV01-OV04 | WAITING-API | |
| Phân loại / AI off | VI/EN, mã hợp lệ/null, chọn tay; timeout không chặn gửi; response cũ không ghi đè | Thành Lê/Hải Anh/Dương | H07-H09 | WAITING-API | |
| Hồi quy / triển khai | Build/check đạt; migration CP2 không mất dữ liệu; Docker restart giữ DB/ảnh | Hai BE/QA | R01-R12, E01-E04 | PARTIAL: hồi quy CP2 PASS; Docker NOT RUN; migration CP3 WAITING | `3a9d1ea`, `qa-evidence/2026-12-10_3a9d1ea/` |
| Dữ liệu | Raw nhãn thật, manifest/split, số mẫu; thiếu thì PARTIAL | Công Thành/cả nhóm | D01-D03 | WAITING | |

## Tự kiểm của QA trước khi nộp

- [ ] Gọi API trực tiếp bằng sai user/role không đọc được notification/ảnh/summary bị cấm (F05-F07, N05, H06, OV04).
- [ ] Migration/restart giữ Report và ảnh gốc; luồng CP2 chính vẫn chạy (E02, E03, `test:cp2`).
- [ ] Mỗi kết quả ghi commit và môi trường thực; không dùng PASS CP2 thay test CP3.
- [ ] P0/P1 = 0; P2 còn lại có owner/giới hạn.
- [ ] Một người khác làm theo [runbook](Checkpoint3_Runbook.md) chạy được (ghi tên người và máy khi đã thử).

## Kịch bản demo CP3 (một câu chuyện liên tục)

Dùng project Docker riêng, tài khoản demo cục bộ, dữ liệu ghi rõ là demo. Chỉ demo phần đã PASS trên bản tích hợp.

1. REPORTER A tạo sự cố có gợi ý loại (hoặc chọn tay khi AI tắt).
2. REPORTER B mở form, thấy gợi ý trùng, bấm Theo dõi thay vì tạo mới; chỉ thấy summary an toàn. Mở DB/list chứng minh không có Report mới.
3. MANAGER giao STAFF A; STAFF A thấy chuông có thông báo, bấm vào đúng việc, xử lý và nộp.
4. MANAGER đóng. REPORTER A và REPORTER B nhận cập nhật. REPORTER A phản hồi "Chưa hài lòng" có lý do.
5. MANAGER xem feedback; trạng thái không tự mở lại; manager tự quyết reopen có lý do.
6. Mở overview, so với list cùng filter. Thành Lê/Công Thành trình bày model, số liệu có thật và giới hạn.
7. Hoàng Anh đọc commit đã demo và mở báo cáo QA.

## Gói nghiệm thu G3 (3-QA6)

| Thành phần | Trạng thái |
| --- | --- |
| [Ma trận test](Checkpoint3_Test_Matrix.md) | Nháp 1 theo API đề xuất; cập nhật khi G0 khóa |
| [Báo cáo QA](Checkpoint3_Test_Report.md) | Nháp 1: baseline + Bước 3 phần chạy được |
| [Runbook](Checkpoint3_Runbook.md) | Nháp 1; còn mục [CHỜ CP3] |
| Video dự phòng | Chưa: chờ luồng CP3 thật |
| Tài khoản demo cục bộ | Chưa: tạo trên project Docker riêng khi demo |
| Commit cuối | Chưa có ứng viên CP3 |
| Known issues | Mục dưới |

## Known issues hiện tại

1. Chưa có API/migration CP3: chặn G1/G2/G3 (Hải Anh/Chúc).
2. QA3-01 (P2): npm 11.21 chặn install script, cần chạy tay; nhóm nên chốt `allowScripts`.
3. E5 thật và Docker chưa chạy lại cho bản CP3 trong lượt 10/12; lượt cuối của CP2 (01/12) vẫn là bằng chứng gần nhất cho phần này.
4. Dữ liệu: 0 cụm thật, bộ C01-C10 là giả lập + nhãn đề xuất, không tính pilot.
