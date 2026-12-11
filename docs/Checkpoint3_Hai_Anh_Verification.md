# CP3 — Bàn giao kiểm thử nền tảng Hải Anh

Ngày kiểm 11/12/2026. Phiên bản kỹ thuật `316528f` (nền `057ca4f`); commit tài liệu sau đó không đổi runtime. Web chạy production với Next.js 16.4.6/webpack, Node 24.20.0, PostgreSQL riêng, tài khoản Better Auth thật và Chrome. Không dùng database dev hiện tại của nhóm để thử hoặc reset.

| Hạng mục | Kết quả |
| --- | --- |
| Prisma validate/generate, production build + TypeScript | PASS |
| Migration CP2 → CP3 | PASS: SQL thêm bảng/cột, so toàn bộ row cũ (loại cột mới khỏi so sánh), không tự tạo snapshot cho lần đóng legacy. |
| Fresh `db:deploy` hai lần, `db:seed` hai lần, `db:verify` | PASS: không reset, seed idempotent, 3 Report/Issue demo CP2 còn nguyên; 4 mã loại demo. |
| `npm run test:cp3-foundation` | 9 nhóm PASS (chi tiết dưới). |
| `npm run test:workflow` | PASS: xác thực, trạng thái, phiên bản, đồng thời và bằng chứng. |
| `npm run test:merges` | 12 nhóm PASS. |
| `npm run test:photos` | 9 nhóm PASS, bao gồm ảnh thật, private access, merge/reverse, quota và cleanup. |
| `npm run test:ui` | 69/69 PASS với Chrome và cấu hình auth thử. |
| `npm run test:cp2` | PASS, luồng trình duyệt thật ba vai, lưu ảnh/công việc, quyền sau reassign/reopen, merge/reverse. |
| Ghép thử riêng foundation + Chúc `bf16b75` + Thành Lê `c3e56e8` | Không xung đột patch; production build/TS PASS; test:workflow (cả manager overview) PASS; test:cp3-foundation 9 nhóm PASS. Đây là bản kiểm tích hợp riêng, không merge nhánh thành viên vào main. |

## 9 nhóm kiểm mới

1. Nâng cấp từ migration CP2 đã có user/account/Report/Issue/event cũ, so giá trị toàn bộ hàng dữ liệu trước/sau; phiếu CLOSED trước CP3 không có snapshot giả.
2. Follow xác thực: 401/404, token đúng user/issue, hết hạn/sửa token, cross-origin, field actor từ client bị từ chối; gọi lặp không tăng Report/Issue/event, ảnh chỉ chủ được đọc.
3. Workflow close thật với nguồn/đích gộp: snapshot báo gốc + follower, dedupe theo user, giữ anchors; role staff/manager tự thân không đủ quyền phản hồi.
4. Kiểm DB bằng fixture ghi trực tiếp: FK participant, một feedback/cycle, note bắt buộc, notification unique và đúng nguồn event/feedback. **Không tính đây là API feedback/notification của Chúc.**
5. Reverse trả quan hệ về nguồn, thu hồi quyền với đích của người chỉ thuộc nguồn, giữ snapshot/feedback lịch sử; bỏ follow sau close vẫn giữ kết quả vòng đó; reopen rồi close tạo snapshot mới.
6. Hai follow đồng thời chỉ một row; race follow/close có snapshot khớp quan hệ đã commit.
7. List 27 follow phân trang 25 + 2, không lặp; cursor user khác/không hợp lệ bị chặn.
8. Proxy phân loại: gửi đúng mô tả VI/EN và danh mục DB, không gửi user/ảnh; abstain, unknown category, confidence sai, malformed HTTP/JSON, 503 và timeout; vẫn tạo Report thủ công sau lỗi.
9. Proxy gọi qua HTTP forwarding tới FastAPI Thành Lê thật tại commit `c3e56e8`, runtime baseline: gợi ý hợp lệ và abstention. Các lỗi cố ý ở nhóm 8 dùng fixture kiểm contract; đây không phải đo chất lượng mô hình E5 hay dữ liệu hiện trường.

## Trạng thái bàn giao

HA1–HA5 phần kỹ thuật đã có contract/schema/migration/service/API và bằng chứng. HA6 đã thử ghép với bản nộp hiện có; còn cần QA chung ở bản cuối khi Chúc hoàn tất feedback/notification, Sơn/Dương nối UI thật. Không tuyên bố CP3 toàn nhóm đạt, chưa nghiệm thu supervisor. Chưa xác nhận khảo sát cá nhân và nhãn độc lập của Hải Anh; cần thành viên thực sự thu/đọc, không sử dụng fixture thay dữ liệu thật. Chưa triển khai CP4 hoặc thay đổi SLA. E5, Safari/iOS, triển khai máy chủ cuối chưa chạy lại trong đợt này.

Contract cho Chúc và FE: `docs/Checkpoint3_Foundation_Contract.md`. Phần kỹ thuật riêng sẵn sàng bàn giao; main/nhánh thành viên không bị thay đổi bởi bài kiểm.
