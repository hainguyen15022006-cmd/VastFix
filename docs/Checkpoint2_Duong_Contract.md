> Bàn giao cá nhân tại thời điểm nộp; trạng thái tích hợp hiện tại và phần đã sửa nằm trong [finircp2](Checkpoint2_Final_Handoff.md) và [kết quả cuối](Checkpoint2_Final_Verification.md). Các câu “chưa push/chưa ghép” bên dưới là lịch sử.

# CP2 - contract frontend Dương sau khi ghép GitHub

Ngày 30/11/2026. Thay thế bản DTO đề xuất trước đó. Đã ghép `origin/feat/cp2-manager-workflow-ui` tại `6576c42`, bao gồm backend workflow Chúc `11809a6` và storage/merge Hải Anh `80fbe7b`. Không thay tên field hoặc response API của các bạn.

## Contract đã nối

- Staff list: GET `/api/staff/issues?locale=vi|en&status=...&cursor=...`, `{items,nextCursor,requestId}`; mỗi item có issueId/summary/locationLabel/status/createdAt. Adapter chuyển sang view model của FE.
- Staff detail: GET `/api/staff/issues/:id?locale=...`, `{issue,requestId}`; dùng reports/history/version/reviewRequired/mergedIntoIssueId theo `Checkpoint2_Workflow_API.md`.
- POST start: `{expectedVersion}`; progress: `{expectedVersion,progressNote,materials}`; submit: `{expectedVersion,completionNote,evidencePhotoIds}`. Mutation trả issue rút gọn; FE đọc lại detail sau thành công. Nếu kết quả chưa chắc, khóa ghi đến khi tải lại.
- Upload: multipart file + purpose REPORT hoặc WORK_EVIDENCE; WORK_EVIDENCE có issueId. Nhận `photo.photoId`. GET `/api/photos/:id` có session, no-store. DELETE cùng URL chỉ xóa draft; lỗi giữ draft để người dùng xử lý. Xem `Photo_API_CP2.md`.
- Report: POST v1 thêm photoIds khi có ảnh; receipt giữ nguyên. Ảnh được bật mặc định trên nền CP2 đã ghép; có thể tắt khi build bằng `NEXT_PUBLIC_CP2_UPLOADS_ENABLED=false`.

Không có fixture trong runtime sản phẩm. Unit/browser fixture chỉ nằm trong tests.

## API Báo cáo của tôi bổ sung trong thay đổi Dương

Remote được kiểm chưa có hai endpoint này. Bổ sung lớp đọc, không migration hoặc thay schema:

| API | Response |
| --- | --- |
| GET /api/my/reports?locale=vi|en&status=...&cursor=... | `{items:[{id,description,locationLabel,status,updatedAt}],nextCursor,requestId}` |
| GET /api/my/reports/:reportId?locale=... | `{item,requestId}` |

Detail item gồm id, description, locationLabel, status, updatedAt, version, dueAt, merged, reviewRequired, photos:[{id}], evidencePhotos:[{id}], events:[{id,type,note:null,createdAt}], returnReason:null. ID ở đây là Report ID.

Luôn lấy user từ session và WHERE reporterId=user.id, kể cả manager/staff truy cập mục cá nhân. Người khác đọc detail nhận 404; không phiên 401; query sai 400. Không trả reporterId/email, báo cáo khác, danh tính staff, ghi chú nội bộ hoặc vật tư cho REPORTER. History chỉ có loại sự kiện và thời điểm; ảnh gốc chỉ của Report đó.

Nguồn đang gộp lấy status/dueAt/evidence của đích hiệu lực, vẫn giữ nguyên description/ảnh của Report nguồn. Sau reverse dùng lại nguồn và reviewRequired. Chi tiết được đọc trong RepeatableRead để quan hệ và quyền ảnh nhất quán. API ảnh kiểm quyền lại tại mỗi request. Phân trang 25 mục, thứ tự submittedAt rồi id giảm dần; lọc status theo Issue hiệu lực.

## UI và lỗi

REPORTER: form ảnh → biên nhận → my-reports → detail chỉ đọc.
STAFF: list → detail → start → progress/materials → upload/submit → awaiting review; return hiển thị reason và ảnh cũ; closed không có form sửa.

401/403/404 xóa chi tiết không còn quyền; 409 khóa ghi đến reload; timeout/response lỗi không tự retry nghiệp vụ. Ref chống double-click. Reload đối chiếu evidence đã liên kết để không tái dùng draft của lần submit đã thành công nhưng mất response.

Shared shell/locale/CSS là thay đổi cần Sơn review. Backend my-reports cần Chúc/Hải Anh review trước ghép main. Không tự coi review nhóm đã hoàn tất.
