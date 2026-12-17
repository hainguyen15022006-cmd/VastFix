# Bàn giao backend của Chúc cho CP3 và chuẩn bị CP4

## CP3 — API tổng quan (3-C6)

`GET /api/manager/overview` yêu cầu phiên MANAGER. API trả sáu trạng thái, kể cả trạng thái có 0 phiếu. Các phiếu đang là nguồn gộp không tham gia số đếm. Sau hủy gộp, phiếu nguồn được đếm lại như một phiếu độc lập.

```json
{
  "asOf": "2026-12-10T03:00:00.000Z",
  "total": 11,
  "byStatus": {
    "SUBMITTED": 4,
    "TRIAGED": 2,
    "ASSIGNED": 0,
    "IN_PROGRESS": 3,
    "AWAITING_REVIEW": 1,
    "CLOSED": 1
  },
  "overdueCount": 2,
  "requestId": "56ba63aa-4bea-4650-a764-ff1402cdf210"
}
```

- Quá hạn khi phiếu chưa đóng và `dueAt < asOf`. CP3 dùng hạn do quản lý nhập. Phiếu chưa có hạn và phiếu đúng tại thời điểm đến hạn không tính là quá hạn.
- `status` nhận mã trạng thái hoặc `all`. Overview mặc định lấy tất cả. Danh sách quản lý mặc định lấy `SUBMITTED` như CP2. `overdue=true` chỉ lấy phiếu quá hạn. Nếu truyền `asOf`, dùng ISO 8601 có múi giờ. API dùng đồng hồ máy chủ khi không truyền.
- Để xem danh sách tương ứng với ô quá hạn, gọi `GET /api/manager/issues?status=all&overdue=true&asOf=<asOf từ overview>`. Dùng cùng bộ lọc và cùng `asOf` khi chuyển trang. `asOf` cố định ngưỡng kiểm tra hạn. Các lần gọi vẫn đọc trạng thái hiện tại.
- Thiếu phiên trả `401`, sai vai trả `403`, giá trị lọc không hợp lệ trả `400 BAD_REQUEST`.

Chạy `npm run build` rồi `npm run test:workflow`. Bài test dùng PostgreSQL riêng và kiểm tra quyền, biên đúng hạn, phiếu đã đóng, số liệu khớp danh sách và ảnh hưởng của gộp/hủy gộp.

### Nối vào giao diện tổng quan của Sơn

- Đọc `GET /api/manager/overview` bằng phiên quản lý. Ánh xạ `byStatus` từ API sang `snapshot.counts` của `Cp3Overview`, giữ `asOf` và `overdueCount`. Khi `total=0`, dùng trạng thái rỗng của component.
- Ô quá hạn trỏ đến `/manager/issues?status=all&overdue=true&asOf=<mốc từ API>`. Màn danh sách chuyển cả ba tham số xuống API khi tải trang đầu và các trang tiếp theo. URL của ô trạng thái chỉ cần `status=<mã trạng thái>`.
- Khi phiên hết hạn hoặc mất quyền, bỏ snapshot cũ. Khi tải lại, lấy snapshot mới và dùng `asOf` mới cho liên kết quá hạn.

## CP3 — Thông báo và phản hồi (3-C1 đến 3-C5)

Backend dùng schema và quy tắc closure snapshot của [Hải Anh](Checkpoint3_Foundation_Contract.md). Khi status đổi, thông báo được ghi trong cùng transaction với IssueEvent. Người vừa báo vừa theo dõi nhận một thông báo trạng thái cho event. Lần phản hồi chưa hài lòng thông báo cho các quản lý đã xác minh vì hệ thống hiện dùng hàng đợi quản lý chung.

