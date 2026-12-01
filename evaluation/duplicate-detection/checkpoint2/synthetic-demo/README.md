# Bộ thực hành dữ liệu CP2 đã soạn

Toàn bộ tình huống/mô tả do trợ lý AI soạn theo yêu cầu nhóm ngày 01/12/2026. **Đây là synthetic exercise, không phải sự cố đã khảo sát hoặc nhãn độc lập của người.** Ký hiệu A1/phòng/thiết bị/ngày sửa là bối cảnh demo. Không có quan sát, sửa chữa, người đóng góp hoặc lượt đọc nào được tự nhận đã xảy ra.

## Đã chuẩn bị

- 10 cụm, mỗi cụm 4 mô tả Việt + 1 Anh: tổng 50 mô tả.
- 20 truy vấn xếp hạng, mỗi truy vấn 6 candidate: 2 diễn đạt cùng incident và 4 negative khó/khác sự cố.
- 3 truy vấn thiếu thông tin để đọc nhãn UNCERTAIN.
- 132 cặp với **nhãn tham chiếu do AI đề xuất**: 40 DUPLICATE, 84 NOT_DUPLICATE, 8 UNCERTAIN. Không phải 132 nhãn người.
- Hai người được phân công dự kiến đọc mỗi cặp: 264 lượt đọc, chia 36–40 cặp/người. Tất cả label/reason/reviewed_at trong phiếu cá nhân còn trống.
- Chạy location/category, TF-IDF, baseline-v1 và E5 ONNX thật, giữ ca lỗi thay vì chỉ chọn ví dụ đúng.

| Tình huống giả lập | Điểm cần phân biệt |
| --- | --- |
| S01 H2-03 mất sáng lần đầu | Cùng bóng chưa có nghĩa cùng lần hỏng |
| S02 H2-04 nhấp nháy cạnh đó | Cùng hành lang, khác bóng |
| S03 H2-03 tái phát sau sửa | Khác incident với S01, dù cùng thiết bị |
| S04 vòi TAP-1 nhỏ giọt | Khác điểm rò với ống bên dưới |
| S05 khớp ống dưới TAP-1 rò | Không tự gộp chỉ vì cùng lavabo |
| S06 vòi TAP-2 nhỏ giọt | Cùng phòng, khác vòi |
| S07 OC-205A mất nguồn | Khác ổ cắm/phần việc với OC-205B |
| S08 OC-205B nứt mặt che | Vỏ ổ hỏng khác lỗi cấp điện của ổ khác |
| S09 phao két WC-1 không ngắt | Khác buồng và bộ phận với WC-2 |
| S10 tay gạt WC-2 gãy | Sửa phao WC-1 không khắc phục tay gạt này |

## Gửi gì cho nhóm

### Bản đã điền theo yêu cầu nhóm

Đã tạo riêng **[7 bản nháp AI đã điền](generated/ai-filled-drafts/VastFix_CP2_7_Ban_nhap_AI_da_dien.zip)**: nhãn, lý do và câu hỏi bổ sung cho toàn bộ 264 dòng phân công (132 cặp duy nhất). Xem [index](generated/ai-filled-drafts/index.csv) để chọn đúng người nhận. [Bản tổng hợp 132 cặp](generated/ai-filled-drafts/132-cap-nhan-de-xuat-AI.csv) dành cho Công Thành, không lặp hai bản phân công.

`planned_recipient` là tên người nhận. `reviewer` ghi AI assistant, `reviewed_at` để trống, `ai_generated_at` chỉ ghi thời gian tạo nháp. Hai bản cùng cặp lấy từ một nguồn AI, nên không phải hai lượt đọc độc lập hoặc bằng chứng đồng thuận giữa người. Số lượt đọc độc lập thực tế vẫn 0. Không dùng các bản này để hoàn tất cổng pilot chính.

Sau khi xem đáp án, kiểm lại chỉ được gọi là kiểm có hỗ trợ AI. Nếu cần đo đồng thuận độc lập, dùng bộ cặp khác chưa lộ đáp án. Công cụ kiểm phiếu từ chối các dòng mang nguồn nhãn AI. Các bản trống bên dưới vẫn được giữ nguyên để tham khảo quy trình.

### Bản trống cho quy trình đọc độc lập

Gửi **[VastFix_CP2_Goi_doc_nhan.zip](generated/VastFix_CP2_Goi_doc_nhan.zip)**. ZIP chỉ có hướng dẫn, index và 7 CSV trống nhãn; không chứa đáp án AI hoặc đặc tả tình huống gợi lộ nhãn.

| Người dự kiến đọc | File | Số cặp |
| --- | --- | ---: |
| Hải Anh | 01.csv | 36 |
| Chúc | 02.csv | 38 |
| Dương | 03.csv | 38 |
| Sơn | 04.csv | 40 |
| Thành Lê | 05.csv | 40 |
| Công Thành | 06.csv | 36 |
| Hoàng Anh | 07.csv | 36 |

Mỗi người mở file của mình, đọc hai mô tả và vị trí, điền label/reason/reviewed_at thực tế rồi gửi riêng Công Thành. Không nhìn nhãn người kia hoặc đáp án AI trước khi nộp. Cột reviewer điền sẵn là **phân công**, không phải xác nhận đã đọc. Người thứ ba chỉ phân xử cặp bất đồng; giữ nguyên hai file đầu vào.

