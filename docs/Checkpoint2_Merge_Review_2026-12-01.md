# Kiểm tra trước khi hợp nhất CP2

Ngày 01/12/2026, giờ Việt Nam. Bản kiểm tra: `faf441aa7bbfbc7b8f3426fd2fc011d91c416fa8` trên `finircp2`. Main tại thời điểm kiểm tra: `6e33c1bbbf74fbf289c2d3a43e2df258686990d3`.

**Kết luận: đủ điều kiện hợp nhất phần kỹ thuật CP2 vào main.** Không phát hiện lỗi chặn hợp nhất trong phạm vi kiểm tra dưới đây. Theo yêu cầu Hải Anh, phần pilot tiếp tục để chờ; hợp nhất mã nguồn không đồng nghĩa nghiệm thu toàn bộ checkpoint hoặc có nhãn người.

## Kiểm tra lại trên bản cuối

| Hạng mục | Kết quả |
| --- | --- |
| Production build và TypeScript | PASS |
| UI Chrome | 69/69 PASS; gồm các kiểm thử fixture và route |
| Ba vai với DB, session, ảnh và giao diện thật | 9/9 nhóm PASS; PostgreSQL tạm riêng, AI tắt có chủ đích để kiểm fallback |
| Gộp/hủy gộp và thao tác đồng thời | 12/12 nhóm PASS; giữ nguyên Report gốc, một giao dịch thắng khi tranh chấp |
| Upload, quyền đọc, liên kết và lưu ảnh | 9/9 nhóm PASS |
| Workflow API | PASS: quyền, trạng thái, minh chứng, event/version, cạnh tranh ghi, phân trang |
| AI unit | 18/18 PASS |
| Evaluation/pilot tooling và gói nháp AI | 45/45 PASS |
| Cấu hình SMTP | 4/4 PASS |
| Kiểm định bản thay đổi | `git diff --check` PASS; chỉ `.env.example` được theo dõi, không đưa tệp môi trường riêng vào Git |
| Đối chiếu bằng chứng kỹ thuật trước đó | 123/123 tệp nguồn có hash trùng manifest đã kiểm chứng |
| Lịch sử đóng góp | Có đủ 7 commit nguồn của các thành viên trong lịch sử `finircp2` |

Các suite dùng bản build từ đúng commit nêu trên và cơ sở dữ liệu thử tách riêng. Không reset/migrate cơ sở dữ liệu đang làm việc của nhóm. Hai lần thử khởi động kiểm tra ban đầu cần sửa cấu hình môi trường thử (đường dẫn import Python và thư viện Next đặt ngoài thư mục build); các lượt đạt trong bảng dùng cấu hình đã sửa, không sửa mã sản phẩm để vượt kiểm tra.

## Các giới hạn được giữ nguyên

- Pilot chính vẫn 0 cụm, 0 báo cáo, 0 nhãn người; trạng thái PENDING/NOT_RUN và metrics null. D01 tiếp tục chờ.
- Gói 7 bản đã điền là nhãn đề xuất của một nguồn AI trên dữ liệu giả lập. Không tính thành hai lượt đọc độc lập, không tính mức đồng thuận giữa người.
- Không chạy lại Docker/E5 trong lượt kiểm tra này. Bằng chứng Docker/E5/migration trước đó nằm trong [bản kiểm chứng CP2](Checkpoint2_Final_Verification.md); các tệp nguồn được ghi hash trong manifest đều giữ nguyên.
- Chưa kiểm trên Safari/iOS, điện thoại thật, máy Windows vật lý thứ hai hoặc tải lớn. Supervisor chưa nghiệm thu.

Sau hợp nhất, nhóm lấy bản mới từ main và dùng [bàn giao CP2](Checkpoint2_Final_Handoff.md) để chạy/demo. Phần pilot sẽ bổ sung sau trên nhánh riêng và tiếp tục giữ đúng nguồn dữ liệu/nhãn.
