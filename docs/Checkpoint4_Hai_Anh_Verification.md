# CP4 — Kiểm thử và bàn giao phần Hải Anh

Ngày 11/12/2026. Commit kỹ thuật riêng `9210e3c` từ CP3 foundation `6baeb24`; bản bàn giao `208490c` còn giữ commit API overview của Chúc `bf16b75` (merge đã giải quyết xung đột nhỏ tại `triageFields`, giữ timestamp parser của Chúc và active category validation). Commit tài liệu sau kiểm không đổi runtime. Không ghi đè nhánh thành viên, không sửa main, không reset database nhóm.

| Cổng kiểm | Kết quả / môi trường |
| --- | --- |
| Prisma validate/generate, production build, TypeScript | PASS trên CP4 riêng, bản ghép và bản bàn giao. |
| Migration CP3 → CP4 | PASS: so dữ liệu cũ của 15 bảng trong fixture, gồm report/location, closure participant, feedback, notification và dueAt; thêm các bảng/cột, không đổi dữ liệu cũ. |
| Lệnh deploy thật | PASS: chạy `db:deploy` và seed CP3 trên DB tạm, deploy CP4 2 lần, seed chuẩn và seed CP4 demo 2 lần, `db:verify`. |
| CP4 API | 10 nhóm PASS trên bản riêng và bản ghép. Cờ mở rộng merge và AI multisource được bật trong test. |
| CP3 foundation | 9 nhóm PASS trên schema CP4, gồm gọi classify thật của Thành Lê ở runtime baseline. |
| CP2 hồi quy | workflow PASS; merge 12 nhóm PASS, photo 9 nhóm PASS; 69/69 UI PASS; `test:cp2` trình duyệt thật ba vai PASS. |
| Ghép thử riêng (không publish bản ghép này) | Hải Anh `9210e3c`, Chúc `bf16b75`, Thành Lê `c3e56e8`, Sơn `3a9d1ea`: build/TS PASS, workflow+overview PASS, CP4 10 nhóm PASS, UI 70/70 PASS. Chỉ merge Chúc overview vào nhánh bàn giao; UI preview và AI vẫn là phần của các owner. |

## 10 nhóm CP4

1. Nâng cấp CP3 dữ liệu có thật trong fixture; không làm mất feedback/follow/notification hoặc tự tính lại dueAt. Extension PostgreSQL unaccent/pg_trgm hoạt động.
2. Seed demo chạy lặp, A21/2H có 8 tầng minh họa, tọa độ null, policy provisional; không tạo hồ sơ khảo sát thực.
3. Quản trị catalog: role, UUID/cha-con, unique, expectedVersion, deactivate, geofence tùy cấu hình, race deactivation/create; Report snapshot trước/sau bằng nhau.
4. Quản trị role: manager-only, chặn mất quản lý cuối, kiểm tài khoản xác minh, lịch sử audit, stale version, chặn hạ staff còn việc; race assign/demotion không để role REPORTER giữ việc mở, quyền session đọc lại.
5. Map/list: scope work/related/nearby, filter và tìm không dấu literal, giới hạn vùng/cha-con/time, outdoor pins và không pin, 25/1 phân trang đúng total/group counts, foreign cursor bị chặn. Không lộ ảnh/actor.
6. Merge mở rộng: đích ASSIGNED/IN_PROGRESS giữ assignee/status/hạn; staff chỉ đọc nguồn khi merge hiệu lực; reverse thu hồi quyền; follow giữ đúng anchor; stale token/AI response sau reverse bị chặn.
7. AI v2: source trong vùng với effective target ngoài vùng chỉ gửi nguồn hợp lệ; nhiều nguồn chung Issue dedupe top 5; sai mapping/AI mất vẫn gửi Report. Gọi FastAPI v2 thật commit `c3e56e8` baseline qua HTTP forwarding; không coi smoke là điểm E5.
8. Recurrence: chỉ parent CLOSED và người có quyền, check close event nếu gửi; tạo Report/Issue mới, giữ phiếu cũ và history, không chép kết quả cũ. Phiếu mở, sai user hoặc stale cycle bị từ chối.
9. Schema SLA: một cycle mở, policy/revision/override, notification dedupe theo deadlineRevision; kiểm ràng buộc bằng SQL fixture, chưa làm engine/job của Chúc và không tự đổi `Issue.dueAt`.
10. Hai manager đồng thời đổi vai không loại hết manager đã xác minh.

## Phạm vi nghiệm thu

HA1-HA5 đã triển khai và kiểm backend; HA6 ghép thử phần hiện có, cần QA bản tích hợp cuối sau khi các bạn hoàn tất. CP4 switches mở rộng merge/multisource đang mặc định giữ CP2/single để nhóm bật sau xác nhận policy và nối AI v2. Lịch demo SLA provisional, chưa phải lịch viện. Chúc tiếp tục CP3 feedback/notification và CP4 SLA engine/config/job/search/thống kê; Dương/Sơn cần nối UI mới. Công Thành giữ dữ liệu/đánh giá; chưa có nguồn kiểm chứng sự cố thật hoặc nhãn người độc lập mới. Danh mục GPS/phòng chính thức cần xác minh; geofence chưa có giá trị mặc định. Hoàng Anh cần nghiệm thu chung; supervisor chưa nghiệm thu. Không gọi các file seed/fixture hay test bản ghép này là CP4 toàn nhóm hoàn thành.

Hợp đồng chi tiết: `docs/Checkpoint4_Platform_Contract.md`, đặc biệt mục 6 cho Chúc. Chạy `db:deploy` và `db:generate` với database dev đã cấu hình; không reset. Các ca kiểm ở đây dùng database riêng, Chromium/Chrome, Node 24.20.0, Next 16.4.6/webpack và PostgreSQL. Không tuyên bố đã thử Safari/iOS, máy thứ hai, E5 chất lượng dữ liệu người hoặc triển khai server production.
