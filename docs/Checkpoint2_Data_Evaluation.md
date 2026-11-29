# Báo cáo CP2 — Dữ liệu và đánh giá AI

**Công Thành · 29/11/2026 · `feat/cp2-evaluation-pilot`**

## Mục tiêu và tình trạng

Nhánh bổ sung framework thu thập dữ liệu có provenance, gán nhãn độc lập, adjudication, chia cụm và so sánh phương pháp. Pilot thực chưa sẵn sàng nghiệm thu: chưa có quan sát/đóng góp nhóm được nhận, chưa có nhãn người, chưa có agreement hoặc human holdout. Thành Lê sở hữu runtime AI; phần của anh được tham chiếu riêng, không nhận là công việc local của Công Thành.

Tài liệu kế hoạch PDF `VastFix_Ke_hoach_Chi_tiet_Checkpoint_2_23-29_11_2026.pdf` không có trong repository. Theo lịch CT-01…CT-07 trong yêu cầu, hạn 23–29/11 đã đến; báo cáo phản ánh trạng thái thấy được ngày 29/11, không tuyên bố đã hoàn thành đúng hạn.

## Dữ liệu, nguồn và nhãn

CP1 nguyên bản có 41 mô tả, 22 case, 26 cluster; mọi report mang provenance `SYNTHETIC_CODEX_2026-11-19`. Dataset, IDs, labels và provenance CP1 được giữ nguyên. Snapshot AI-reviewed có 14 case `AI_REVIEWED`, 8 `UNCERTAIN`, 61 quyết định cặp (20 duplicate, 31 non-duplicate, 10 uncertain), không có `HUMAN_REVIEWED`. Pilot nhận 0 cluster/0 mô tả; contribution CSV chỉ header. Ba scenario draft của Công Thành được tách riêng, ghi do trợ lý soạn/chưa xác minh, không tính vào pilot hay metric. Mục tiêu CT-02 là 10 cluster × ít nhất 5 mô tả (≥50), có tiếng Anh và hard negative có căn cứ mỗi cluster; chưa đạt.

Schema `checkpoint2/dataset/pilot.schema.json` và template ghi cluster, đối tượng/sự cố, vị trí/thời điểm, ngôn ngữ, nguồn `observed`/`scenario`/`synthetic`, tác giả, hai reviewer, adjudicator và trạng thái xác minh. Không tự đặt thời điểm, không đưa thông tin cá nhân. Chỉ ghi observed khi có căn cứ và quyền sử dụng. Duplicate nghĩa là cùng đối tượng bị ảnh hưởng và cùng lần sự cố; cùng vị trí/category/từ khóa là chưa đủ. `UNCERTAIN` giữ riêng, không đổi thành negative.

Không có nhãn người nên Cohen’s kappa `NOT_CALCULATED`, không có phân xử. Script chỉ tính khi có tối thiểu 20 cặp và mỗi reviewer dùng ít nhất hai lớp. Bảng phân công chính thức nằm ở `labels-raw/assignments.csv`; với tác giả Công Thành là Hoàng Anh + Hải Anh, adjudicator Chúc. Gán nhãn còn draft; mỗi reviewer cần nộp file riêng trước khi đối chiếu, adjudicator chỉ xử lý bất đồng và raw labels được bảo toàn.

## Split và kết quả so sánh

`prepare_splits.py` dùng SHA-256 với seed `vastfix-cp2-cluster-split-v1`, tỉ lệ bucket 60/20/20. Cluster không rò qua split; case chỉ giữ candidate cùng split; labels và `incident_key` không đưa vào scorer. Smoke test CP1: 26 cluster thành 18/5/3; 22 case thành 9/11/2; lần lượt 9/7/1 case còn candidate và 6/21/4 candidate bị loại vì khác split (train/tuning/evaluation). Evaluation chỉ còn một case có candidate, nên không thể xem là holdout có ý nghĩa. Fixture synthetic/AI-reviewed này chỉ kiểm tra kỹ thuật.

`compare_methods.py` chạy trên toàn snapshot AI-reviewed, không áp dụng split: cùng 9 query dương và 23 candidate đủ điều kiện, CP1 candidate filtering, tie-break xác định. Location/category xếp theo vị trí rồi category; TF-IDF dùng mô tả; baseline-v1 gọi endpoint FastAPI `/duplicates` với threshold mặc định 0.35. Đây là ranking/API contract kiểm tra riêng, không phải end-to-end.

| Phương pháp / nguồn | Query dương | Recall@3 | Recall@5 | MRR |
|---|---:|---:|---:|---:|
| Location/category, local | 9 | 1.000 | 1.000 | 0.833 |
| TF-IDF, local | 9 | 1.000 | 1.000 | 0.889 |
| baseline-v1, local | 9 | 1.000 | 1.000 | 0.889 |
| multilingual-e5-small-q8-v1, artifact Thành Lê | 9 | 1.000 | 1.000 | 0.889 |

