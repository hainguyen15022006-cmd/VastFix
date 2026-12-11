# CP3 — Nền tảng Hải Anh: schema, quyền, follow và phân loại

Phương án triển khai của phần Hải Anh, ngày 11/12/2026. Nền `057ca4f`, nhánh `feat/cp3-follow-foundation`. Đây là phụ lục bổ sung API v1/CP2, không xác nhận các thành viên hoặc supervisor đã nghiệm thu. Chúc vẫn sở hữu feedback, notification và overview; Dương/Sơn nối UI, Thành Lê sở hữu FastAPI. Các endpoint mới của Chúc bên dưới là **hợp đồng bàn giao đề xuất**, chưa có handler trong nhánh này. Nội dung schema bên dưới đã triển khai thật.

## 1. Quyết định để làm song song

- Follow gắn với Issue gốc và không tạo Report hoặc Issue. Gộp một tầng CP2 giữ nguyên. `issueId` là anchor còn `effectiveIssueId` là phiếu đang xử lý; reverse không dời/xóa follow. Mỗi user có tối đa một follow trên mỗi anchor. Danh sách theo dõi giữ mỗi anchor một dòng (có thể hai anchor cùng đích để bỏ theo dõi đúng quan hệ). Notification phải dedupe theo user/event, không nhân đôi vì các anchor.
- Cả ba vai có quyền báo/follow cơ bản như v1. Manager xem summary toàn bộ; STAFF xem summary công việc hiện được giao, ngoài ra chỉ summary theo quan hệ như reporter. Không suy quyền chỉ từ UUID. Theo dõi mới một phiếu chưa có quan hệ chỉ được từ gợi ý server vừa trả hoặc quan hệ đã có. Không cho tạo follow mới khi phiếu hiệu lực CLOSED. Đã follow thì POST lặp trả trạng thái hiện hành; DELETE lặp an toàn.
- Gợi ý CP2 giữ trường cũ và bổ sung `following`, `followToken` (HMAC, 15 phút, gắn user + Issue, không gửi lên URL, không log). Token không tự cấp quyền đọc summary/ảnh. Khi đã gộp thành nguồn sau gợi ý, token không đủ để theo dõi nguồn đã thay đổi; UI tải lại gợi ý khi 409. Nếu token hết hạn/không đúng, 404 và tải lại gợi ý. Người theo dõi chỉ được summary an toàn; không trả ảnh, danh tính, lịch sử nội bộ, vật tư, assignee riêng của người khác.
- Khi đóng, lưu `currentCloseEventId` và snapshot **một danh sách user, mỗi user cùng các anchor làm phát sinh quyền**: người tạo Report gốc của đích và các nguồn đang gộp, người đang follow những anchor đó. Không cấp quyền chỉ vì là STAFF/MANAGER. Một người một phản hồi/lần đóng. Mở lại xóa con trỏ hiện tại, giữ snapshot và feedback cũ; đóng lần sau có ID mới. Không tự tạo lại snapshot cho phiếu đã đóng trước CP3.
- Bỏ follow sau close không xóa quyền đối với lần đóng đã chụp (chỉ được summary vòng đóng đó); không nhận status update vòng sau nếu không còn quan hệ. Reverse làm mất quyền gửi feedback mới cho đích nếu user chỉ có anchor nguồn đã tách; feedback đã lưu giữ để audit. Không chép kết quả sửa của đích sang nguồn.
- Outcome `SATISFIED` hoặc `UNSATISFACTORY`, chưa đạt cần note; không tự reopen. Manager review ghi reviewer/thời gian/lý do xử lý, nếu mở lại gọi endpoint CP2 với reason/version. Feedback, read và follow không thêm IssueEvent làm đổi version workflow.
- CP3 vẫn dùng dueAt nhập tay. Lịch SLA O9, job, phạm vi tìm kiếm/map mở rộng dành cho CP4. Giữ quyền ảnh CP2, không tự cấp thêm do follow.
- Seed phát triển thêm mã `HVAC`, `CIVIL`, giữ `ELECTRICAL`, `PLUMBING`; tương thích các mã trong dataset CP3 Công Thành hiện có. Đây là danh mục demo đề xuất, chưa chốt taxonomy cuối với nhóm, không sửa/xóa loại cũ. Chưa thêm dữ liệu phòng/tòa giả thành khảo sát thật.

