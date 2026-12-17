# CP4 — Nền tảng Hải Anh: catalog, role, map, recurrence, AI nhiều nguồn

Ngày 11/12/2026. Nhánh `feat/cp4-platform-catalog-map` kế thừa CP3 của Hải Anh `6baeb24`. Nhánh bàn giao cũng giữ nguyên commit overview đã công bố của Chúc `bf16b75`, kết hợp tại `208490c`. Phương án triển khai để nhóm nối song song; chưa thay thế đặc tả supervisor hoặc xác nhận thầy đã duyệt các quyết định còn mở.

## 1. Schema chung, nâng cấp an toàn

Migration `20261211010000_cp4_platform` thêm trường và bảng; không xóa hoặc cập nhật Report, ảnh, IssueEvent, follow hay feedback cũ. `Building`, `Floor`, `Area`, `Category` có `active`, `sortOrder`, `version`; `Building` có `latitude,longitude` (đều null hoặc cặp hợp lệ). `CatalogEvent` lưu actor, entityType/entityId, action, JSON trước/sau, createdAt. `UserRoleEvent` CP2 tiếp tục làm audit role; version role là số event của tài khoản đó.

Cấu trúc SLA và notification xem mục 6. Migrate không đổi `Issue.dueAt`, không tạo chu kỳ lịch sử giả, không tự bật scheduler. PostgreSQL bật extension `unaccent`, `pg_trgm` để Chúc dùng chung; API map dùng tìm chuỗi literal không dấu, chưa khẳng định có index fulltext/tải production.

`npm run db:seed` giữ seed CP3 (4 loại ELECTRICAL, PLUMBING, HVAC, CIVIL). Lệnh **riêng cho DB demo** `npm run db:seed:cp4-demo` thêm A21/2H (tên minh họa, 8 tầng mỗi tòa theo thông tin Hải Anh, khu vực HALL/OTHER minh họa); A1 demo CP2 vẫn giữ. Không tạo tọa độ GPS giả, không chép mô tả pilot thành sự cố thật. Seed không thêm phòng/tầng giả vào catalog đã được tùy chỉnh hoặc ngừng dùng, không cập nhật lại dữ liệu có sẵn. Chính sách SLA seed là `provisional=true`. 3-5 tòa được xác minh, phòng và tọa độ thật vẫn do nhóm kiểm trước khi triển khai; không coi 3 tòa demo là khảo sát hoàn tất.

## 2. Quản trị danh mục — Sơn

Manager đã xác minh mới gọi được. `GET /api/manager/catalog/:kind` nhận kind `buildings`, `floors`, `areas`, `categories`; floors/areas có `?parentId=<UUID>`. Trả `{items,requestId}` bao gồm mục inactive để quản trị. Mỗi row có id/code/nameVi/nameEn/active/sortOrder/version; floors `buildingId`, areas `floorId`, buildings tọa độ nullable. Sort theo sortOrder, code, id. Danh mục nhỏ, chưa phân trang.

`POST /api/manager/catalog/buildings`:

```json
{"code":"A21","nameVi":"Tòa A21","nameEn":"A21 building","sortOrder":1,"latitude":null,"longitude":null}
```

Create floor/area dùng `parentId` UUID tương ứng; category không có cha/toạ độ. `active` tùy chọn, mặc định true. Code ASCII chữ/số/_/-, chuẩn hóa uppercase; unique theo schema. Trả 201 `{item,requestId}`.

`PATCH /api/manager/catalog/:kind/:id`: ví dụ `{"expectedVersion":0,"nameVi":"Tên đã sửa","active":false}`. Cho sửa tên, active, sortOrder, tọa độ tòa; không sửa code/parent để lịch sử không đổi nghĩa. Cần ngừng các tầng/khu vực active trước khi ngừng cha; không tạo/reactivate con dưới cha inactive. Không có DELETE. Stale version/duplicate code/cha còn con active: 409; input sai 400; sai role 403, thiếu session 401. Mọi mutation kiểm Origin và audit trong transaction.