| API | Hợp đồng |
|---|---|
| `GET /api/my/notifications?cursor=<cursor>` | `{ items, unreadCount, nextCursor, requestId }`. Mỗi mục có `id, issueId, type, payload, createdAt, readAt`. Danh sách và số chưa đọc chỉ thuộc người đang đăng nhập. |
| `PATCH /api/my/notifications/:id/read` | Không cần body. Trả `{ id, readAt, requestId }`. Gọi lại giữ nguyên thời điểm đã đọc. |
| `POST /api/issues/:id/outcome-feedback` | `id` là Issue hiệu lực. Body `{ closeEventId, outcome, note? }` với `SATISFIED` hoặc `UNSATISFACTORY`. Chưa hài lòng cần lý do. Trả `{ item, requestId }` với 201 khi tạo, 200 khi lặp nguyên nội dung của lần đóng hiện tại. |
| `GET /api/issues/:id/outcome-feedback?closeEventId=<UUID>` | Trả phản hồi đã gửi của chính người dùng cho đúng Issue và lần đóng, kể cả sau khi phiếu đã mở lại. |
| `GET /api/manager/outcome-feedback?reviewed=false&cursor=<cursor>` | `{ items, nextCursor, requestId }`. `reviewed=true` xem đã ghi nhận. Bỏ filter để xem tất cả. |
| `GET /api/manager/outcome-feedback/:id` | `{ item, requestId }`. Chi tiết gồm `issueId, closeEventId, closedAt, outcome, note, createdAt, reviewedAt, reviewedByUserId, reviewNote`. |
| `PATCH /api/manager/outcome-feedback/:id/review` | Body `{ reviewNote }`. Trả `{ item, requestId }`. Lặp lại cùng quản lý và ghi chú giữ ngày ghi nhận. Quyết định mở lại dùng endpoint workflow CP2. |

Các payload cho chuông:

- `ISSUE_ASSIGNED` có `payload.issueId` để mở màn công việc nhân viên.
- `ISSUE_STATUS_CHANGED` có `payload.anchorIssueId` và `payload.status`. Nếu người nhận sở hữu Report, có thêm `payload.reportId` của chính người đó. Màn đích kiểm quyền lại theo trạng thái gộp/hủy gộp hiện hành.
- `OUTCOME_FEEDBACK_UNSATISFACTORY` có `payload.feedbackId` để mở phản hồi trong màn quản lý. Nội dung ghi chú lấy từ API quản lý.

Thiếu phiên trả 401. Sai vai quản lý hoặc origin trả 403. Thông báo người khác, phản hồi của người khác hoặc thiếu quyền ở lần đóng trả 404. Cùng lần đóng nhưng đổi nội dung, gửi vào lần đóng đã cũ hoặc review xung đột trả 409. Phiếu đóng trước CP3 chưa có snapshot phản hồi. `npm run test:cp3-foundation` kiểm API thật và các ca nâng cấp, gộp/hủy gộp, mở lại.

## CP4 — Tìm kiếm, thống kê và SLA

- `GET /api/manager/issues`, `GET /api/manager/overview`, `GET /api/manager/metrics` và `GET /api/issue-map` chia sẻ bộ lọc: `scope, status, priority, categoryCode, buildingId, floorId, areaId, kind, bounds, outdoorDetail, q, from, to, overdue, asOf`. `q` tìm văn bản không dấu trong mô tả/vị trí. `from/to` lọc `createdAt` theo khoảng [from, to). Queue mặc định `SUBMITTED` theo CP2. Truyền `status=all` rõ ràng khi so với bản đồ/overview toàn bộ. Khi phân trang, gửi lại cùng bộ lọc và `asOf`.
- `GET /api/manager/metrics` trả `total, byStatus, overdueCount, byCategory, byBuilding, withoutBuilding, recurrenceCount, scope, asOf, requestId`. Chỉ đếm Issue hiệu lực. Nhóm loại lấy loại đã xác nhận, sau đó lấy loại đề xuất nếu chưa xác nhận. Nhóm tòa lấy vị trí Report gốc của Issue hiệu lực. `recurrenceCount` đếm phiếu hiệu lực có liên kết sự cố cũ qua `recurrenceOfIssueId`.
- `GET /api/manager/sla/policy` trả phiên bản mới nhất hoặc `policy: null`. `POST` nhận `expectedRevision, timeZone, p0Minutes, p1Minutes, p2Minutes, nearDueMinutes, calendar, reason`. Dùng `expectedRevision: 0` cho bản đầu tiên. API tạo một revision mới ở chế độ `provisional`; lịch mẫu dùng `Asia/Ho_Chi_Minh`. Lịch nhận ngày ISO 1–7, các khung trong ngày, ngày nghỉ và ngoại lệ. Ngoại lệ được ưu tiên hơn mặc định và ngày nghỉ. Ngoại lệ có danh sách khung rỗng là ngày nghỉ.
- `POST /api/manager/sla/preview` nhận `{ startedAt, priority, policyRevision? }`, trả thời hạn UTC, revision, múi giờ và `provisional`. Bỏ revision để xem theo bản mới nhất. Xem trước không sửa hạn của phiếu.
- Khi bật `VASTFIX_CP4_SLA=1` và đã lưu lịch, `triage` và `review-after-unmerge` có thể bỏ `dueAt` để máy tính tự đặt hạn. Nếu gửi `dueAt` trong chế độ SLA thì cần `overrideReason`. Phân công và bắt đầu xử lý giữ mốc chu kỳ. Đóng kết thúc chu kỳ, mở lại bắt đầu chu kỳ với phiên bản lịch mới nhất. Gộp dừng chu kỳ nguồn, hủy gộp chờ quản lý rà và xác nhận trước khi đặt hạn mới.
- `POST /api/manager/issues/:id/priority` nhận `{ expectedVersion, priority, reason }` và tính lại từ mốc của chu kỳ hiện tại theo lịch đã ghim. `POST /api/manager/issues/:id/override-deadline` nhận `{ expectedVersion, dueAt, reason }`. Chi tiết quản lý trả lịch sử chu kỳ và các phiên bản hạn. Các phiếu cũ giữ hạn đã lưu khi nâng cấp.
- `processing` trong metrics trả `completedCycles` và `averageMinutes`. Mẫu số là các chu kỳ SLA của phiếu thỏa bộ lọc, có lần đóng tương ứng trước hoặc tại `asOf`. Trị số đo phút thực tế từ bắt đầu đến đóng. Chu kỳ ngừng do gộp không được tính vào mẫu số.
- `npm run sla:reminders -- --once` quét một lượt. `--watch` chạy lặp, mặc định mỗi 60 giây theo `VASTFIX_SLA_POLL_SECONDS`. Chuông nhận thông báo cho quản lý và nhân viên đang được giao. Phiếu đã đóng, nguồn gộp và nguồn chờ rà sau hủy gộp được bỏ qua. Khóa phiếu và chỉ mục duy nhất ngăn hai lượt quét gửi trùng cho cùng người, phiên bản hạn và loại nhắc.
- Màn `/vi/manager/sla` quản lý lịch và xem trước, `/vi/manager/map` dùng cùng bộ lọc cho thống kê và hàng đợi, `/vi/manager/catalog` và `/vi/manager/users` quản trị danh mục/vai trò. Sửa hạn theo phiếu ở thẻ Xử lý.