## 2. Migration và cấu trúc cho Chúc

Migration `20261211000000_cp3_foundation`; không DROP/DELETE dữ liệu. `Issue.currentCloseEventId` nullable/unique FK tới sự kiện hiện tại; chỉ set ở CLOSED, clear khi reopen. Bốn bảng:

| Model | Field chính / ràng buộc |
| --- | --- |
| IssueFollow | id, userId, issueId, createdAt; UNIQUE(userId, issueId); index theo user/thời gian và issueId. |
| ClosureParticipant | PK(closeEventId,userId), anchorIssueIds UUID[] không rỗng; FK User/IssueEvent; snapshot không chỉnh về sau. |
| OutcomeFeedback | id, closeEventId, userId, outcome, note, createdAt, reviewedAt, reviewedByUserId, reviewNote; FK kép tới ClosureParticipant; UNIQUE(closeEventId,userId); reason bắt buộc khi chưa đạt; review phải có actor và timestamp cùng nhau. |
| Notification | id, recipientUserId, issueId, type, issueEventId?, feedbackId?, payload JSON object, createdAt, readAt?; chính xác một nguồn event hoặc feedback theo type; unique recipient/event/type và recipient/feedback/type. |

`NotificationType`: ISSUE_ASSIGNED, ISSUE_STATUS_CHANGED, OUTCOME_FEEDBACK_UNSATISFACTORY. Với phản hồi dùng `feedbackId`, không tạo IssueEvent chỉ để có khóa dedupe. `readAt=null` là chưa đọc. Tất cả thời điểm lưu UTC. FK chống xóa lịch sử. Quan hệ anchor array có nguồn server; không nhận từ body, không sửa snapshot sau capture.

## 3. API đã triển khai — Dương có thể nối

Tất cả dùng phiên hiện có; cache no-store, requestId, trả JSON camelCase. Mutations kiểm Origin/Fetch-Site. Các lỗi chung: 401 thiếu phiên; 403 email/quyền origin; 404 ngoài phạm vi/ID hoặc token không hợp lệ; 409 `FOLLOW_CONFLICT` khi trạng thái/đồ thị/concurrency thay đổi; 400 body/foreign cursor; 422 mô tả sai. Khi 409 tải lại, không tự replay mutation.

### 3.1. Gợi ý trùng (endpoint hiện có)

`POST /api/duplicate-suggestions` giữ body v1. Mỗi suggestion trả thêm:

```json
{"issueId":"<UUID>","reportId":"<UUID>","summary":"Đèn hành lang không sáng","following":false,"followToken":"<opaque token>","locationLabel":"A1 · Tầng 2","score":0.83,"reasonCodes":["SAME_AREA"],"createdAt":"2026-12-11T10:00:00Z"}
```

FE giữ token theo đúng gợi ý/phiên, clear khi đổi tài khoản hoặc input gợi ý. Nếu muốn follow, gọi endpoint sau và không submit `/api/reports`. Trường `following` chỉ là quan hệ trực tiếp với anchor suggestion; một quan hệ nguồn khác cùng đích không đồng nghĩa đã follow anchor này.

### 3.2. Follow

`POST /api/issues/:id/follow` với `{"followToken":"<token>"}`. Với quan hệ đã có (own reporter, follow trong group, manager hoặc assigned staff) có thể gửi `{}`. Kết quả HTTP 200 `{issueId,following:true,item,requestId}`. POST lặp không thêm dòng. Nếu thao tác đồng thời, một kết quả có thể 409; reload. `DELETE /api/issues/:id/follow` không body, trả 200 `{issueId,following:false,requestId}` cho cả không tồn tại/đã bỏ; không tiết lộ sự tồn tại qua DELETE.

### 3.3. Summary và danh sách đang theo dõi