`GET /api/report-options` vẫn giữ shape CP2: lọc catalog active cả ba tầng, sort theo sortOrder/code; form tạo Report và triage kiểm lại quyền dùng danh mục server-side, classifier chỉ gửi loại active. Snapshot vị trí cũ giữ nguyên; map group dùng tên/điểm đại diện mới từ catalog, ghi chú Report cũ dùng snapshot. Chốt `VASTFIX_CAMPUS_BOUNDS=south,west,north,east` khi có GPS đã xác minh; nếu đặt, tạo pin/tọa độ mới ngoài vùng bị chặn. Mặc định chưa có geofence, chỉ kiểm phạm vi tọa độ WGS84 và cặp lat/lng. Không coi tọa độ tòa là tầng/phòng chính xác.

## 3. Quản trị tài khoản — Sơn

`GET /api/manager/users?q=<email hoặc tên>&cursor=<nextCursor>` trả `{items,nextCursor,requestId}`, 25 tài khoản trang, chỉ domain `@usth.edu.vn`, gồm `id,email,name,role,emailVerified,createdAt,version`. Không trả mật khẩu/session/token. User pending có thể xem nhưng không cấp vai trước xác minh.

`PATCH /api/manager/users/:id/role`:

```json
{"role":"STAFF","expectedVersion":0,"reason":"Phân công nhân viên thử nghiệm"}
```

Trả 200 `{item,requestId}`. Chỉ MANAGER đã xác minh được gán/thu hồi 3 vai. Chặn mất manager cuối cùng; chặn hạ STAFF nếu còn Issue hiệu lực mở đang giao; phải bàn giao/return-to-triage trước. Cùng role/version hợp lệ là idempotent; stale version 409. Gán vai và audit cùng transaction, dùng lock chung provisioning `732019` và Serializable; role đọc lại mỗi request từ DB. `GET /api/manager/users/:id/role-history?cursor=` trả items gồm `fromRole,toRole,reason,actorUserId,createdAt`. Không đưa role mới vào form signup; bootstrap manager đầu tiên giữ cơ chế có sẵn.

## 4. Bản đồ và danh sách — Dương, Sơn; scope chung cho Chúc

`GET /api/issue-map` (mọi user đã đăng nhập). Query `scope`:

| Scope | Quyền và phạm vi |
| --- | --- |
| work | MANAGER: toàn bộ Issue hiệu lực. STAFF: việc đang được giao. REPORTER: 403. Mặc định cho manager/staff. |
| related | Các vai: Issue hiệu lực có Report mình tạo hoặc follow của mình, kể cả quan hệ qua nguồn đang gộp. Mặc định reporter. |
| nearby | Các vai: chỉ phiếu mở trong tòa được chọn hoặc vùng ngoài trời cụ thể; không cho request toàn khuôn viên. Bắt buildingId hoặc kind=OUTDOOR + outdoorDetail/bounds, bounds near tối đa 0.02 độ mỗi chiều. |

Filter: `buildingId`, `floorId`, `areaId` đúng cha; `kind=INDOOR|OUTDOOR`; `outdoorDetail` exact không phân biệt hoa thường cho ngoài trời; `bounds=south,west,north,east`; `categoryCode`, `status` (6 mã hoặc all), `priority`, `from/to` ISO 8601 có timezone (createdAt, [from,to)), `q` literal không dấu theo mô tả/vị trí snapshot, `cursor` ID cuối trang. Bbox lọc pin ngoài trời hoặc tọa độ đại diện tòa, loại các marker thiếu tọa độ trong query bbox; bỏ bounds để list vẫn thấy không pin. Không dùng bounds để cấp quyền. Không nhận userId/role từ query. Scope + filter áp dụng trước paging và count. File `src/lib/cp4/map.ts` xuất `mapFilters(tx,actor,params)` và `effectiveIssueScope` để Chúc tái sử dụng; với nearby dùng mapFilters để đảm bảo vùng hữu hạn.

