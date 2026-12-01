# Hoàn tất pilot CP2

Hiện chưa có đóng góp hoặc nhãn người. Các file trong `forms/` là biểu mẫu trống cho 7 thành viên (10 cụm/50 dòng dự kiến), **không phải 50 mô tả đã nhận**. `forms/index.csv` chỉ ra file của từng bạn. Công Thành có 4 cụm, mỗi người khác 1 cụm.

## 1. Thu nhận

Mỗi cụm điền 4 mô tả Việt và 1 Anh, cùng đối tượng/lần hỏng; vị trí trong nhà đủ tòa/tầng/khu vực/chi tiết. Điền category hoặc UNKNOWN, nguồn và hard-negative cluster khác có trong bộ nhận. `observed` cần quan sát thật và thời điểm có timezone; `scenario` là tình huống được người tham gia xác nhận và phải giữ nhãn nguồn này. Không biến ví dụ AI hoặc ảnh diễn tập thành quan sát/sửa chữa thật.

Công Thành tổng hợp các dòng vào `dataset/contributions-received.csv`, giữ nguồn từng dòng và chỉ chuyển RECEIVED/VERIFIED sau khi đã kiểm. Không đưa email/số điện thoại hoặc thông tin người ngoài vào dữ liệu. Các mô tả AI hiện có vẫn ở file riêng và không được tự nhận là đóng góp của các bạn.

```bash
python evaluation/duplicate-detection/checkpoint2/prepare_pilot.py
```

Lệnh hiện phải từ chối do 0/10 cụm, không ghi đè pilot. Khi đủ dữ liệu, giữ bản gốc CSV rồi chốt phiên bản.

## 2. Tạo ca và gói cho hai người đọc

```bash
python evaluation/duplicate-detection/checkpoint2/pilot_workflow.py packets --output data/private/pilot-round-1
```

Tạo hai query/cụm ưu tiên Việt/Anh, candidate là các mô tả khác, không sinh nhãn. Có assignments, `packets/`, `reviewer-index.json` và `raw-templates/` cho từng reviewer. Packet không chứa nhãn, tác giả hoặc cluster của candidate. Dùng report UUID đã cấp trong biểu mẫu, không đổi thành tên gợi lộ cụm. Khi tăng dữ liệu, có thể đặt `--queries-per-cluster`; ghi chính sách candidate này trong báo cáo.

Mỗi người tự điền label/reason/reviewed_at của mình; hai người không xem nhãn nhau. Copy file đã hoàn thành vào thư mục raw riêng, giữ nguyên cả hai bản. Timestamp là thời điểm đọc thật. UNCERTAIN giữ nguyên, không coi là negative. Người thứ ba chỉ giải quyết cặp bất đồng trong bản adjudication riêng.

```bash
python evaluation/duplicate-detection/checkpoint2/validate_labels.py --pilot data/private/pilot-round-1/pilot-cases.json --assignments data/private/pilot-round-1/assignments.csv --labels-dir data/private/pilot-round-1/raw --adjudications data/private/pilot-round-1/adjudication.csv
```

Lệnh trả PENDING khi thiếu bất kỳ cặp nào, kể cả cặp/case không có dòng raw nào. Một trường HUMAN_REVIEWED tự điền không thay thế hai nhãn độc lập. Tính agreement bằng `agreement.py` trên hai file trước hòa giải; mẫu nhỏ/thiếu biến thiên không có kappa hợp lệ phải ghi N/A.

## 3. Chốt nhãn thành bản mới

```bash
python evaluation/duplicate-detection/checkpoint2/pilot_workflow.py finalize --data data/private/pilot-round-1/pilot-cases.json --assignments data/private/pilot-round-1/assignments.csv --labels-dir data/private/pilot-round-1/raw --adjudications data/private/pilot-round-1/adjudication.csv --output data/private/pilot-round-1/pilot-reviewed.json
```

Không ghi đè raw/cases. Chỉ tạo HUMAN_REVIEWED sau khi đủ hai reviewer đúng phân công và giải quyết bất đồng; expected relationships phải khớp raw/adjudication.

## 4. Đánh giá và lưu bằng chứng

```bash
python evaluation/duplicate-detection/checkpoint2/evaluate_pilot.py --data data/private/pilot-round-1/pilot-reviewed.json --assignments data/private/pilot-round-1/assignments.csv --labels-dir data/private/pilot-round-1/raw --adjudications data/private/pilot-round-1/adjudication.csv --e5-url http://127.0.0.1:8000 --output data/private/pilot-round-1/results.json
```

Lệnh kiểm lại raw labels, chia theo cụm và đo location/category, TF-IDF, baseline và E5 thật nếu có URL. Không đưa cluster/nhãn/reviewer vào scorer. UNCERTAIN bị loại khỏi phép đo cặp; query dương mất positive sau split không bị biến thành query âm. Có số query/mẫu số, Precision cho gợi ý không rỗng, ca negative vẫn có gợi ý, cấu hình và cảnh báo dưới 20 query dương có nhãn người ở evaluation. Pilot nhỏ chỉ hỗ trợ kết luận sơ bộ.

Giữ cùng reference time/candidate list khi so sánh, ghi giả định thời gian scenario. Chọn threshold trên `--split tuning`, giữ evaluation riêng. Model/threshold mặc định của nhánh là baseline-v1 / 0.35 / timeout 5 giây; E5 có overlay riêng và model manifest, không đổi nhãn để nâng điểm.

Sau khi kiểm quyền sử dụng, chép snapshot đã chốt, raw labels, adjudication, split, output và checksum vào thư mục phiên bản có thể chia sẻ trong repo. Giữ dữ liệu nhạy cảm ngoài Git. Không dùng kết quả fixture CP1 làm pilot hoặc nhãn người.