File [50-descriptions.csv](generated/50-descriptions.csv) để xem toàn bộ mô tả. Đặc tả [scenarios.json](scenarios.json), [AI reference](generated/ai-reference-DO-NOT-SEND-BEFORE-REVIEW.json) và [benchmark](generated/benchmark-ai-reference.json) dành cho soạn/demo và đối chiếu sau lượt đọc; không phát cho người đọc trước.

## Kết quả thăm dò trên chính bộ giả lập này

| Phương pháp | Query dương | Recall@3 | Recall@5 | MRR |
| --- | ---: | ---: | ---: | ---: |
| Location/category | 20 | 0.825 | 1.000 | 0.7083 |
| TF-IDF | 20 | 0.600 | 0.925 | 0.7042 |
| baseline-v1 | 20 | 0.875 | 1.000 | 0.8917 |
| E5 multilingual nhỏ, ONNX CPU | 20 | 1.000 | 1.000 | 0.9500 |

E5 gọi HTTP thật và kiểm version/ID/score/order theo contract. Threshold 0.35 giữ nguyên; không tune trên bộ này. Candidate chỉ có 6 lựa chọn đã chọn sẵn, nên Recall@5 dễ cao. Đây không phải tìm kiếm trên toàn DB hoặc holdout độc lập; không so trực tiếp với bảng CP1 khác mẫu và không gọi là độ chính xác ngoài campus. Nguồn nhãn là AI_PROPOSED_SYNTHETIC_REFERENCE, số nhãn người vẫn 0.

## Các ca để giải thích cho thầy

1. **Lần cũ và tái phát:** baseline và E5 đều từng xếp lần H2-03 hỏng sau sửa lên đầu cho câu hỏi về lần chưa sửa. Dù đúng mã đèn, gộp như vậy sẽ nhầm incident.
2. **Chiều ngược của tái phát:** E5 xếp lần cũ trước lần tái phát H2-03 trong một truy vấn Việt; có ngày sửa trong câu vẫn chưa bảo đảm hiểu đúng diễn biến.
3. **Hai vòi sát nhau:** baseline nhầm TAP-1 với TAP-2 ở hai truy vấn Việt. Vị trí cùng phòng và từ “nhỏ giọt” không đủ thay cho mã vòi/chậu trái-phải.
4. **Chưa biết bóng nào:** câu “đèn hành lang tầng 2 không sáng” không chỉ rõ mã và lần sửa; giữ UNCERTAIN với các đèn/đợt hỏng phù hợp. Gợi ý AI không phải xác nhận trùng.
5. **Chưa biết điểm rò:** câu “khu lavabo có nước rỉ” thiếu thông tin miệng vòi/khớp ống/chậu trái-phải. Hỏi thêm ảnh và điểm rò trước khi gộp.

Chi tiết query/top1 sai nằm trong `benchmark-ai-reference.json`; ba câu thiếu thông tin có `uncertain_outputs`, được chạy thật nhưng loại khỏi metric dương/âm. Báo cáo không che các lỗi này.

## Tái tạo

Từ repo root, dùng môi trường Python đã có dependencies của AI service:

```bash
python evaluation/duplicate-detection/checkpoint2/build_synthetic_pack.py
python evaluation/duplicate-detection/checkpoint2/fill_synthetic_proposals.py
python evaluation/duplicate-detection/checkpoint2/benchmark_synthetic.py --e5-url http://127.0.0.1:8000
python -m pytest -q evaluation/duplicate-detection
```

Nếu chưa bật E5, bỏ `--e5-url` để chỉ đo ba phương pháp local; output ghi E5 NOT_RUN. File công bố lần này dùng E5 Docker ở cổng thử 18482, model `multilingual-e5-small-q8-v1`; không phụ thuộc cổng đó trên máy người khác.

## Ranh giới với pilot chính

`dataset/pilot.json`, contributions-received và nhãn người của pipeline chính được giữ nguyên. Importer vẫn từ chối tự đưa synthetic vào pilot đã xác minh. Nếu nhóm sử dụng bộ giả lập để review, báo cáo phải giữ nguồn AI/synthetic; kết quả người đọc sau này chỉ là nhãn người trên dữ liệu giả lập, không biến thành quan sát thực địa.

Bộ này giúp thử phần mềm và tập đọc nhãn ngay. Nó chưa thay thế việc nhóm thực sự đọc độc lập hoặc dữ liệu có nguồn theo kế hoạch đã thống nhất.


## Công Thành kiểm các file trả về

Lưu riêng các CSV nhóm đã điền vào một thư mục, giữ bản gốc; chọn CSV UTF-8 khi xuất từ Excel. Chạy:

```bash
python evaluation/duplicate-detection/checkpoint2/check_synthetic_reviews.py --reviews-dir data/private/returned-synthetic-reviews --output data/private/returned-synthetic-review-status.json
```

Công cụ không đọc đáp án AI, kiểm người được phân công, cặp/đoạn văn nguyên gốc, label/reason/timestamp có timezone, cặp thiếu hoặc bị nộp lặp. Nếu hai người khác nhãn, nó giữ nguyên cả hai và ghi người thứ ba dự kiến đọc lại; không tự hòa giải. Chưa điền nhãn/thời gian thì không tính là đã đọc. Kết quả kiểm trên gói hiện tại là 0/264 lượt đọc, còn chờ nhóm.