Ví dụ response rút gọn:

```json
{"scope":"nearby","items":[{"issueId":"<UUID>","summary":"Đèn không sáng","status":"TRIAGED","priority":"P1","categoryCode":"ELECTRICAL","kind":"INDOOR","buildingId":"<UUID>","floorId":"<UUID>","areaId":"<UUID>","latitude":null,"longitude":null,"coordinateKind":"NONE","locationLabel":"A21 · Tầng 4 · Hành lang","following":false,"followToken":"<opaque>","reviewRequired":false}],"total":1,"buildings":[{"buildingId":"<UUID>","code":"A21","name":"A21","latitude":null,"longitude":null,"count":1,"floors":[{"floorId":"<UUID>","name":"Tầng 4","count":1}]}],"outdoorCount":0,"unpinnedCount":0,"nextCursor":null,"asOf":"2026-12-11T12:00:00Z","requestId":"<UUID>"}
```

Items còn có createdAt/dueAt/closedAt. 25 item/trang; `total`, `buildings[].count/floors[].count`, `outdoorCount` và `unpinnedCount` tính trên toàn bộ kết quả cùng transaction/scope/filter, không tính từ một trang. Outdoor pins hiện theo items/phân trang; frontend có thể nạp thêm; không tải toàn bộ vào client. `coordinateKind=BUILDING` chỉ đại diện tòa, OUTDOOR_PIN là pin ngoài trời, NONE không có pin; nhóm indoor không pin vẫn hiện danh sách/tầng, tiles lỗi dùng list. Trả Issue hiệu lực tại vị trí origin đích, không đếm nguồn merge như công việc riêng. Không trả ảnh/actor/assignee/notes. `followToken` chỉ cấp với nearby open, để Dương gọi API CP3; mở detail vẫn kiểm quyền hiện hành. Token không cho xem ảnh. `related` chỉ cho người có quan hệ, `work` theo vai.

## 5. Merge mở rộng, tái phát, AI nhiều nguồn

**Cờ `VASTFIX_CP4_ACTIVE_TARGET_MERGES=1`** bật ma trận đề xuất; mặc định 0 giữ CP2. Khi bật, cho source SUBMITTED/TRIAGED (chưa assign, không reviewRequired, không con active) vào target SUBMITTED/TRIAGED hoặc ASSIGNED/IN_PROGRESS có assignee hợp lệ; nguồn đã giao/đang xử lý, đích AWAITING_REVIEW/CLOSED vẫn bị chặn. Giữ phép gộp hình sao, version và khóa cùng CP2. Mọi trường nghiệp vụ của đích (assignee/status/dueAt/evidence) giữ nguyên; source vẫn nguyên, ẩn khỏi active queue, quyền ảnh staff dựa vào current effective target. Reverse luôn giữ history, đánh reviewRequired, trả follow về anchor, thu hồi quyền ảnh nguồn; không sao chép status/feedback/ảnh của đích. Chúc khi làm SLA phải nối xử lý cycle theo mục 6. Sơn hiển thị ma trận theo cấu hình bản chạy được nhóm bật; API luôn quyết định cuối, 409 reload.

**Tái phát:** POST `/api/reports` v1 thêm optional `recurrenceOfIssueId`, `recurrenceOfCloseEventId` (UUID hoặc null nếu legacy; nên gửi đối chiếu khi UI có closeEventId). Chỉ user có quan hệ hoặc role phù hợp với Issue trước; resolve đích còn CLOSED, lock/check cycle, 404 ngoài quyền, 409 chưa đóng/cycle cũ. Tạo Report và Issue mới SUBMITTED với recurrenceOfIssueId=effective Issue trước, event REPORT_SUBMITTED ghi priorCloseEventId; không sang lại ảnh/mô tả/SLA/prio/assignee cũ. Link không tự đổi theo merge/reverse sau khi tạo. Nếu đây là sửa chưa đạt thì manager reopen qua feedback CP3, không tạo recurrence thay thế. Response issue có recurrenceOfIssueId với request tạo recurrence; `my/reports/:id` và manager detail bổ sung trường. Dương lấy closeEventId/Issue từ summary hoặc own report trước khi báo lại; không tự link bằng AI. Mọi cuộc gọi detail/link cũ vẫn cần quyền.

