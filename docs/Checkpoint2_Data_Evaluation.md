> Bàn giao cá nhân tại thời điểm nộp; trạng thái tích hợp hiện tại và phần đã sửa nằm trong [finircp2](Checkpoint2_Final_Handoff.md) và [kết quả cuối](Checkpoint2_Final_Verification.md). Các câu “chưa push/chưa ghép” bên dưới là lịch sử.

# Báo cáo CP2 — Audit dữ liệu, gán nhãn và đánh giá AI

**Công Thành · 29/11/2026 · nhánh `feat/cp2-evaluation-pilot`**

## Kết luận trạng thái

Đợt audit thứ hai cải thiện luồng nhập pilot, kiểm tra provenance, phân công reviewer, raw labels/adjudication, split diagnostics và adapter runtime. Các commit gốc `a5bd710` và `73ef038` vẫn nguyên vẹn. Không push hoặc sửa nhánh thành viên khác.

**Checkpoint 2 chưa hoàn tất để nghiệm thu:** repository hiện có 0 cluster pilot, 0 report pilot, 0 case pilot, 0 nhãn người. Thay đổi này hoàn tất kỹ thuật quy trình và kiểm tra fixture; không thay dữ liệu/người đóng góp còn thiếu bằng dữ liệu giả.

Kế hoạch PDF `VastFix_Ke_hoach_Chi_tiet_Checkpoint_2_23-29_11_2026.pdf` không có trong repository. Hạn CT-01…CT-07 ngày 23–29/11 đã đến; báo cáo ghi tình trạng hiện tại, không nhận là hoàn thành đúng hạn.

## Dữ liệu và nguồn gốc

CP1 nguyên bản có 41 mô tả, 22 case, 26 incident clusters; toàn bộ gắn `SYNTHETIC_CODEX_2026-11-19`. Dataset, IDs, labels và provenance CP1 không bị sửa. CP1 AI-reviewed có 14 case AI-reviewed, 8 uncertain; 61 pair decisions (20 duplicate, 31 non-duplicate, 10 uncertain), 0 human-reviewed.

`dataset/pilot.json` là đích pilot chuẩn, hiện rỗng. `contributions-received.csv` chỉ có header. Kế hoạch là 1 cluster chính cho mỗi 7 thành viên cộng 3 cluster thêm của Công Thành (4 tổng của Công Thành) = 10; mọi số nhận/xác minh hiện bằng 0. Ba scenario draft Công Thành ở file riêng và không được tính là quan sát/đóng góp đã nhận. Synthetic fixture CP1, scenario drafts và pilot data là ba nguồn riêng.

### Nhập pilot

`prepare_pilot.py` kiểm tra CSV trước khi import. Ngưỡng mặc định: ít nhất 10 cluster, 5 mô tả mỗi cluster (ít nhất 4 tiếng Việt + 1 tiếng Anh), category code (hoặc `UNKNOWN` tường minh), một hard-negative reference tới cluster khác tồn tại, vị trí, nguồn, tác giả, trạng thái `RECEIVED` + `VERIFIED`; observed cần ISO-8601 timestamp có timezone. Scenario giữ origin riêng, không được gọi là observed; synthetic bị từ chối khỏi pilot. Import thất bại thì không ghi đè `pilot.json`.

Khi chạy với CSV hiện tại, validator báo 0/10 cluster và không import. Chưa xác nhận được vị trí/sự cố của nhóm vì chưa có contribution thực. Schema/template được mở rộng để giữ nguồn từng mô tả, tác giả và loại vị trí.

### Gán nhãn

`validate_labels.py` kiểm tra ba vai trò khác nhau, tác giả không tự review/adjudicate, một reviewer cho mỗi raw file, reviewer khớp assignment, timestamp có timezone, cluster/case/report references hợp lệ, và đủ hai raw labels trước khi coi một pair là hoàn tất. Adjudication chỉ hợp lệ khi raw labels bất đồng và phải giữ nguyên hai nhãn đầu vào. `agreement.py` yêu cầu tên reviewer khác nhau, timestamp hợp lệ, pair keys giống hệt nhau và tối thiểu 20 cặp với biến thiên lớp; `UNCERTAIN` là lớp riêng, không chuyển thành negative.

Hiện assignment là pending/draft theo thành viên; raw files không có nhãn. Label validator báo cấu trúc `VALID` nhưng `readiness=PENDING` (pilot 0, raw labels 0); không tính kappa, không adjudicate, không tạo nhãn người.

## Chia split và lý do evaluation quá nhỏ

`prepare_splits.py` hỗ trợ CP1 `incident_key` và pilot `cluster_id`, dùng SHA-256 với seed `vastfix-cp2-cluster-split-v1`. Cluster không rò qua train/tuning/evaluation; candidate khác split bị loại và có ID/lý do trong manifest. `UNCERTAIN` không tính vào query dương. Ngưỡng đánh giá mặc định cảnh báo khi có dưới 20 human-reviewed eligible queries.

