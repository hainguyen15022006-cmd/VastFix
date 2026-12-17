# Hoàng Anh · 2 cụm dữ liệu CP3 (MẪU TRỐNG)

**Trạng thái: WAITING. Đây là biểu mẫu trống, không phải dữ liệu đã thu.** Cột giống biểu mẫu CP2 (`evaluation/duplicate-detection/checkpoint2/forms/`) để importer của Công Thành dùng lại. Mỗi cụm 6 dòng: 4 mô tả Việt + 2 mô tả Anh, cùng một lần hỏng của cùng đối tượng. `report_id` để trống, Công Thành cấp khi nhận.

## Một cụm hợp lệ cần có (trang 37)

- Một lần hỏng thật của một đối tượng/nhóm nguyên nhân xác định. Ưu tiên A21/2H.
- Nguồn (`source_reference`): ai/kênh nào ghi nhận, có thể kiểm lại. Không ghi email/số điện thoại hoặc thông tin người ngoài.
- Vị trí đủ tòa/tầng/khu vực/chi tiết, đã xác minh tại chỗ. Không tự đặt tên phòng.
- `observed_at` là thời điểm quan sát thật, có múi giờ (ví dụ `2026-12-11T09:30:00+07:00`). `data_origin=observed` chỉ khi thật sự quan sát; tình huống được người tham gia xác nhận ghi `scenario`.
- Trạng thái trước/sau sửa và quyền dùng tư liệu: ghi ở cột `notes`.
- Các mô tả là cách viết lại cùng sự kiện, không tính thành nhiều quan sát độc lập.
- Nên có ít nhất một hard negative: cùng khu vực nhưng khác thiết bị/nguyên nhân/lần hỏng (`difficult_negative_cluster_id` trỏ cụm có thật).
- Giữ `DRAFT`/`NOT_VERIFIED`; Công Thành kiểm nguồn rồi mới đổi.

## Không làm

- Không dùng mô tả do AI soạn hoặc bộ C01-C10 làm quan sát thật.
- Không điền nhãn, người đọc hay thời gian đọc thay người khác. Hoàng Anh không đọc nhãn cụm do chính mình góp.
