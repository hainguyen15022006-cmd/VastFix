# CP4 · Hướng dẫn demo trên bản tích hợp

Dựng và seed project riêng `vastfix-cp4` bằng [runbook](CP4_Runbook.md) §3–5. Dùng phiên riêng cho người báo, nhân viên và quản lý. Các phiếu `[CP4-QA]`, vị trí demo và lịch SLA dùng cho diễn tập.

| Phần | Thao tác | Điểm cần chỉ ra |
| --- | --- | --- |
| Gửi và theo dõi | Người báo chọn tòa/tầng/khu, nhập mô tả đèn hỏng, mở gợi ý rồi theo dõi | Người báo thấy lý do gợi ý và nhận cập nhật. Dùng phiếu mới nếu là thiết bị hoặc lần hỏng khác. |
| Quản lý | Gộp hai Report cùng sự cố, mở chi tiết gốc, rồi hủy gộp và phân công | Source giữ mô tả, vị trí và ảnh. Quyền xem ảnh phụ thuộc vai và quan hệ với phiếu. |
| Nhân viên và phản hồi | Nhân viên cập nhật, tải minh chứng, gửi duyệt. Quản lý đóng. Người báo mở thông báo và gửi phản hồi | Phản hồi gắn với lần đóng hiện tại. Khi báo tái phát, Issue mới liên kết ca cũ. |
| Hạn và nhắc việc | Bật SLA theo runbook. Tiếp nhận phiếu mới, mở phần hạn và thử một lượt job trên project demo | Hạn theo giờ Việt Nam và độ ưu tiên. Nếu dùng chính sách mặc định, nói rõ lịch là minh họa. |
| Tra cứu | Tìm mô tả tiếng Việt không dấu, thử bộ lọc ở danh sách và bản đồ | Đối chiếu phạm vi và số lượng. Vị trí trong nhà dùng tòa/tầng/khu vực. |
| Khi AI gián đoạn | Dùng `check:integration --fallback` trên project demo, sau đó bật lại AI | Người báo vẫn gửi được phiếu khi gợi ý tạm không khả dụng. |
| Bằng chứng vận hành | Mở báo cáo QA, cho xem kết quả migrate, backup và restore | Nêu dùng fixture, ghi mã bản và kết quả thực sự đã chạy. |

Nếu trình diễn cho thầy trong CP5, dùng luồng chính gửi, gộp/hủy, giao việc, minh chứng và phản hồi. Giữ màn hình SLA, bản đồ và dữ liệu cho phần hỏi đáp. Đánh giá AI trình bày cùng tên bộ dữ liệu và phạm vi nhãn đã xác nhận.
