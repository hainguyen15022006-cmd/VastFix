# CP2 - đề xuất contract frontend của Dương

Ngày 30/11/2026. Trạng thái: **DRAFT, chưa được Chúc/Hải Anh/Sơn xác nhận**.
Đây là DTO frontend đề xuất để kiểm thử trước khi backend CP2 được bàn giao; không phải API đã có trên bản chung. Các endpoint CP2 bên dưới chưa tồn tại trong checkout `e489814`. Không thay API v1, schema hoặc migration.

## Luồng và component (DU-01)

```text
REPORTER: Báo sự cố → chọn ảnh → tải từng ảnh → gửi → biên nhận
          Báo cáo của tôi → lọc/tải thêm → chi tiết nguyên văn + ảnh + trạng thái
STAFF:    Công việc được giao → chi tiết → bắt đầu → tiến độ/vật tư
          → ghi chú + ảnh hoàn thành → nộp → chờ duyệt
          → nếu trả lại: xem lý do/ảnh cũ → bổ sung → nộp lại
```

`Cp2List`: loading/rỗng/lỗi, phân trang, bộ lọc, chống response cũ.
`Cp2Detail`: chi tiết, khóa theo trạng thái, progress/submit, history.
`PhotoUpload`: chọn/xóa bản nháp, tối đa 3 ảnh, upload từng ảnh, retry; không thay ảnh Report đã gửi.
`PhotoGallery`: chỉ URL cùng origin `/api/photos/:id`; lỗi ảnh có retry.
`cp2-api.ts`: DTO, kiểm response, cache no-store, không có dữ liệu mô phỏng runtime.

## Quy ước đề xuất

UUID cho ID/requestId, ISO 8601 có timezone cho thời gian. Frontend hiển thị Asia/Ho_Chi_Minh.
Mọi response JSON thành công có `requestId`; lỗi giữ envelope v1 `{error:{code,message},requestId}`.
Frontend không gửi actor, reporterId, assigneeId hoặc role. Backend lấy từ session và kiểm quyền mỗi request.

Entry:
```ts
{ id: string; description: string; locationLabel: string;
  status: 'SUBMITTED'|'TRIAGED'|'ASSIGNED'|'IN_PROGRESS'|'AWAITING_REVIEW'|'CLOSED';
  updatedAt: string }
```

Detail mở rộng Entry:
```ts
{ version: number; dueAt: string|null; merged: boolean; reviewRequired: boolean;
  photos: {id:string}[]; evidencePhotos: {id:string}[];
  returnReason: string|null;
  events: {id:string;type:string;note:string|null;createdAt:string}[] }
```

`id` trong `/my/reports` là Report ID; trong `/staff/issues` là Issue ID. `description` của Report phải nguyên văn; backend chỉ trả thông tin mà người xem được phép nhận. Cần Chúc xác nhận phép chiếu status/version/merged từ Issue sang Report detail. Không trả ảnh/danh tính/báo cáo người khác cho REPORTER. STAFF chỉ thấy việc đang được giao còn hiệu lực. History `note` chỉ chứa nội dung được phép công khai theo vai; chưa hiển thị actor vì contract tên hiển thị chưa chốt.

| API | Input | Output |
| --- | --- | --- |
| GET /api/my/reports | status?, cursor? | `{items:Entry[],nextCursor:string|null,requestId}` |
| GET /api/my/reports/:id | Report ID | `{item:Detail,requestId}` |
| GET /api/staff/issues | status?, cursor? | cùng envelope list |
| GET /api/staff/issues/:id | Issue ID | `{item:Detail,requestId}` |
| POST /api/staff/issues/:id/start | `{expectedVersion}` | Detail mới sau transaction |
| POST /api/staff/issues/:id/progress | `{expectedVersion,note,materials}` | Detail mới; note nguyên văn 1-5000 ký tự, materials text 0-2000 |
| POST /api/staff/issues/:id/submit | `{expectedVersion,completionNote,evidencePhotoIds}` | Detail mới, AWAITING_REVIEW |
| POST /api/uploads | multipart `file`, `purpose=REPORT` hoặc `COMPLETION`; COMPLETION có `issueId` | HTTP 201 `{photo:{id},requestId}` |
| GET /api/photos/:id | cookie session | bytes ảnh với quyền theo quan hệ hiện hành; không redirect URL public |
| POST /api/reports | payload v1 + `photoIds` khi có ảnh | receipt v1 không đổi |

**Cần chốt trước nối thật:** enum purpose; `photoIds`; tên envelope `item/items`; `merged`; hình thức vật tư (text hay structured rows); cách paging/status; lọc history theo vai. Nếu backend đã có contract khác, cập nhật adapter và fixture theo contract ấy, không yêu cầu backend đổi âm thầm.

## Lỗi và thao tác ghi

401/403: xóa dữ liệu chi tiết/danh sách đang hiển thị; 401 có link đăng nhập. 404: không tìm thấy hoặc chưa có dịch vụ.
409: khóa thao tác cho đến tải lại. Timeout, lỗi mạng, 5xx hoặc response không đúng cấu trúc sau POST: không báo thành công, khóa để tải lại trước khi gửi tiếp. 400/422 giữ bản nháp để sửa. Không tự retry thao tác nghiệp vụ. Ref khóa đồng bộ chống double click.

Backend cần kiểm version, trạng thái, assignee, merged/reviewRequired, quyền/owner/purpose/Issue của ảnh và ghi event trong cùng transaction. Frontend disabled không thay thế các kiểm tra này.

## Bật ảnh báo cáo

`NEXT_PUBLIC_CP2_UPLOADS_ENABLED=true` lúc build chỉ sau khi upload/read và POST reports hỗ trợ photoIds thật. Mặc định tắt vì validator v1 hiện chỉ nhận description/proposedCategoryCode/location. Khi tắt, UI báo ảnh chưa được bật; báo cáo không ảnh vẫn gửi đúng v1.
Test frontend có thể build cờ true với API được Playwright intercept. Không dùng build này để tuyên bố tích hợp backend hiện tại.
Draft bị xóa khỏi UI không xóa file server: Hải Anh cần TTL/cleanup orphan và liên kết ảnh một lần. Browser chỉ kiểm size/MIME; backend bắt buộc kiểm chữ ký file. Quyền ảnh, volume, restart và idempotency tạo Report thuộc tích hợp backend, chưa được chứng minh bởi test UI.

## Phối hợp Sơn

Thay shared shell: thêm liên kết My reports / Assigned jobs; import stylesheet CP2 trong locale layout. Thêm namespace CP2 và hai nhãn Common trong vi/en. CSS mới được đặt riêng. Những thay đổi này cần Sơn review; chưa có xác nhận bàn giao. Không sửa manager queue.

Hướng dẫn route Next.js đọc từ [tài liệu chính thức](https://nextjs.org/docs/app/api-reference/file-conventions/page) vì bản node_modules hiện tại không có thư mục `next/dist/docs` được AGENTS.md dẫn chiếu.