### Chạy thử tích hợp

Chạy `npm run demo:env`, rồi trên macOS/Linux dùng `VASTFIX_CP4_SLA=1 VASTFIX_DUPLICATE_MODE=multisource docker compose --profile sla up -d --build --wait`. Lưu lịch từ màn quản lý hoặc chạy `docker compose exec web npm run db:seed:cp4-demo` trên cơ sở dữ liệu demo để dùng lịch minh họa. Nhóm và giảng viên xác nhận lịch chính thức trước khi dùng vận hành. Chạy `npm run build` và `npm run test:cp4-platform -- --sla --manager-browser` với Chrome để kiểm quy trình trên cơ sở dữ liệu thử tách biệt.

## CP4 — Ca kiểm SLA để Hải Anh và QA đối chiếu

Ví dụ dưới đây dùng lịch minh họa của tài liệu phân công. Các giờ địa phương là UTC+07:00. Giả định ca T2–T6 từ 08:00–12:00 và 13:00–17:00, P0 cộng 4 giờ liên tục, P1 cộng 480 phút làm việc, P2 cộng 1.440 phút làm việc. Các ca độc lập. Cần nhóm xác nhận lịch và chính sách trước khi dùng để tính hạn trên web.

| Ca | Đầu vào | Hạn dự kiến |
|---|---|---|
| Trong giờ | P1 bắt đầu T2 14/12/2026 lúc 08:00 | T2 14/12 lúc 17:00 |
| Qua trưa | P1 bắt đầu T2 14/12 lúc 11:00 | T3 15/12 lúc 11:00 |
| Cuối ngày | P2 bắt đầu T2 14/12 lúc 16:00 | T5 17/12 lúc 16:00 |
| Qua cuối tuần | P1 bắt đầu T6 18/12 lúc 16:00 | T2 21/12 lúc 16:00 |
| Ngày nghỉ giả lập | Ca trước, thêm ngày nghỉ T2 21/12 | T3 22/12 lúc 16:00 |
| P0 | T6 18/12 lúc 16:00 | T6 18/12 lúc 20:00 |
| Đổi ưu tiên | Chu kỳ bắt đầu T2 14/12 lúc 14:00 với P1. Đổi thành P2 vào T3 15/12 lúc 09:00 | T5 17/12 lúc 14:00, tính từ đầu chu kỳ |
| Mở lại | Chu kỳ mới P1 bắt đầu T5 17/12 lúc 10:00 | T6 18/12 lúc 10:00, giữ hạn của chu kỳ cũ trong lịch sử |