**AI:** bật `VASTFIX_DUPLICATE_MODE=multisource` khi service Thành Lê hỗ trợ `/v2/duplicates`; mặc định single giữ v1. Cùng route web `/api/duplicate-suggestions`, input không đổi. Server xếp vùng theo cùng khu vực/tầng/tòa hoặc ngoài trời gần (giữ fallback ngoài trời CP2 nếu không có pin). Chọn tối đa 50 Issue hiệu lực, mỗi Issue tối đa 4 source Report hợp lệ, tổng tối đa 200 sources; chỉ text/metadata vị trí/loại/thời gian, không gửi ảnh/danh tính. Original/merge source thuộc vùng hợp lệ từng nguồn; nếu chỉ source ở gần, không gửi mô tả target ngoài vùng. Source payload report_id là Report gốc, issue_id là Issue hiệu lực, created_at là submittedAt gốc; query_time là server snapshot. Không gửi source tương lai/closed target/hủy gộp. FastAPI max-source v2 trả `{request_id,model_version,suggestions:[{report_id,issue_id,score,reason_codes}]}`; web kiểm mapping và score/reasons, đọc lại đồ thị/status sau inference và drop stale. Dedupe theo Issue hiệu lực, tối đa 5. Phiên bản AI nếu KO/timeout/sai schema → `aiStatus=unavailable`, gửi Report tay vẫn được.

Điểm mới cho Dương: suggestion v2 `issueId` là anchor của Report được gợi ý, `effectiveIssueId` là đích. Theo dõi bằng anchor Issue ID và followToken (gắn user, anchor và đích lúc gợi ý), để reverse không làm lạc quan hệ. Dedupe hiển thị theo effectiveIssueId. Token hợp lệ nhưng graph đã đổi và chưa có quyền khác -> 409, load suggestion lại. Không tự dời follow. V1 vẫn giữ shape cũ. Model/version/threshold do Thành Lê, không tuyên bố kết quả E5 thực địa từ smoke test.

## 6. Chúc — schema SLA và điểm nối phải giữ

`SlaPolicy`: `id,revision,timeZone,p0Minutes,p1Minutes,p2Minutes,calendar,nearDueMinutes,provisional,reason,createdByUserId,createdAt`. Tạo revision mới khi đổi cấu hình; không update revision cũ. `calendar` object `{workingDays:[1,2,3,4,5],intervals:[{start:"08:00",end:"12:00"},{start:"13:00",end:"17:00"}],holidays:[],exceptions:[]}` là mẫu đề xuất (weekday ISO 1..7; holiday ngày địa phương YYYY-MM-DD, exception theo ngày + intervals riêng, chốt chính xác trong API Chúc). Ngưỡng P0 240 phút liên tục; P1 480 phút làm việc; P2 1440 phút làm việc; timezone Asia/Ho_Chi_Minh. Lịch trên minh họa O9 cần supervisor xác nhận; policy provisional hiển thị rõ trong UI. Cửa sổ nearDue demo 60 phút. Không áp dụng tự động cho toàn bộ việc đang mở khi sửa lịch.

