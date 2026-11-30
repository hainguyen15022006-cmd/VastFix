> Bàn giao cá nhân tại thời điểm nộp; trạng thái tích hợp hiện tại và phần đã sửa nằm trong [finircp2](Checkpoint2_Final_Handoff.md) và [kết quả cuối](Checkpoint2_Final_Verification.md). Các câu “chưa push/chưa ghép” bên dưới là lịch sử.

# Sơn · Kiểm chứng SO-01/02

- Đối chiếu kế hoạch CP2 trang 13–14, contract đề xuất của Chúc commit `11809a6`, queue và auth CP1.
- `tsc --noEmit`: đạt trên Node 24.11.1. `npm run build` qua junction `C:\Users\Asus\VastFix`: đạt, gồm Next compile, TypeScript và route `/[locale]/manager/issues/[id]`.
- `npm run typecheck` trong sandbox từ đường dẫn OneDrive có dấu bị SWC Windows từ chối canonicalize; build ngoài sandbox qua junction đã chạy TypeScript thành công. Đây là lỗi đường dẫn/quyền của môi trường.
- Playwright Chrome: 23/23 ca đạt trên queue cũ và fixture detail sáu trạng thái + 404. Fixture chỉ mô phỏng API, không chứng minh workflow backend thật.
- Chưa kiểm tích hợp API CP2 trên stack vì stack hiện vẫn là `main` CP1 và nhánh workflow API chưa được merge.

## Bổ sung SO-05/06/07 · 27–29/11

- `tsc --noEmit` và `npm run build` qua junction: đạt.
- Playwright Chrome: 17/17 ca manager detail đạt; thêm 6 ca queue/detail về mobile, bàn phím, quyền mất, đổi locale và hủy request khi refresh đều đạt. Các ca dùng fixture API.
- Sau commit backend `80fbe7b`, contract có merge/reverse/review, activeMerges/outgoingMerge và mergeId. Backend verification của Hải Anh ghi script PostgreSQL/API thật đạt; frontend Playwright chỉ xác nhận payload/response bằng fixture, chưa phải UI + DB thật.
- Feedback leader S1–S7 đã được áp dụng: review form có category/priority/dueAt/reason; 401/403 mutation xóa nội dung detail; vị trí hiển thị `location.detail`; TRIAGED cho sửa đánh giá; dịch đủ vi/en, bỏ nút reverse giả và dịch nhãn event/field; test cũ được thay bằng merge/review/reverse payload tests; handoff cập nhật theo API mới.
- Kiểm chứng sau sửa: `npm run build` đạt; suite detail `tests/ui/manager-workflow-fixture.spec.ts` đạt 21/21 trên Chrome; suite queue đạt 16/16 trong lượt chạy chung. Các test này mock HTTP, không chứng minh UI với DB thật.
- API merge/reverse/review backend đã được Hải Anh kiểm PostgreSQL/API thật theo `docs/Checkpoint2_Backend_Verification_2026-11-26.txt`. Chưa chạy phiên demo UI+DB thật trong lượt kiểm chứng này.
