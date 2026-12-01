> Bàn giao cá nhân tại thời điểm nộp; trạng thái tích hợp hiện tại và phần đã sửa nằm trong [finircp2](Checkpoint2_Final_Handoff.md) và [kết quả cuối](Checkpoint2_Final_Verification.md). Các câu “chưa push/chưa ghép” bên dưới là lịch sử.

# Dương CP2 - kiểm chứng sau khi cập nhật GitHub

Ngày 30/11/2026, Asia/Saigon. Thay thế báo cáo cũ chỉ có fixture và thiếu backend. Nhánh local feat/duong-reporter-frontend, nền merge c42b523. Không dùng kết quả QA của người khác như kết quả tự chạy.

## Remote đã kiểm bằng git fetch origin

| Thành viên / nhánh | Commit remote | Kết quả kiểm tra |
| --- | --- | --- |
| Chúc - feat/cp2-workflow-api | [11809a6](https://github.com/hainguyen15022006-cmd/VastFix/commit/11809a6) | Staff list/detail/start/progress/submit, manager workflow đã có |
| Hải Anh - feat/cp2-photo-storage | [80fbe7b](https://github.com/hainguyen15022006-cmd/VastFix/commit/80fbe7b) | Upload/read/delete draft, photoIds, merge/reverse/review đã có |
| Sơn - feat/cp2-manager-workflow-ui | [6576c42](https://github.com/hainguyen15022006-cmd/VastFix/commit/6576c42) | Manager UI mới nhất, chứa backend trên; đã merge vào local |
| Hoàng Anh - test/cp2-integration-qa | [a438978](https://github.com/hainguyen15022006-cmd/VastFix/commit/a438978) | Có QA/runbook/demo và bằng chứng Docker; đã đọc, không ghi đè UI Sơn mới bằng nhánh QA cũ hơn |
| Thành Lê - feat/cp2-ai-runtime | [7e3dbc5](https://github.com/hainguyen15022006-cmd/VastFix/commit/7e3dbc5) | Có runtime CP2; nhánh riêng, chưa ghép trong tác vụ frontend này |
| Công Thành - feat/cp2-evaluation-pilot | [1c421ab](https://github.com/hainguyen15022006-cmd/VastFix/commit/1c421ab) | Có pilot/labeling workflow; chưa xác nhận nhãn con người hoặc ghép vào nhánh Dương |

Remote main còn ở 6e33c1b. Có code trên nhánh không đồng nghĩa đã merge main hoặc được supervisor nghiệm thu.

## Kết quả tự chạy trên máy này

Windows, Node 24.21.0, Next 16.4.6, Chrome, PostgreSQL 17 riêng.

| Kiểm tra | Kết quả |
| --- | --- |
| npm run typecheck | PASS trên code cuối |
| npm run build | PASS trên code cuối, routes CP2 đầy đủ; upload bật mặc định |
| npm run test:ui (67 ca) | 66 PASS; 1 ca manager reverse bị race trong test. Đã sửa expect thành expect.poll, chạy lại ca đó PASS. Không còn ca thất bại chưa xử lý. Đây là 67 ca được xác minh qua lượt đầy đủ + lượt chạy lại, không phải một lượt 67/67. |
| node scripts/check-duong-cp2.mjs | **PASS 5 nhóm, DB/API/ảnh thật**; kết quả JSON đính kèm |
| git diff --check | PASS |

Các ca CP2 fixture kiểm payload theo contract thật, upload retry/delete draft, lỗi quyền, version, merged/reviewRequired, mobile, giữ bản nháp, không tái dùng ảnh đã submit khi mất response. Test manager reverse trước đây assert biến sent ngay sau click trong khi handler còn đọc detail; chờ điều kiện bằng expect.poll giải quyết race, không sửa backend để làm test qua.

## Luồng tích hợp thật đã đạt

1. REPORTER gửi form có upload PNG qua backend storage thật; mở my-reports/detail, đọc ảnh. Người báo khác nhận 404 khi đoán Report ID hoặc Photo ID; danh sách chỉ có dữ liệu của mình; không phiên 401.
2. MANAGER triage/assign qua API thật. STAFF B bị 404 với việc STAFF A; REPORTER không mở được staff API. STAFF A dùng UI bắt đầu, lưu progress/vật tư, reload kiểm DB giữ nội dung có dấu/xuống dòng.
3. STAFF upload WORK_EVIDENCE và nộp qua UI; manager trả lại qua API. UI hiện reason/ảnh cũ; nộp lần hai tạo 2 event và 2 ảnh evidence, manager close. UI khóa sau đóng.
4. REPORTER nhìn thấy CLOSED, ảnh gốc/description không đổi, evidence được đọc theo quyền; JSON không lộ staff ID hoặc ghi chú nội bộ. Manager reopen thu hồi quyền staff cũ với detail và ảnh, UI xóa nội dung.
5. Gộp/hủy gộp qua API thật: my-reports chỉ hiện nguyên văn nguồn của mình, không lộ description đích của người khác; reverse cập nhật merged/reviewRequired. Tạo thêm dữ liệu qua API, list 25 mục và trang sau có đủ 27 Report của chủ sở hữu, không trùng và không lẫn Report khác. Query status sai bị 400.

Tài khoản được seed đã xác minh trong DB thử, sau đó đăng nhập qua Better Auth thật; không dùng demo-session bypass. Không phải test email verification. Reporter/staff thao tác bằng Chrome; manager điều khiển qua API, không tuyên bố demo đủ ba UI. Ảnh là byte PNG synthetic màu xanh, không phải bằng chứng sửa thiết bị. AI tắt trong integration để kiểm report không bị chặn.

## Bằng chứng

- [results.json](evidence/cp2-duong-2026-11-30/real/results.json): 5 nhóm PASS, timestamp, scope.
- [staff-returned-mobile.png](evidence/cp2-duong-2026-11-30/real/staff-returned-mobile.png): STAFF thật sau trả lại, viewport 390px, không tràn ngang.
- [reporter-closed-desktop.png](evidence/cp2-duong-2026-11-30/real/reporter-closed-desktop.png): REPORTER thật xem kết quả đóng và ảnh.

Ảnh cũ có hậu tố fixture ở thư mục cha vẫn chỉ là kiểm thử mô phỏng. Không dùng chúng làm bằng chứng DB thật.

## Còn giới hạn

- Chưa push/PR, chưa merge main, chưa có người nhận nhóm xác nhận. API my-reports mới cần Chúc/Hải Anh review.
- Chưa chạy Docker restart/volume, máy thứ hai, Safari hoặc điện thoại thật, tải lớn, toàn bộ suite backend merge/photo của nhóm. Không suy ra các kiểm tra này từ 5 nhóm integration.
- Script reporter-flow cũ từng lỗi khởi chạy; không coi đã sửa hoặc chạy lại script đó. Script mới dùng cluster/cổng riêng và đã chạy được PostgreSQL thật.
- Ảnh đang hiển thị không tự thu hồi khỏi bộ nhớ khi vai đổi ở tab khác; server kiểm quyền từng request. 401/403/404 từ thao tác/reload xóa dữ liệu chi tiết.
- Video demo, contribution dữ liệu thực và nhãn độc lập vẫn cần Dương/nhóm thực hiện. Bản synthetic được gắn nhãn nguồn rõ.

Xem Handoff để chạy lại và Contract để review API.
