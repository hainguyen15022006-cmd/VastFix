# CP2 — Pilot dữ liệu và đánh giá trùng

Thư mục này mở rộng quy trình CP1, đồng thời giữ nguyên các tệp CP1 tại thư mục cha. Mục tiêu là thu thập pilot có nguồn gốc kiểm tra được, tổ chức hai lượt gán nhãn độc lập, tách cụm trước khi đo và so sánh công bằng các cách xếp hạng.

## Trạng thái dữ liệu tại lúc chuẩn bị

- Dữ liệu CP1: 41 mô tả, 22 case, toàn bộ nguồn `SYNTHETIC_CODEX_2026-11-19`; bản gốc và bản `AI_REVIEWED` được giữ nguyên.
- Nhãn CP1: bản được AI rà có 14 case `AI_REVIEWED` và 8 `UNCERTAIN`; không có case `HUMAN_REVIEWED`.
- Pilot thực địa/đóng góp nhóm trong repository: chưa có bản ghi nào. Không tính fixture CP1 hoặc scenario draft là quan sát thực hay đóng góp đã nhận.
- Ba scenario draft cho Công Thành được tách riêng, ghi rõ là ví dụ do trợ lý soạn, chưa xác minh và chưa được tác giả/reviewer chấp thuận.
- Vì chưa có đóng góp thật và nhãn người, các chỉ số trên fixture AI-reviewed chỉ là kết quả kỹ thuật thăm dò. Không dùng để nghiệm thu chất lượng mô hình.

## Cấu trúc

- `dataset/pilot.schema.json`: schema cho cluster, mô tả và query/candidate case.
- `dataset/contribution-template.csv`: mẫu một dòng cho mỗi mô tả; điền 5 dòng trở lên cho mỗi cụm.
- `dataset/contributions-received.csv`: hiện chỉ có header; không ghi nhận đóng góp chưa có bằng chứng.
- `dataset/pilot.json`: vị trí canonical của pilot; hiện có 0 cluster, 0 report và 0 case.
- `dataset/contribution-status.csv`: tiến độ theo người đóng góp, hiện `NOT_RECEIVED`.
- `dataset/scenario-drafts.json`: ba cụm scenario tách khỏi pilot; cần người phụ trách xem và xác nhận trước khi dùng.
- `provenance/README.md`: quy tắc nguồn, xác minh, riêng tư và phân loại observed/scenario/synthetic.
- `labels-raw/`: mẫu nhãn riêng cho từng reviewer; không gộp trước khi cả hai nộp.
- `adjudication/`: mẫu phân xử của reviewer thứ ba, chỉ dùng cho cặp bất đồng.
- `splits/`: seed, thuật toán chia theo cụm và manifest thử trên fixture CP1.
- `results/`: kết quả baseline chạy cục bộ và tham chiếu E5 do Thành Lê ghi trên nhánh runtime.
- `future-clusters.csv`: 22 chủ đề mở rộng dạng kế hoạch, không phải sự cố đã xảy ra.
- `compare_methods.py`: location/category, TF-IDF và xếp hạng CP1 baseline trên cùng case/candidate list.
- `prepare_splits.py`: tạo split theo cụm, lọc candidate ngoài split và báo số lượng; không đưa `incident_key` hoặc nhãn vào mô hình.
- `agreement.py`: Cohen's kappa cho hai file reviewer độc lập; trả trạng thái không tính được khi dữ liệu ít hoặc lệch lớp.
- `prepare_pilot.py`: kiểm tra/import CSV; không tạo hay điền dữ liệu thay thành viên.
- `validate_labels.py`: kiểm tra phân công, raw labels, timestamp, case references và adjudication.

## Quy trình đóng góp

1. Mỗi thành viên điền biểu mẫu bằng thông tin tối thiểu cần để phân biệt đối tượng, vị trí và lần sự cố. Không đưa email, số điện thoại, tên người báo hay ảnh có thông tin cá nhân.
2. Chọn đúng `data_origin`: `observed` chỉ khi người đóng góp trực tiếp quan sát/được phép ghi nhận; `scenario` cho tình huống giả lập; `synthetic` cho ví dụ tạo nhằm thử kỹ thuật. Scenario và synthetic không được mô tả là sự cố đã quan sát.
3. Ghi nguồn tham chiếu và thời điểm quan sát theo múi giờ ISO 8601 nếu là `observed`. Nếu chưa biết thời điểm, để trống và ghi rõ trong `source_reference`; không tự đặt thời gian.
4. Mỗi cụm mục tiêu có ít nhất 4 diễn đạt tiếng Việt và 1 tiếng Anh, cùng một hard negative gần đó. Hard negative ghi thành cluster riêng và phải có căn cứ cho thấy đây là đối tượng/sự cố khác; nếu chưa đủ căn cứ, gán `UNCERTAIN`.
5. Người điều phối kiểm tra quyền sử dụng, vị trí, đối tượng, thời điểm và nguồn. Chỉ chuyển trạng thái sang `RECEIVED`/`VERIFIED` khi có bằng chứng.
6. Gán hai reviewer độc lập theo `labels-raw/assignments.csv`. Mỗi reviewer nhận packet không chứa `incident_key`, nhãn tác giả, hoặc nhãn người kia. Reviewer nộp file riêng; sau đó mới đối chiếu. Người thứ ba chỉ phân xử bất đồng.

