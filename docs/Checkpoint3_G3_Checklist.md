# CP3 · Checklist nghiệm thu G3 và gói demo (bản nháp)

Người giữ: Hoàng Anh; đối chiếu cùng Hải Anh. Bản 2, 17/12/2026, theo trang 19 bản phân công. Kết quả trên commit code `158e5da`, môi trường E1 (Linux, Chrome). Tách ba trạng thái: **kỹ thuật**, **dữ liệu**, **thầy nghiệm thu**. Không ghi đạt G3 khi còn lỗi chặn hoặc thiếu bằng chứng.

## Tình trạng hiện tại

| Hạng mục | Trạng thái lịch sử 17/12 |
| --- | --- |
| Kỹ thuật G3 | **CHƯA ĐÓNG**: G1/G2 PASS, P0/P1 = 0; còn thiếu bằng chứng Docker/E5/kiểm tay UI/video (QA3-04) |
| Dữ liệu CP3 | **PARTIAL**: 16 cụm SCENARIO có 1 review tham chiếu; 0 cụm quan sát thật; chưa có hai nhãn người độc lập |
| Thầy nghiệm thu | Chưa |

Kết quả kiểm lại trên bản ghép QA được lưu tại [Báo cáo CP3](Checkpoint3_Test_Report.md#kiểm-lại-trên-bản-ghép-qa). Hai cụm thực địa, nhãn độc lập, lượt demo và xác nhận của thầy vẫn cần bằng chứng từ nhóm.

## Ma trận G3

| Luồng / ca bắt buộc | Kết quả cần có | Owner sửa | Test ID | Trạng thái | Commit / bằng chứng |
| --- | --- | --- | --- | --- | --- |
| Gợi ý → theo dõi | Không có Report/Issue mới; quan hệ đúng sau reload; bỏ follow lặp an toàn | Hải Anh/Dương | F01-F07 | PASS | `158e5da`, `qa-cp3-g1g2` |
| Merge/reverse → follow | Hiệu lực đúng nguồn/đích; không báo trùng; ảnh giữ quyền; nguồn reviewRequired vẫn khóa | Hải Anh/Chúc | H01-H03 | PASS | `158e5da`, `qa-cp3-g1g2` H01-H03 + BE foundation |
| Assign → đóng → notification | Đúng staff/reporter/follower; mark-read/paging đúng; rollback không có notification thành công | Chúc/Sơn | N01-N08, FB01, H05 | PASS (API); UI chuông thử tay: chưa | `158e5da`, `qa-cp3-g1g2` + BE foundation (rollback) |
| Feedback → quản lý | Sai quan hệ/cycle bị chặn; reason bắt buộc khi chưa đạt; không tự reopen; đóng lần hai giữ lịch sử | Chúc/Dương/Sơn | FB02-FB12 | PASS | `158e5da`, `qa-cp3-g1g2` FB01-FB11 |
| Overview | Count/filter/asOf khớp DB/list, không đếm đôi nguồn gộp; dueAt vẫn là hạn thủ công | Chúc/Sơn | OV01-OV04 | PASS | `158e5da`, `qa-cp3-g1g2` + BE cp4-platform |
| Phân loại / AI off | VI/EN, mã hợp lệ/null, chọn tay; timeout không chặn gửi; response cũ không ghi đè | Thành Lê/Hải Anh/Dương | H07-H09 | PASS với AI fixture/baseline; E5 thật NOT RUN | `158e5da`, BE foundation, `ai-on-baseline` |
| Hồi quy / triển khai | Build/check đạt; migration CP2 không mất dữ liệu; Docker restart giữ DB/ảnh | Hai BE/QA | R01-R12, E01-E04 | PARTIAL: hồi quy + nâng cấp DB tạm PASS; Docker NOT RUN | `158e5da`, `qa-evidence/2026-12-17_158e5da/` |
| Dữ liệu | Raw nhãn thật, manifest/split, số mẫu; thiếu thì PARTIAL | Công Thành/cả nhóm | D01-D03 | PARTIAL | Bộ v2 của Công Thành; 2 cụm Hoàng Anh WAITING |

## Tự kiểm của QA trước khi nộp

- [x] Gọi API trực tiếp bằng sai user/role không đọc được notification/ảnh/summary bị cấm (F05-F07, N05, H06, OV04).
- [ ] Migration/restart giữ Report và ảnh gốc; luồng CP2 chính vẫn chạy (E02, E03, `test:cp2`).
- [x] Mỗi kết quả ghi commit và môi trường thực; không dùng PASS CP2 thay test CP3.
- [x] P0/P1 = 0 trong phạm vi đã chạy; P2 (QA3-01) có owner.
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
| [Ma trận test](Checkpoint3_Test_Matrix.md) | Bản 2 theo contract đã có |
| [Báo cáo QA](Checkpoint3_Test_Report.md) | Bản 2: G1/G2 + hồi quy trên `158e5da` |
| [Runbook](Checkpoint3_Runbook.md) | Bản 2; Docker CP3 chưa thử lại |
| Video dự phòng | Chưa: chờ luồng CP3 thật |
| Tài khoản demo cục bộ | Chưa: tạo trên project Docker riêng khi demo |
| Commit cuối | Ứng viên: `158e5da` (+ commit tài liệu QA); Hải Anh quyết định ghép |
| Known issues | Mục dưới |

## Known issues hiện tại

1. QA3-04: chưa có bằng chứng Docker cài sạch/restart cho bản CP3, E5 thật, kiểm tay UI (EN, đổi tài khoản, màn hẹp) trên stack và video demo. Chặn việc ghi "đạt G3".
2. QA3-01 (P2): npm 11.21 chặn install script, cần chạy tay; nhóm nên chốt `allowScripts`.
3. Dữ liệu PARTIAL: bộ CP3 là SCENARIO, một review tham chiếu; chưa có quan sát thật và hai nhãn người độc lập. 2 cụm của Hoàng Anh WAITING.
