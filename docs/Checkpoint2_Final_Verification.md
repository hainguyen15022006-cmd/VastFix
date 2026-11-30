# CP2 — kiểm chứng bản `finircp2`

Ngày 01/12/2026. **Các phần tích hợp kỹ thuật đã chạy đạt; D01 còn chờ đóng góp/nhãn người và chưa có nghiệm thu supervisor.** Nhánh giữ lịch sử của cả 7 thành viên. Hướng dẫn chạy, tài khoản và demo: [bàn giao](Checkpoint2_Final_Handoff.md).

## Bản đã ghép

| Nguồn | Commit |
| --- | --- |
| Hải Anh — storage/merge | `80fbe7b` |
| Chúc — workflow | `11809a6` |
| Dương — reporter/staff/my-reports | `e8c4048` |
| Sơn — manager UI | `6576c42` |
| Thành Lê — AI | `7e3dbc5` |
| Công Thành — data/pilot workflow | `1c421ab` |
| Hoàng Anh — QA | `a438978` |

Các sửa tiếp trên nhánh: giữ vị trí phòng/thiết bị trong DTO/UI; upload mất assignment 404 xóa nội dung; manager đọc nguồn mất quyền cũng xóa nội dung; lịch sử có tên actor; kiểm đủ mọi cặp nhãn và khớp nhãn cuối; pipeline packets → raw/adjudication → bản chốt → evaluator; cấp STAFF dev có audit; dọn draft an toàn; Mailpit nội bộ chạy được cùng Next production mà SMTP ngoài vẫn yêu cầu TLS.

## Kết quả

| Kiểm tra | Kết quả / phạm vi |
| --- | --- |
| Production build + TypeScript | PASS |
| SMTP configuration | 4/4 PASS: TLS mặc định production; plaintext chỉ explicit Mailpit nội bộ; chặn external/credentials với flag local |
| UI regression | 69/69 PASS trong một lượt Chrome trên build cuối; gồm fixture và route tests, không tự coi là 69 luồng DB thật |
| Workflow API | PASS auth, trạng thái, ảnh bắt buộc, quyền, event/version, phân trang |
| Photo API | 9/9 nhóm PASS; tệp thật, quyền, liên kết nguyên tử, hồi quy gộp/hủy và phân công lại |
| Merge API | 12/12 nhóm PASS; Report không đổi; chuỗi/vòng bị chặn; cạnh tranh merge/reverse/review/assign/close chỉ một giao dịch thành công |
| Reporter regression | 7/7 nhóm PASS; auth/DB thật, AI fixture |
| AI unit | 18/18 PASS |
| Evaluation/pilot tooling | 38/38 PASS; fixture unit trong bộ nhớ không được ghi thành nhãn người |
| E5 + web/auth/DB/API thật | 12/12 nhóm PASS, E5 trong Docker; proxy ghi candidates để kiểm CLOSED/merged/reverse và fallback 503/timeout |
| `npm run test:cp2` mặc định | 9 nhóm PASS; ba vai thao tác qua Chrome, PostgreSQL tạm, real session; kiểm operator/cleanup; AI tắt có chủ đích |
| Docker demo lần 1 và 2 | Mỗi lượt 10 nhóm PASS, ba UI thật, email thật vào Mailpit, E5 thật, restart web và AI-off; có video |
| Docker lượt cuối | 11 nhóm PASS; thêm hai tab quản lý đóng cùng phiếu và **dừng/bật toàn bộ stack** giữ DB/session/byte ảnh |
| CP1 → CP2 migration | PASS; baseline 4 migrations/seed CP1, sau đó photo migration; checksum tất cả bản ghi cũ trong 9 bảng giữ nguyên |
| D01: pilot người | **WAITING** — 0 cụm, 0 mô tả, 0 nhãn người; metrics pilot null/NOT_RUN |

Môi trường: macOS arm64, Node 24.20.0, Chrome; PostgreSQL 17 tạm; stack Linux Docker (Next production, PostgreSQL 17, Mailpit, Python 3.13/E5 ONNX CPU). AI/data unit local dùng Python 3.12.14; runtime Docker dùng dependencies đã ghim. Chưa chạy nhánh cuối trên Safari/iOS/điện thoại thật, máy Windows vật lý thứ hai hoặc tải lớn. Môi trường Linux sạch là kiểm môi trường bổ sung, không giả thành máy vật lý thứ hai.

## Gate CP2

W01–W08: Report có ảnh → triage/assign → staff start/progress/materials/submit → return → submit lần hai → close → reopen đã được tái lập; STAFF B/REPORTER bị chặn đúng quyền. Giữ mô tả/ảnh gốc, ghi chú có dấu/xuống dòng, hai lượt minh chứng và actor/time.

