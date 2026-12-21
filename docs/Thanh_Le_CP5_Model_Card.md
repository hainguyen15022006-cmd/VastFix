# VastFix CP5 · Model card và vận hành AI

## Phạm vi và phiên bản

Thành Lê phụ trách dịch vụ AI. Hải Anh xác nhận phiên bản và quyền truy cập, Hoàng Anh kiểm trên máy đích, Công Thành quản lý tập đánh giá và phép chạy độc lập. Bản triển khai dựa trên `main` `7041c997fb3e7d0e3171e6234460f502d5f71aaf`. Khi dựng, ghi lại kết quả `git rev-parse HEAD`, ID image và cấu hình Compose của bản thực tế. Nhóm xác nhận commit phát hành trước khi khóa demo.

Mô hình `Xenova/multilingual-e5-small`, revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`, chạy ONNX lượng tử hóa trên CPU với hai luồng nội bộ và giới hạn 512 token. Phiên bản báo qua HTTP là `multilingual-e5-small-q8-v1`. [Manifest chứa SHA-256 và kích thước chính xác của tokenizer và weights](../ai-service/model-manifest.json). Script `prepare_model.py` và service đều xác minh file. File model được mount chỉ đọc.

| Cấu hình đề xuất cho demo CP5 | Giá trị |
| --- | --- |
| Chế độ model | `e5` |
| Gợi ý trùng | `multisource`, `/v2/duplicates`, ngưỡng `0.35` |
| Gom nhiều nguồn | Lấy điểm nguồn cao nhất theo Issue hiệu lực, tối đa 5 Issue |
| Phân loại | Ngưỡng `0.85`, margin `0.08`, prototype là tên loại VI/EN từ catalog active |
| Giới hạn | Web tối đa 50 Issue, 4 nguồn mỗi Issue, 200 nguồn tổng. API v2 giới hạn mô tả 5.000 ký tự. Phân loại tối đa 20 loại, 20 prototype bổ sung mỗi loại |
| Cache và timeout | 2.048 embedding trong bộ nhớ theo nội dung và model. Hai proxy web đợi tối đa 5 giây |

Các giá trị trên được giữ từ cấu hình runtime, chưa được hiệu chỉnh lại bằng nhãn người thật CP5. Nếu nhóm đổi taxonomy, prototype hoặc ngưỡng, lưu phiên bản cấu hình mới cùng commit và chạy lại các ca liên quan. [Cấu hình Compose CP5](../compose.cp5-ai.yaml)

## Cách hệ thống ra gợi ý

Web lọc nguồn theo vị trí và trạng thái, quy chiếu báo cáo vào Issue hiệu lực, rồi kiểm lại ánh xạ sau khi AI trả kết quả. FastAPI nhận mô tả và metadata vị trí, loại, thời gian của snapshot. Khi gộp, hủy gộp hoặc mở lại, web dựng snapshot mới. Cache chỉ giữ vector văn bản, vì vậy ánh xạ Issue được lấy lại ở mỗi lần xếp hạng.

Điểm nguồn kết hợp 60% tương đồng mô tả, 20% vị trí, 10% chi tiết tại cùng khu vực, 5% loại và 5% độ mới. Độ mới giảm một nửa sau mỗi 7 ngày tính từ thời điểm Report gốc đến thời điểm chụp snapshot trên server. Người dùng nhận điểm và lý do dựa trên tín hiệu của nguồn thắng. Người quản lý quyết định gộp sau khi đối chiếu sự cố.

Bộ phân loại so mô tả với prototype VI/EN của từng loại đang hoạt động rồi lấy điểm cao nhất theo loại. Nếu điểm cao nhất dưới ngưỡng hoặc cách điểm thứ hai dưới margin, kết quả là `category_code=null`, `confidence=null`. Điểm confidence biểu thị độ tương đồng, chưa hiệu chuẩn thành xác suất. Tên loại ngắn, thiếu chi tiết thiết bị hoặc hai loại gần nghĩa có thể làm hệ thống bỏ trống hoặc gợi ý sai.

Ví dụ báo cáo thử `VF-A` có mô tả Việt và Anh về cùng một bóng đèn. Sau khi gộp, hai Report xuất hiện dưới cùng một Issue hiệu lực trong danh sách ứng viên. Hai bóng đèn khác nhau ở cùng hành lang vẫn có thể nhận điểm cao vì chia sẻ vị trí và từ ngữ. Với sự cố tái phát sau sửa chữa, mốc thời gian và thiết bị giúp người quản lý đối chiếu dữ kiện.

## Đánh giá và tái lập

- **Baseline vị trí + loại** dùng metadata, giúp đo phần tín hiệu vị trí khi bỏ mô tả. **TF-IDF** so từ vựng, giúp đo hiệu quả của trùng từ. `baseline-v1` dùng để dự phòng runtime là scorer lexical đã có trong service.
- So E5 với hai đối chứng trên cùng candidate snapshot và split theo cụm. Lưu số truy vấn dương tính cùng Recall@3/5, MRR@5 và precision tại ngưỡng. Báo VI–VI, EN–EN và VI–EN theo số mẫu. Với phân loại, báo macro-F1, coverage và số abstain.
- Hồ sơ CP4 ghi **45 truy vấn dương tính theo nhãn tham chiếu kịch bản**. E5 max đạt Recall@5 `1.0000`, precision `108/256 = 0.4219` sau khi loại 20 gợi ý `UNCERTAIN`. Single, max và centroid có cùng kết quả chính trên tập này. Các số này mô tả tập kịch bản đã lưu. Precision theo nhãn độc lập và kappa vẫn ở trạng thái chờ trong hồ sơ CP4. [Báo cáo đánh giá CP4](Checkpoint4_Data_Evaluation.md) · [Cấu hình phép đo đã khóa](../evaluation/duplicate-detection/independent-evaluation/results/multisource/frozen-experiment.json)
- Phép đo phân loại CP4 dùng prototype đã khóa và E5 `.85/.02`. Profile demo CP5 dùng tên loại và `.85/.08`. Mỗi bộ số cần đi cùng cấu hình tạo ra nó. Giữ kết quả cũ, dùng dữ liệu dev được Công Thành cấp để chọn cấu hình, rồi đánh giá kín trên một phiên bản mới có hash của model, prototype, dataset và split.

## Kiểm tra trên bản cục bộ

Trên Windows, Intel Core i5-1145G7 với 8 luồng logic, đo HTTP trực tiếp vào service bằng 20 request cho mỗi chế độ cache, 50 nguồn thuộc 13 Issue. Khởi động tính từ lúc tạo tiến trình đến `/ready`, khi file model đã có sẵn. Với E5, `/v2/duplicates` có p50/p95 **471,52/612,26 ms** cho nội dung mới, **5,49/7,24 ms** khi lặp nội dung, và startup **7,82 s**. Các số phụ thuộc máy, payload và trạng thái cache. [JSON E5](evidence/cp5-thanh-le/runtime-local-e5.json) · [JSON baseline](evidence/cp5-thanh-le/runtime-local-baseline.json)

Kiểm thử T04/T12 dùng Next.js đã build, Better Auth, PostgreSQL dùng một lần, FastAPI E5 chạy Docker và Chrome. Ca lỗi HTTP và timeout được chèn giữa proxy web và AI. Ca thiếu model chạy qua một container E5 riêng thiếu weights. Đạt 19 nhóm tích hợp, 31 test dịch vụ và 108 test hồi quy dữ liệu/đánh giá, gồm ca cần checkout AI `c3e56e8`. Dữ liệu thử là tổng hợp. [Kết quả tích hợp](evidence/cp5-thanh-le/web-integration.txt)

## Lệnh vận hành và bàn giao

Từ repo, chuẩn bị `.env` cho DB demo riêng và model theo runbook CP3/CP4. Đặt `VASTFIX_MODEL_DIR` thành đường dẫn tới model đã xác minh.

```powershell
docker compose -f compose.yaml -f ai-service/compose.e5.yaml -f compose.cp5-ai.yaml up -d --build --wait
Invoke-RestMethod http://127.0.0.1:8000/health
Invoke-RestMethod http://127.0.0.1:8000/ready
```

E5 khỏe trả `200` với `multilingual-e5-small-q8-v1`. Chế độ baseline dự phòng được dựng bằng Compose gốc, đặt `VASTFIX_DUPLICATE_MODE=multisource` nếu muốn giữ hợp đồng v2. Kiểm health trả `baseline-v1` và ghi rõ chế độ trong demo. Để diễn tập AI tắt sau khi web đã lên trên stack demo riêng, dùng `docker compose ... stop ai` với cùng danh sách file Compose, sau đó kiểm hai gợi ý báo unavailable và gửi phiếu được. Khởi động lại bằng `docker compose ... start ai`, kiểm readiness trước khi tiếp tục. Container E5 thiếu model trả `503`. Tránh thao tác trên stack nhóm đang dùng.

Từ thư mục `ai-service`, cài `requirements-dev.txt` và `requirements-embedding.txt` trong Python 3.13, rồi dùng `benchmark_cp5.py --help`. Khi đo máy đích, truyền commit, phần cứng, nhãn môi trường, URL, mode, số lượt và số nguồn. Nếu muốn đo startup cùng lần chạy trên cổng riêng, đặt biến thể hiện cấu hình E5 đã chốt và thêm `--start python -m uvicorn app.main:app --host 127.0.0.1 --port 18177` ở cuối. Nếu đo vào service đã chạy thì `startup_seconds` để trống. Công Thành chạy đánh giá bằng manifest và tập dữ liệu đã khóa, Hoàng Anh lặp ca T04/T12 trên máy đích.

Từ gốc repo, đặt `CP4_REAL_AI_URL` và `CP5_MISSING_AI_URL` tới hai service loopback tương ứng, chạy `npm run build`, rồi `node scripts/check-cp4-platform.mjs --cp5-ai --ai-browser`. Chrome được dùng mặc định cho ca trình duyệt. Hai service cần nằm trên cổng khác nhau. Script chuẩn bị DB thử tự động, ghi các dòng PASS sau từng ca.

## Việc phụ thuộc đầu vào

| Đầu vào | Công việc còn lại |
| --- | --- |
| Máy đích và commit phát hành | Hải Anh và Hoàng Anh xác nhận cấu hình. Thành Lê và QA chạy lại startup, p50/p95 và T04/T12 trên đúng bản trình diễn |
| Danh mục và cấu hình demo được nhóm duyệt | Ghim commit, xác nhận mode chạy và fallback, dùng số đo cùng phiên bản trên slide/báo cáo |
| Bảng 25 phiếu và nguồn được phép chia sẻ | Rà đúng bốn mã `VF-OBS-013`–`VF-OBS-016`, ghi thiết bị/vị trí theo bằng chứng và gửi Công Thành |
| Dev/test có nhãn người thật | Khóa cấu hình sau khi chọn trên dev, Công Thành đo test độc lập và đối chiếu phạm vi số liệu |
| Buổi góp ý của thầy | Trình bày slide 5 trong 90 giây, rồi sửa phần giải thích và kiểm lại trên bản nhóm chốt |
