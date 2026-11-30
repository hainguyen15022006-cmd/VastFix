# Gán nhãn độc lập — quy trình

Mỗi reviewer nhận một bản packet riêng chỉ gồm query, candidates, mô tả, thời gian và vị trí cần thiết. Không đưa `incident_key`, labels CP1, nhãn tác giả, nhãn reviewer còn lại, hay kết quả AI. Lưu mỗi lượt trong file riêng; không xem/ghép file kia trước khi nộp.

`reviewer-template.csv` là header mẫu chưa có nhãn. Sao chép thành file riêng cho reviewer, đặt quyền truy cập phù hợp và chỉ gửi các case được phân công. Ghi thời gian nộp thực tế; không điền trước tên/ngày như thể đã review. `assignments.csv` chỉ là phân công dự kiến theo bảng checkpoint, trạng thái đang chờ dữ liệu và người thật thực hiện.

Sau khi hai bản được khóa, chạy `agreement.py` để tính thống kê trước phân xử. Nếu thiếu cặp đủ điều kiện, kết quả là `NOT_CALCULATED`. Sau đó mới chuyển các bất đồng cùng hai nhãn gốc sang `adjudication/adjudication-template.csv` cho adjudicator thứ ba. Không sửa file nhãn gốc.

## Nhãn

- `DUPLICATE`: cùng đối tượng bị ảnh hưởng và cùng một lần sự cố.
- `NOT_DUPLICATE`: có đủ dữ kiện chứng minh khác đối tượng hoặc khác occurrence.
- `UNCERTAIN`: thiếu thông tin để kết luận; không được tính là negative.

Reason ngắn, nêu căn cứ. `reviewed_at` là ISO 8601 timezone-aware do reviewer ghi lúc hoàn tất.