`IssueSlaCycle`: `id,issueId,cycleNo,startedAt,endedAt,startReason`. Unique issue/cycleNo, chỉ 1 cycle mở (partial unique index). `SlaDeadlineRevision`: `id,cycleId,revision,policyId,priority,dueAt,source,overrideReason,changedByUserId,createdAt`; unique cycle/revision. Enum CALCULATED cần policyId, MANUAL_OVERRIDE cần policyId + actor + reason, LEGACY_MANUAL không policyId. Chính sách đề xuất: first triage bắt đầu cycle, assign/start không reset; đổi priority tính từ cycle.start, tạo revision mới và đồng bộ Issue.dueAt transaction; close end cycle; reopen tạo cycle mới, giữ lịch sử. Khi nguồn được merge, job bỏ qua nguồn active; đề xuất kết thúc cycle nguồn khi merge, reverse cần review, chỉ khởi tạo cycle mới sau manager review. Không chép cycle/hạn đích sang nguồn. Chúc xác nhận chính sách, nối hooks ở workflow/merge/reverse/review trong transaction, không tạo migration khác cho cùng bảng. Dữ liệu cũ chưa có cycle: giữ dueAt manual; nếu cần backfill thì có kế hoạch LEGACY_MANUAL và nguồn start xác minh, không tự tạo lịch sử giả.

Notification thêm `SLA_NEAR_DUE`, `SLA_OVERDUE`, `deadlineRevisionId` (FK đến SlaDeadlineRevision). Hai loại SLA dùng đúng deadlineRevisionId, không set issueEventId/feedbackId, unique `(recipientUserId,deadlineRevisionId,type)`; giữ nguyên type và nguồn CP3. Job dùng active effective open, policy/cycle/revision mới nhất, nearDueMinutes, clock inject để test; recheck trong transaction để close/merge/override không gửi nhắc cũ. Dedupe cả retry/restart/multiworker. Chúc phụ trách tính hạn, API policy/calendar preview/override, job và thống kê; API overview CP3 vẫn giữ byStatus/total/overdueCount/asOf. Dùng scope/filter shared để count/map/list thống nhất. Tìm kiếm nâng cao (trigram/ranking/index) có thể tối ưu trong phần Chúc, không sửa lịch sử người dùng.

## 7. Bàn giao và lệnh kiểm

```sh
npm run db:validate
npm run db:generate
npm run db:deploy
npm run db:seed
# Chỉ DB demo:
npm run db:seed:cp4-demo
npm run db:verify
npm run build
npm run test:cp4-platform
npm run test:cp3-foundation
npm run test:workflow
npm run test:merges
npm run test:photos
```

Script CP4 tự bật hai cờ, dùng PostgreSQL/Better Auth thật, AI fault fixture; tùy chọn `CP4_REAL_AI_URL=http://127.0.0.1:<port>` gọi v2 service Thành Lê thật qua HTTP forwarding, không gửi dữ liệu nhóm thật ra ngoài. Job/feedback notification của Chúc chưa có thì các ca ràng buộc schema dùng SQL fixture, không tuyên bố engine đã xong. Backup DB dev cần giữ trước migration, không reset. Đã ghép `bf16b75` vào nhánh bàn giao và xử lý phần trùng trong `src/lib/workflow/inputs.ts`. Nếu Chúc có sửa mới tại vùng này thì tiếp tục giữ cả hai điều kiện: giữ `workflowTimestamp(input.dueAt,"dueAt")` của Chúc **và** `tx.category.findFirst({where:{code:categoryCode,active:true},select:{id:true}})` của Hải Anh. Đã kiểm kết hợp trong bản review riêng với cả Sơn và Thành Lê. Nhánh bàn giao không chứa hai nhánh đó. Giữ commit Chúc/Sơn/Thành Lê của họ; không tự ghi đè nhánh người khác.

Chờ nhóm: Chúc SLA/feedback/notification/search/statistics; Sơn/Dương UI thật/map; Hoàng Anh QA G6; Công Thành/Thành Lê đánh giá dữ liệu/model. Hải Anh cần cung cấp danh mục/tọa độ xác thực và đóng góp dữ liệu thực, nhãn độc lập đã phân công. Không gọi seed, fixture, bản kiểm riêng hay code SLA schema là toàn bộ CP4 đạt.