Smoke test CP1: 26 cluster → train/tuning/evaluation **18/5/3**; 22 case → **9/11/2**. Candidate counts trước lọc **24/32/5**, sau lọc **18/11/1**; cross-split candidates bị loại **6/21/4**. Query dương AI-reviewed còn candidate **5/3/1**. Evaluation có 0 human-reviewed query, 1 AI-reviewed query còn candidate và 1 candidate. Seed cố định đưa 3 cluster vào evaluation; chỉ C08 giữ được candidate cùng split, C16 là uncertain và không được tính. Đây là nguyên nhân fixture không đủ làm holdout. Không thay đổi labels/candidate sets để làm metric trông tốt hơn.

## Fixture comparison (không phải pilot)

So sánh local được chạy trên CP1 AI-reviewed snapshot, không áp dụng cluster split: cùng 9 query dương, 23 candidate đủ điều kiện trên các query đó, cùng CP1 eligibility rules.

| Phương pháp | Query dương | Recall@3 | Recall@5 | MRR |
|---|---:|---:|---:|---:|
| Location/category | 9 | 1.000 | 1.000 | 0.833 |
| TF-IDF | 9 | 1.000 | 1.000 | 0.889 |
| baseline-v1 | 9 | 1.000 | 1.000 | 0.889 |

Đây là metric thăm dò từ AI-reviewed synthetic fixture, không phải human ground truth hoặc test holdout. Trên 14 case API baseline, 11 có candidate sau eligibility (28 candidate tổng); 3 không có candidate/gợi ý; 2/5 case negative-only có gợi ý; không có lỗi response invariant. Hai positive candidates bị lọc bởi eligibility. Precision tại threshold không báo cáo do thiếu nhãn người độc lập. Nhóm ngôn ngữ rất nhỏ (en→vi 4 query, mixed 3, vi→vi và en→en mỗi nhóm 1); không suy rộng.

`results/pilot-evaluation.json` ghi pilot `NOT_RUN`, số liệu 0 và metric null. Kết quả fixture nằm riêng ở `results/baseline-comparison-ai-reviewed.json`.

## Runtime E5

Đã kiểm tra `feat/cp2-ai-runtime` ở commit `7e3dbc5e342a8da664e8c64296748f4ff4483959`: scorer thực dùng ONNX, version `multilingual-e5-small-q8-v1`, manifest pin revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`. Trong workspace này `onnxruntime` và `tokenizers` chưa cài; model `model_quantized.onnx` (118,308,185 bytes) và `tokenizer.json` (17,082,730 bytes) không có. Không tải tự động. **E5 evaluation local: NOT RUN.** Artifact của Thành Lê được giữ ở file provenance riêng; metric owner-reported không được trình bày là kết quả local.

Đã thêm adapter tùy chọn `compare_methods.py --e5-url http://127.0.0.1:8000`. Nó xác minh model version từ `/health`, gửi cùng query/candidate request như baseline và TF-IDF, kiểm tra response contract và ghi ranking/no-suggestion. Để dùng cần chạy đúng runtime commit trong detached worktree, model khớp manifest và threshold 0.35. Chưa chạy adapter vì dependencies/model/runtime không có.

## Lệnh và kiểm thử

Từ repository root:

```powershell
python evaluation/duplicate-detection/checkpoint2/prepare_pilot.py
python evaluation/duplicate-detection/checkpoint2/prepare_splits.py
python evaluation/duplicate-detection/checkpoint2/compare_methods.py
python evaluation/duplicate-detection/checkpoint2/validate_labels.py
python -m pytest -q evaluation/duplicate-detection
```

AI contract tests: từ thư mục `ai-service`, chạy `..\\.venv\\Scripts\\python.exe -m pytest -q tests/test_contract.py`.

Audit tests: **33/33 evaluation tests pass**, **14/14 AI contract tests pass**. Có một cảnh báo Starlette TestClient/httpx deprecated. Tests mới kiểm tra import gates, provenance, thiếu cluster/mô tả/tiếng Anh/category, hard-negative reference sai, tự review, reviewer độc lập, timestamp, uncertain, adjudication, output schema fields và cluster leakage. Test labels dùng dữ liệu synthetic in-memory, không ghi thành raw labels hay pilot records. `git diff --check` và working-tree validation được chạy trước commit cuối.

## Còn pending

Cần thành viên nộp và xác minh tối thiểu 10 cluster/50 mô tả; sau đó khóa dataset, lập case/candidate sets, gán hai reviewer, lưu raw files riêng và timestamp thật, tính agreement trước adjudication, tạo split theo cluster rồi đánh giá holdout. Cần runtime E5 đúng commit cùng model/dependencies để chạy adapter. Cho tới khi các bước này có dữ liệu và bằng chứng, pilot metrics, precision, agreement, adjudication và E5 local result tiếp tục là **pending/NOT RUN**.
