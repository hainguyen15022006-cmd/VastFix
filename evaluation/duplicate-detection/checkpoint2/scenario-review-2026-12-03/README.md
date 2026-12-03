# Bộ tình huống C01-C10 và nhãn tham khảo

Hải Anh xác nhận ngày 03/12/2026 rằng nhóm chọn bộ tình huống và bản nhãn tham khảo này. Bộ được lưu riêng để cả nhóm dùng cùng phiên bản. **Đây là dữ liệu giả lập và nhãn đề xuất; chưa phải quan sát thực địa hoặc hai lượt gán nhãn độc lập.** Việc chọn bộ này không hoàn tất D01 hay nghiệm thu toàn bộ CP2.

## Mở file nào

- [Excel 10 tình huống, 50 mô tả](descriptions/VastFix_A21_2H_C01_C10_Ban_rut_gon.xlsx): mã C01-C10, 40 câu Việt và 10 câu Anh, 5 cụm ở A21 và 5 cụm ở 2H.
- [Excel 980 cặp nhãn tham khảo](label-proposals/VastFix_C01_C10_Nhan_tham_khao.xlsx): hai mô tả, nhãn đề xuất, lý do và cột để nhóm tự kiểm. Bộ lọc đã bật trong tệp Excel.
- [7 file mô tả riêng](descriptions/Danh_sach_file.csv) và [7 file nhãn để từng bạn kiểm](label-proposals/Danh_sach_file.csv).
- [Gói mô tả để tải/gửi nhóm](downloads/VastFix_A21_2H_C01_C10_Ban_rut_gon_03-12-2026.zip), [gói nhãn tham khảo](downloads/VastFix_C01_C10_Goi_nhan_tham_khao_03-12-2026.zip).
- [Kết quả kiểm tra chi tiết](label-proposals/KET_QUA_KIEM_TRA_LAI_03-12-2026.txt).

Các cột tác giả, thông tin nguồn, loại nguồn và cụm tham chiếu đã được lược khỏi bản mô tả gửi nhóm theo yêu cầu. Trạng thái giả lập/chưa khảo sát vẫn được giữ trong hướng dẫn và manifest. Các vai sinh viên/bảo vệ/lao công là nhân vật của tình huống, chưa phải người đã cung cấp thông tin thực tế. Thông tin hai tòa đều có 8 tầng do Hải Anh cung cấp; vị trí cụ thể và lỗi trong dữ liệu chưa được khảo sát.

## Phạm vi nhãn và cách sử dụng

- 20 truy vấn: một câu Việt và một câu Anh mỗi cụm, đối chiếu 49 mô tả còn lại. Tổng 980 cặp có hướng, gồm 80 `DUPLICATE` và 900 `NOT_DUPLICATE`.
- Đây không phải toàn bộ 1.225 cặp không thứ tự của 50 mô tả; 980 cặp có hướng tương ứng 790 cặp không thứ tự khác nhau.
- Nhãn được đề xuất theo bối cảnh tình huống. `label_origin=ASSISTANT_PROPOSED_SCENARIO_REFERENCE`, `human_review_status=NOT_REVIEWED`; các ô người kiểm, thời điểm và câu trả lời của nhóm còn trống.
- Mỗi cặp được gửi hai người xem: 1.960 dòng phân công trong 7 CSV. Hai bản nhãn có sẵn là bản sao từ **một nguồn đề xuất**, không phải hai lần đọc độc lập. Không tính Cohen's kappa hoặc tỷ lệ đồng thuận giữa người từ hai bản sao này.
- C01/C03 được phân biệt nhờ lịch sử lần sửa đã hoàn tất trong kịch bản. C06/C07 được phân biệt nhờ giả định hai điểm rò có nguyên nhân độc lập. Nếu thiếu căn cứ trong tình huống thật, giữ “chưa chắc” và hỏi thêm.
- Hiện chỉ có một câu Anh/cụm, nên không có ứng viên trùng Anh-Anh. Đánh giá riêng nhóm Anh-Anh phải ghi chưa đủ dữ liệu/N/A. Bộ này cũng chỉ có hai loại demo, chưa đại diện đầy đủ 4-6 loại của đề tài cuối kỳ.

Người nhận mở CSV/Excel để kiểm lại và tự ghi câu trả lời thực tế. Khi đã xem đáp án, lượt kiểm là kiểm có hỗ trợ; muốn đánh giá độc lập cần một đợt chưa xem đáp án. Giữ bản gốc và tạo đợt mới khi thay dữ liệu hoặc bổ sung quan sát có nguồn kiểm chứng.

Không nhập bộ này thành `HUMAN_REVIEWED` hoặc ghi đè `../dataset/pilot.json`, `../dataset/contributions-received.csv`, raw labels và kết quả pilot chính. Quy trình pilot độc lập vẫn ở [FINISH_PILOT](../FINISH_PILOT.md).

## Kiểm tra lại trên máy khác

Từ repo root, dùng Python 3.10 trở lên; không cần cài thêm thư viện:

```sh
python3 evaluation/duplicate-detection/checkpoint2/scenario-review-2026-12-03/verify.py
```

Trên Windows có thể dùng `py -3` thay `python3`. Lệnh chỉ đọc dữ liệu, kiểm checksum, số lượng, ID, nội dung Excel/CSV, phân công và trạng thái nhãn. Nó không tạo đóng góp, không ghi người đọc/thời gian, không thay nhãn và không chạy đánh giá chất lượng AI. Kết quả đạt chứng minh tính nhất quán của gói tham khảo trong phạm vi nêu trên.

`files.sha256.json` ghi hash các tệp trong snapshot này. Hai ZIP giữ đúng gói đã gửi; các báo cáo kiểm lại được lưu thêm ở thư mục đã giải nén. Khi có kết quả người thật, lưu riêng theo quy trình thay vì sửa ngầm snapshot đã chốt.