## Chạy các bước

Từ repository root, với Python 3.13 và dependencies của AI service đã cài:

```powershell
python evaluation/duplicate-detection/checkpoint2/prepare_splits.py
python evaluation/duplicate-detection/checkpoint2/compare_methods.py
python -m pytest -q evaluation/duplicate-detection/checkpoint2
python -m pytest -q evaluation/duplicate-detection
Push-Location ai-service
..\.venv\Scripts\python.exe -m pytest -q tests/test_contract.py
Pop-Location
```

`compare_methods.py` mặc định chạy fixture AI-reviewed CP1; kết quả không phải pilot. Adapter `--e5-url http://127.0.0.1:8000` kiểm tra `/health` xác nhận model version rồi gửi tới E5 runtime đúng query/candidate request đã dùng cho local baseline/TF-IDF; response contract và metric được ghi riêng. Dùng runtime source tại commit `7e3dbc5e342a8da664e8c64296748f4ff4483959` trong detached worktree, cấu hình threshold `0.35`, model dir theo `ai-service/model-manifest.json`, rồi chạy `compare_methods.py --e5-url ...`. Không checkout lên nhánh teammate.

E5 chưa chạy được trong workspace audit: `onnxruntime`/`tokenizers` chưa cài, model files `model_quantized.onnx` (118,308,185 bytes) và `tokenizer.json` (17,082,730 bytes) không có. Không tải model tự động. Vì thiếu dependency và model, output giữ `NOT_RUN`; artifact của Thành Lê nằm riêng dưới `results/e5-owner-reference.json`, không xem là kết quả tái lập local.

`--reviewed-only` của evaluator CP1 chỉ chọn `HUMAN_REVIEWED`; chạy trên dữ liệu hiện tại phải cho 0 case và metric `null`. Không thay cờ này bằng cách coi nhãn AI là nhãn người.

## Nhập đóng góp và kiểm tra reviewer

Thành viên điền `dataset/contributions-received.csv` theo header `contribution-template.csv`, mỗi mô tả một dòng. Chạy từ repository root:

```powershell
python evaluation/duplicate-detection/checkpoint2/prepare_pilot.py
```

Importer yêu cầu tối thiểu 10 cluster, 5 mô tả/cluster (ít nhất 4 tiếng Việt + 1 tiếng Anh), category code (hoặc `UNKNOWN` rõ ràng), hard-negative reference hợp lệ, location/source/author, trạng thái `RECEIVED` + `VERIFIED`, và thời gian có timezone cho `observed`. `synthetic` bị từ chối khỏi pilot; `scenario` vẫn được đánh dấu rõ và không báo cáo như quan sát thật. Khi validation lỗi, lệnh exit khác 0 và không ghi đè `pilot.json`.

Raw label CSV cần các cột trong `labels-raw/reviewer-template.csv`, gồm `cluster_id`, cặp report, reviewer và `reviewed_at` ISO-8601 có timezone. Sau khi có pilot cases và hai file raw độc lập, chạy `validate_labels.py`; kết quả phân biệt lỗi cấu trúc với `readiness=PENDING`, incomplete reviewer pairs và bất đồng chưa adjudicate. Kappa chỉ chạy với cùng pair keys của hai reviewer khác nhau; `UNCERTAIN` giữ lớp riêng.

## Chia tuning/evaluation

`prepare_splits.py` chia CP1 `incident_key` hoặc pilot `cluster_id` bằng SHA-256 với seed cố định vào train/tuning/evaluation (60/20/20 theo bucket). Mọi report của cùng cluster thuộc đúng một split; case chỉ giữ candidate cùng split với query. Case/candidate bị lọc và uncertain được thống kê, không chuyển thành negative. Script chỉ xuất manifest ID và count; nó không truyền cluster key, reviewer, nhãn hoặc adjudication tới scorer. `--data .../dataset/pilot.json` tạo manifest pilot. Dưới 20 query `HUMAN_REVIEWED` đủ candidate sẽ kèm cảnh báo; CP1 smoke test hiện chỉ có 1 query dương còn candidate ở evaluation split và 0 query người.

Manifest trên CP1 là kiểm tra kỹ thuật trên dữ liệu synthetic/AI-reviewed, không phải tập đánh giá pilot. Hiện số case dương đủ nhãn ở evaluation split quá ít để báo metric. Không tuning threshold trên tập evaluation. Khi có pilot thật, đóng băng phiên bản dữ liệu và labels trước khi tạo manifest mới.

## Định nghĩa và hạn chế

`DUPLICATE` cần cùng đối tượng bị ảnh hưởng và cùng lần sự cố. `NOT_DUPLICATE` chỉ khi có thông tin đủ loại trừ quan hệ sự cố; cùng khu vực/category/keyword không đủ. `UNCERTAIN` là nhãn riêng, loại khỏi metric nhị phân và không đổi thành negative. `AI_REVIEWED` và `HUMAN_REVIEWED` luôn tách biệt. Score là thứ tự gợi ý, không phải xác suất đã hiệu chuẩn hay quyết định merge.

Pilot chưa có dữ liệu thực, reviewer chưa nộp nhãn, chưa tính kappa và chưa có kết quả holdout từ nhãn độc lập. Các scenario draft chỉ minh họa định dạng. Thống kê fixture nhỏ, thiên lệch và được chọn thủ công; không đại diện phân phối sự cố USTH.