`GET /api/issues/:id/summary?locale=vi` trả `{item,requestId}`. `GET /api/my/followed-issues?locale=vi&cursor=<nextCursor>` trả `{items,nextCursor,requestId}`; 25 dòng/trang, cursor theo follow row của chính user, không theo Issue ID. Cursor đã xóa hoặc user khác trả 400; FE refresh trang đầu. Không truyền userId; không lấy data người khác.

Item mẫu (các ID minh họa):

```json
{
  "issueId":"11111111-1111-4111-8111-111111111111",
  "effectiveIssueId":"22222222-2222-4222-8222-222222222222",
  "merged":true,"status":"CLOSED","summary":"Bóng đèn H2-03 bị tắt",
  "locationLabel":"A1 · Tầng 2 · Hành lang giữa","categoryCode":"ELECTRICAL",
  "createdAt":"2026-12-11T08:00:00Z","updatedAt":"2026-12-11T09:00:00Z",
  "dueAt":"2026-12-11T12:00:00Z","closedAt":"2026-12-11T09:00:00Z",
  "following":true,"reviewRequired":false,
  "closeEventId":"33333333-3333-4333-8333-333333333333",
  "canGiveFeedback":true,"hasFeedback":false
}
```

Danh sách còn có `followedAt`. Summary dùng mô tả/vị trí anchor, trạng thái/hạn/loại của phiếu hiệu lực. `closeEventId` chỉ trả nếu user đủ quyền; `canGiveFeedback` false khi đã feedback hoặc không đúng vòng. `GET /api/my/reports/:reportId` detail bổ sung `issueId,effectiveIssueId,closeEventId,canGiveFeedback,hasFeedback`; không thay trường cũ. FE gửi feedback bằng **effectiveIssueId và closeEventId** qua API Chúc sau khi nối, còn bỏ follow bằng **issueId gốc**.

### 3.4. Phân loại

`POST /api/category-suggestions` body chỉ `{"description":"Đèn không sáng"}` (1-5000 ký tự). Backend lấy danh mục DB, không nhận allowed categories tùy ý từ client, gửi `description,allowed_categories[{code,name_vi,name_en}]` tới FastAPI `/classify` của Thành Lê. Không gửi user/ảnh. HTTP 200:

```json
{"aiStatus":"ok","categoryCode":"ELECTRICAL","confidence":0.82,"modelVersion":"<actual version>","requestId":"<UUID>"}
```

Abstain: `aiStatus=ok`, `categoryCode=null`, `confidence=null`, modelVersion của AI. HTTP lỗi/timeout/mã lạ/score ngoài [0,1]/response sai: `aiStatus=unavailable`, các field categoryCode/confidence/modelVersion null. Cho chọn tay và gửi báo cáo. `CLASSIFY_TIMEOUT_MS` mặc định 5000. Đừng tự gọi confidence là xác suất. Branch này không chứa lại mã AI của Thành Lê; chạy AI CP3 từ nhánh Thành Lê hoặc bản tích hợp sau review.

## 4. Chúc nối phần mình (interface bàn giao, endpoint đề xuất)

Helpers nằm tại `src/lib/cp3/participants.ts`: `resolveIssueGroup(tx,anchorIssueId)` trả anchor/effective/issueIds; `collectIssueParticipants(tx,issueIds)` trả `{userId,anchorIssueIds}[]` đã dedupe; `captureClosureParticipants(tx,issueId,closeEventId)` đã được gọi trong close hiện có; `closureEligibility(tx,group,userId)` cho UI; `requireClosureParticipant(tx,effectiveIssueId,userId,closeEventId)` kiểm snapshot và vòng hiện tại. Helper `requireSameOrigin(request)` tái sử dụng cho POST/PATCH/DELETE.