E5 là số liệu owner-reported ở commit `7e3dbc5e342a8da664e8c64296748f4ff4483959`, revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`, threshold 0.35, top 5; **chưa tái chạy tại workspace này** do thiếu model/dependencies. Dataset git blob `3210072f29c351c33c24ccf456f044ac0d436abf`. Không trình bày đây là kết quả local hay human-label holdout.

API baseline kiểm tra 14 case: 3 không có gợi ý, 2 case negative-only có gợi ý, 0 lỗi invariant (≤5 ID, không trùng, chỉ trả candidate request, score 0–1 và giảm dần). Precision tại threshold không báo cáo do không có nhãn người độc lập. Mẫu ngôn ngữ nhỏ: en→vi 4 query, MRR location/category 0.875 và TF-IDF/baseline 0.750; mixed 3 query, cả ba 1.000; vi→vi và en→en mỗi nhóm chỉ 1 query, MRR 1.000. Không suy rộng kết quả này.

## Phân tích lỗi và diagnostics

Các lỗi dưới đây quan sát trên fixture synthetic/AI-reviewed, không phải sự cố thật được xác nhận. Chi tiết ID nằm trong `results/baseline-comparison-ai-reviewed.json`; E5 owner results chưa kiểm tra lại tại đây.

| Case | Quan sát | Diễn giải |
|---|---|---|
| C05 | API gợi ý `light04` cho `light03_en`, score 0.360216, case negative-only. | Vị trí/diễn đạt gần nhưng khác đối tượng/tầng; cần tín hiệu nhận diện đối tượng và tầng. |
| C08 | Heuristic location/category xếp nhầm top; E5 owner artifact xếp `drain` trên query vòi nước. | Từ vựng gần và Việt–Anh; phân biệt vật thể/sự cố, kiểm tra cross-language. |
| C10 | TF-IDF và baseline xếp `door2` trên cửa liên quan `door`; E5 owner artifact cũng sai top-1. | Khác thiết bị cùng tầng; cần tín hiệu danh tính đối tượng ngoài tương đồng từ. |
| C12 | TF-IDF và baseline xếp `yard_litter` trên sự cố vũng nước. | Mô tả sân ngoài trời gần nhau, Việt–Anh; phân biệt loại sự cố. |
| C19 | API gợi ý projector cho query socket, score 0.532740, case negative-only. | Thiếu thông tin; ngưỡng hiện có không chặn false suggestion. |

Chẩn đoán bổ sung: C03 mô phỏng sự cố tái diễn tháng 10/11; report cũ đóng bị loại, report sự cố mới còn đủ điều kiện. C14 “Đèn hỏng” thiếu thông tin, giữ `UNCERTAIN` và không tính lỗi nhị phân. Hai trường hợp này không tính như lỗi metric.

## Tái lập, hạn chế, bước tiếp theo

Từ repository root (Python 3.13, dependency đã cài):

```powershell
python evaluation/duplicate-detection/checkpoint2/prepare_splits.py
python evaluation/duplicate-detection/checkpoint2/compare_methods.py
python evaluation/duplicate-detection/checkpoint2/agreement.py --left evaluation/duplicate-detection/checkpoint2/labels-raw/reviewer-a.csv --right evaluation/duplicate-detection/checkpoint2/labels-raw/reviewer-b.csv
python -m pytest -q evaluation/duplicate-detection
```

Contract tests: từ `ai-service`, chạy `..\.venv\Scripts\python.exe -m pytest -q tests/test_contract.py`. Thực thi được: 19/19 evaluation tests và 14/14 contract tests qua; có cảnh báo Starlette TestClient/httpx deprecated. Chưa chạy agreement trên dữ liệu reviewer vì chưa nhận nhãn.

Giới hạn: fixture nhỏ, synthetic, AI-reviewed và không đại diện USTH; có thể bias theo kịch bản; split evaluation quá nhỏ; không có human ground truth, confidence interval hoặc precision; E5 chưa rerun; Docker/full-app integration chưa chạy. Không dùng metric để tuyên bố model sẵn sàng vận hành.

Việc tiếp theo: nhận/xác minh tối thiểu 10 cluster/50 mô tả, khóa dataset, gán hai reviewer độc lập, lưu raw labels riêng, tính agreement trước adjudication, chia split mới theo cluster và chạy ba phương pháp trên đúng candidate set. Chỉ báo precision khi nhãn người đủ. `future-clusters.csv` có 22 chủ đề đề xuất, không phải sự cố đã thu thập.

Phạm vi hiện hoàn tất ở mức framework và báo cáo tái lập trên fixture; pilot, agreement, human holdout và xác nhận runtime E5 còn pending. Bản sửa test CP1 chỉ xử lý UTF-8 và hash LF để chạy nhất quán trên Windows, không đổi dataset/labels.
