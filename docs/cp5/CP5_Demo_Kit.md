# CP5 · Bộ giữ bản demo, slide 8 và câu hỏi bảo vệ

Người giữ: Hoàng Anh. Việc 5-QA5 và các phần Hoàng Anh nói trong bài 15 phút.
Số liệu trong tài liệu lấy từ lần chạy 17/12 trên 7041c99 (`CP5_Test_Report.md`). Trước buổi gặp thầy, thay bằng số của bản đã khóa.

## 1. Chuẩn bị máy trình chiếu (làm xong trước buổi gặp 1 ngày)

| Việc | Cách kiểm | Xong |
| --- | --- | --- |
| Đúng mã bản | `git rev-parse --short HEAD` trùng mã Hải Anh khóa; `/health` của AI ghi đúng chế độ | ☐ |
| Stack lên từ đầu | `up -d --wait` rồi `check:integration` 15/15 | ☐ |
| Dữ liệu demo sạch | khôi phục bản sao lưu "demo sạch" (runbook mục 11) | ☐ |
| Ba hồ sơ trình duyệt tách biệt | Chrome profile Người báo, Nhân viên, Quản lý; mỗi hồ sơ đã đăng nhập sẵn | ☐ |
| Hồ sơ dự phòng thứ tư | người báo thứ hai cho đoạn 03:00–05:00 | ☐ |
| Video local | mở được khi **tắt Wi-Fi**; cùng mã bản; có đủ ba đoạn demo | ☐ |
| Ảnh dự phòng | ảnh gộp/hủy của Sơn và ca gần hạn của Chúc, cùng mã fixture | ☐ |
| Máy chiếu | độ phân giải, cỡ chữ trình duyệt 125%, tắt thông báo hệ điều hành | ☐ |
| Đồng hồ | bấm giờ từng đoạn theo bảng 15 phút | ☐ |
| Sổ ghi lỗi kỹ thuật | mẫu ở mục 4 | ☐ |

## 2. Khi bước trực tiếp bị chậm

1. Người đang nói giữ nguyên lời giải thích.
2. Hoàng Anh chuyển sang clip cùng phiên bản ở đúng đoạn, nói rõ "nhóm đang dùng clip dự phòng".
3. Ghi giờ, bước và hiện tượng vào sổ (mục 4). Không sửa trực tiếp trước thầy.
4. Nếu stack không lên: chạy demo từ máy dự phòng (đã kiểm cùng mã bản), hoặc dùng video toàn bộ.

## 3. Slide 8 · Kiểm thử và triển khai (13:00–14:00)

Nội dung slide (điền lại sau khi khóa bản):

- **Mã bản:** 7041c99 · Compose 5 dịch vụ · AI `baseline-v1`
- **Ca chính T01–T12:** 6 đạt · 5 chờ minh chứng · 1 chưa chạy · 0 cần sửa
- **Bộ test:** typecheck, build, CP2 9 nhóm, CP3 11 nhóm, CP4 16 nhóm, UI 76 ca, AI 29 ca: đạt
- **Vận hành đo được:** cài sạch 1 phút 32 giây · restart 21 giây · sao lưu 4 giây · khôi phục 20 giây · nâng cấp CP2 lên bản mới 12 giây, 0 khác biệt dữ liệu
- **Dự phòng:** runbook, bản sao lưu, máy dự phòng, video local

Lời nói (khoảng 60 giây):

> "Nhóm kiểm trên cùng mã bản đang trình chiếu là 7041c99. Các ca chính gồm đúng quyền ba vai, gộp và hủy gộp vẫn giữ báo cáo gốc, AI lỗi vẫn gửi được phiếu, và khôi phục dữ liệu. Bảng này ghi ca đã đạt, ca còn chờ và môi trường đã kiểm. Khi sao lưu rồi khôi phục sang một bản sao, nhóm so checksum từng báo cáo và từng ảnh, kết quả không có khác biệt. Nhóm có runbook để dựng lại, tài khoản demo và video dự phòng."

## 4. Sổ ghi trong buổi gặp

Lỗi kỹ thuật:

| Giờ | Đoạn | Bước | Hiện tượng | Đã chuyển sang | Người xử lý sau |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

Góp ý của thầy (Hải Anh và Hoàng Anh cùng ghi, mẫu G-01):

| Mã | Góp ý nhận được | Bằng chứng còn thiếu | Việc cần làm | Người sửa | Người kiểm | Hạn | Link/commit sau sửa | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G-01 | | | | | Hoàng Anh | | | |

Sau sửa: Hoàng Anh chạy lại đúng các ca T bị ảnh hưởng trên commit mới, cập nhật ảnh và clip, rồi ghi mã bản mới vào test report.

## 5. Bấm giờ bài trước hội đồng

| Đoạn | Người | Kế hoạch | Lần thử 1 | Lần thử 2 |
| --- | --- | --- | --- | --- |
| Mở bài, kiến trúc | Hải Anh | 3:00 | | |
| Người báo | Dương | 2:00 | | |
| Quản lý | Sơn | 2:00 | | |
| Xử lý và xác nhận | Dương → Sơn → Dương | 2:00 | | |
| SLA | Chúc | 1:00 | | |
| AI | Thành Lê | 1:30 | | |
| Dữ liệu và kết quả | Công Thành | 1:30 | | |
| Kiểm thử và triển khai | Hoàng Anh | 1:00 | | |
| Kết bài | Hải Anh | 1:00 | | |

Ai vắng: người thay đã tập đoạn đó (Hoàng Anh thay Dương, Chúc thay Sơn theo kế hoạch).

## 6. Câu hỏi bảo vệ của Hoàng Anh, trả lời ngắn

**Làm sao biết đúng phiên bản đang chạy?**
Mã commit trong thư mục triển khai (`git rev-parse --short HEAD`), tag image, danh sách migration trong bảng `_prisma_migrations`, và `model_version` ở `/health` của AI. Test report ghi cả bốn thứ này cho mỗi lần kiểm.

**Dựng lại, sao lưu và phục hồi mất bao lâu?**
Lần đo 17/12 trên máy QA: cài sạch có build 1 phút 32 giây, restart 21 giây, sao lưu 4 giây, khôi phục và so checksum 20 giây, nâng cấp từ CP2 lên bản mới 12 giây. Dữ liệu thử gồm 123 báo cáo, 123 Issue và 12 ảnh. Số trên máy đích sẽ được đo lại.

**Sao lưu có đúng không, hay chỉ chạy được?**
Mỗi bản sao lưu có manifest sha256 cho từng file. Sau khi khôi phục, script so checksum từng báo cáo, Issue, sự kiện, ảnh và vai; kết quả 0 khác biệt. Thêm một bước đăng nhập thật, mở một phiếu và tải ảnh, sha256 của ảnh trùng bản gốc.

**Có ca nào chưa chạy và ảnh hưởng gì?**
Theo bảng T01–T12. Ví dụ: chưa thử trên điện thoại thật nên chỉ khẳng định giao diện ở khung 390 px trong trình duyệt; chưa chạy lại evaluator nên số liệu AI trên slide của Công Thành là số của lần chạy được ghi phiên bản, chưa phải lần tái lập độc lập.

**Nếu AI chết giữa buổi demo thì sao?**
Web vẫn chạy. Gợi ý trả trạng thái tạm không khả dụng sau khoảng 3,6 giây, người báo vẫn gửi được và quản lý vẫn thấy phiếu (ca FB-01, đã chạy trên stack).