- Workflow close đã ghi `currentCloseEventId` và snapshot cùng transaction. Đừng gọi snapshot lại từ một giao dịch sau close. Chúc thêm notification cùng transaction sau event; khi assign thì recipient là assignee; khi **đổi trạng thái** thì dedupe user từ collectIssueParticipants theo group hiện tại; không gửi notification status khi progress không đổi state. Sau close có thể dùng snapshot chính xác đó. Khi người báo cũng follow chỉ một notification. Không thông báo thành công nếu workflow rollback.
- Feedback `POST /api/issues/:id/outcome-feedback`, id là effective Issue, request `{closeEventId,outcome,note?}`. Lấy actor từ currentUser. Validate UUID/outcome/note length, bắt reason khi UNSATISFACTORY. Serializable, lock effective Issue (`lockIssues`), gọi `requireClosureParticipant` trong tx. Cùng user/close chỉ một row: retry y nguyên trả row cũ; khác nội dung hoặc stale hợp lệ trả 409, sai quan hệ trả 404. Khi tạo row `touchIssue(tx,id)` để các snapshot nghiệp vụ cạnh tranh bị phát hiện, không thêm IssueEvent. Ghi notification chưa hài lòng cho manager trong cùng tx, dùng feedbackId. Sau reverse, nếu chỉ liên quan source đã tách thì không được gửi vào đích cũ.
- `GET /api/manager/outcome-feedback?reviewed=...&cursor=...`: manager-only, trả items/paging; mỗi item id, issueId hiệu lực tại đóng, closeEventId, outcome, note, createdAt, closedAt, reviewedAt, reviewNote, có thể mở detail manager. Lịch sử cũ giữ nguyên, không xóa do reopen. `PATCH /api/manager/outcome-feedback/:id/review` nhận reviewNote, ghi reviewer/time; cùng thao tác lặp an toàn, không reopen tự động. Chốt chính xác filter và shape với Sơn trước khi viết handler.
- `GET /api/my/notifications?cursor=...`: owner-only `{items,nextCursor,unreadCount,requestId}`. `PATCH /api/my/notifications/:id/read` owner-only, set readAt lần đầu, lần sau giữ nguyên. Notification ID không cấp quyền mở phiếu. Khi quyền thay đổi/reverse, deep link phải gọi summary/detail có quyền hiện tại. Payload chỉ ID tham chiếu và mã trạng thái/template an toàn (ví dụ `{anchorIssueId,status}`; reporter-own reportId nếu thực sự là của recipient; feedbackId chỉ cho manager). Không lưu note, mô tả/ảnh hoặc danh tính người khác vào notification. Các enum trên map sang view model của Sơn; thống nhất exact payload/route rồi nối UI.
- `GET /api/manager/overview`: giữ API Chúc `bf16b75` (`asOf,total,byStatus,overdueCount,requestId`), map `byStatus` vào `counts` của component Sơn. Giữ overdue theo dueAt thủ công; list và count cùng filter/asOf. Không sửa API này trong nhánh Hải Anh.

## 5. Bàn giao, chạy và kiểm

Nhánh bắt đầu từ main CP2. Chúc merge/cherry-pick phần nền vào nhánh của mình sau khi Hải Anh chia sẻ; không tạo migration trùng. Dương nối các API mục 3, Sơn nhận notification/feedback/overview từ Chúc. Hoàng Anh dùng script mới và các regression CP2. Không xóa volume/reset database.

```sh
npm run db:validate
npm run db:generate
npm run db:deploy
npm run db:seed
npm run db:verify
npm run build
npm run test:cp3-foundation
npm run test:workflow
npm run test:merges
npm run test:photos
```

`db:deploy` chạy migration đã commit vào DB dev do người chạy cấu hình. Backup DB có dữ liệu cần giữ trước khi nâng cấp. Script `test:cp3-foundation` tự tạo PostgreSQL/cổng/test users riêng và dùng AI fault fixture. Có thể đặt `CP3_REAL_AI_URL=http://127.0.0.1:<port>` khi API Thành Lê thật đã chạy để thử proxy qua chuyển tiếp HTTP local; mặc định chỉ fault fixture. Không coi fixture feedback/notification ghi để kiểm ràng buộc DB là nghiệp vụ Chúc đã hoàn thành.

Phần còn chờ: Chúc hoàn tất feedback/notification, Dương/Sơn nối UI và Hoàng Anh kiểm E2E CP3. Dữ liệu thực tế/nhãn độc lập và xác nhận taxonomy vẫn cần nhóm; CP4 (SLA, map/admin/search) không nằm trong nhánh này.