W09: API cạnh tranh đã chạy; hai tab Chrome manager cùng giữ version cũ: tab đầu đóng thành công, tab sau 409 và reload, chỉ một ISSUE_CLOSED. [Ảnh](evidence/cp2-final-2026-12-01/manager-stale-close.png).

W10–W12: mất quyền sau mutation/upload/reload xóa nội dung; stale version khóa ghi đến reload; lọc/phân trang/lỗi retry và vi/en/mobile có test. Giao diện không tự xóa byte ảnh đã tải khi không có request mới; server kiểm quyền mỗi lần đọc. Không tuyên bố live revocation ngoài các request được kiểm.

M01–M05: gộp hình sao một tầng, original Report/ảnh không đổi; reverse theo mergeId kể cả đích đóng; nguồn reviewRequired đến khi manager rà; không sao chép kết quả đóng của đích sang nguồn; quyền ảnh/candidates tính lại. UI manager gộp → hủy → rà đã chạy trên DB thật.

P01–P03: JPEG/PNG/WebP, signature/decode/size/owner/quota, ảnh đã nộp bất biến; toàn stack stop/up không xóa volume; đọc lại cùng bytes và session. Lệnh dọn draft chỉ chọn ảnh chưa gắn Report/submission quá 7 ngày, dry-run mặc định; test chứng minh không xóa ảnh gốc.

A01/A02: E5 thật báo đúng model, candidates đóng/nguồn gộp bị loại, nguồn đảo hợp lệ xuất hiện lại; web vẫn tạo Report khi AI lỗi/timeout/dừng. Model mặc định của bản local là baseline, E5 bật bằng overlay; không trả baseline nhưng gắn nhãn E5.

I01: DB mới của các suite và DB CP1 nâng cấp trong project Docker riêng đều đạt. Không chạy migration/reset trên DB đang làm việc của nhóm trong tác vụ này.

D01 chưa đạt vì nhóm xác nhận chưa có dữ liệu/nhãn người. [Biểu mẫu 7 người](../evaluation/duplicate-detection/checkpoint2/forms/index.csv) và [quy trình hoàn tất](../evaluation/duplicate-detection/checkpoint2/FINISH_PILOT.md) đã sẵn sàng. Không biến việc thiếu cặp/case thành READY; không tự tạo tên người đọc hoặc timestamp.

## AI/data và giới hạn kết luận

Kết quả [so sánh fixture](../evaluation/duplicate-detection/checkpoint2/results/final-baseline-e5-fixture.json): 41 mô tả tổng hợp CP1, 22 ca (14 AI_REVIEWED, 8 UNCERTAIN), 0 HUMAN_REVIEWED; 9 query dương đủ điều kiện. Baseline và E5 cùng Recall@3/@5 = 1, MRR = 0.889. Đây là bộ nhỏ phục vụ thăm dò, không phải độ chính xác ngoài thực địa/holdout người. Threshold 0.35 chưa được tune trên pilot độc lập.

Evaluator pilot giữ split theo cụm, loại uncertainty đúng, kiểm raw labels trước đo; sample nhỏ có cảnh báo, không tính query dương mất positive thành âm. Lệnh mặc định hiện trả NOT_RUN và metrics null, đúng trạng thái nhóm.

## Bằng chứng để review

- [Manifest/checks/source hashes](evidence/cp2-final-2026-12-01/verification.json), [migration upgrade](evidence/cp2-final-2026-12-01/migration-upgrade.json), [Docker cuối](evidence/cp2-final-2026-12-01/docker-final.json), [E5 integration](evidence/cp2-final-2026-12-01/ai-integration.json).
- [STAFF mobile sau trả lại](evidence/cp2-final-2026-12-01/staff-returned-mobile.png), [REPORTER CLOSED](evidence/cp2-final-2026-12-01/reporter-closed-desktop.png), [vị trí chi tiết](evidence/cp2-final-2026-12-01/staff-precise-location.png), [mất quyền khi upload](evidence/cp2-final-2026-12-01/staff-cleared-after-upload-404.png).
- Video UI thật, synthetic demo: [REPORTER](evidence/cp2-final-2026-12-01/reporter.webm), [STAFF](evidence/cp2-final-2026-12-01/staff.webm), [MANAGER](evidence/cp2-final-2026-12-01/manager.webm). Không có mật khẩu/session/DB dump/trace trong gói public này.

Supervisor vẫn cần xem demo và phản hồi; các kết quả kỹ thuật không thay cho nghiệm thu của thầy.
