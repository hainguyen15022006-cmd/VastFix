# Checkpoint 3: Data and Independent Evaluation

Ngày: **11/12/2026**. Chủ dataset, điều phối, reference reviewer và người phụ trách evaluation: **Công Thành**. Nhánh `feat/cp3-independent-evaluation`, nền `057ca4f`, kế thừa triển khai `46a67b9`. Không triển khai CP4 hoặc nghiệm thu thay nhóm/giảng viên.

## 1. Dataset đã review

Version `vastfix-cp3-reviewed-reference-v2`, checksum canonical `d1e87e8ad186f1a746900009874a4a7b224b7aba8740166cd75a4e8ba0d0136b`.

Công Thành xác nhận đã review đủ sáu sheet: plausibility, chất lượng VI/EN, category consistency, reference labels, hard negatives, sources và consistency toàn bộ. Review ngày 11/12/2026, loại HUMAN, kết quả `ACCEPTED_WITH_CORRECTIONS`. Chỉ ghi ngày do người review cung cấp qua xác nhận trực tiếp; không tự tạo giờ ký. `annotations/reference-review.json` lưu bằng chứng metadata và checksum version.

- 16 cụm × 6 mô tả: 4 VI + 2 EN/cụm; thêm 4 báo cáo thiếu thông tin = **100 mô tả, 66 VI/34 EN**.
- ELECTRICAL 5 cụm, PLUMBING 5, HVAC 3, CIVIL 3; taxonomy dùng mã hiện có, còn chờ nhóm xác nhận mapping production cuối.
- A21 8 cụm, 2H 8 cụm. Tất cả 116 record cụm/mô tả đã `ACCEPT_AS_REALISTIC_SCENARIO`.
- Provenance vẫn SCENARIO. Occurrence vẫn UNVERIFIED, không có bằng chứng quan sát thực. Một human reference review không phải hai nhãn độc lập.
- Giữ nguyên IDs, thiết bị/episode, 26 reference pairs và nhãn quan hệ. Không đổi split: 8 dev/8 preliminary test clusters, 50 mô tả/split, seed `3012026`.

### Hiệu chỉnh A21

| Tầng learning area A21 | Số cụm sau hiệu chỉnh |
|---|---:|
| 4 | 2 |
| 5 | 1 |
| 6 | 1 |
| 7 | 1 |
| 8 | 2 |

Chi tiết từng ID và thay đổi trước/sau nằm trong revision history và workbook riêng, không công khai test mapping. Hai đợt hỏng của cùng bóng đèn vẫn cùng vị trí; các component của cùng cửa vẫn cùng vị trí.

Phân bố learning clusters tầng 4–8: **2/1/1/1/2**. Nhà vệ sinh A21 tầng 3 không phải learning area nên giữ nguyên. Tầng và quan hệ thiết bị tại 2H giữ nguyên. Metadata, VI/EN kể cả thiếu dấu/t2/t3 và cách gọi second/third/fourth-floor được sửa theo từng cụm, không thay số toàn cục. Bỏ “giả lập” khỏi area và mô tả thông thường; provenance và timestamp simulation giữ trong metadata. Validator kiểm floor learning A21, location parent/description và số tầng trong VI/EN.

## 2. Phân công và nhãn độc lập

| Phạm vi mù theo tòa | Hai reviewer được phân công | Adjudicator khi bất đồng | Hiện trạng |
|---|---|---|---|
| A21: 8 cụm, 50 mô tả | Dương, Sơn | Hoàng Anh | ASSIGNED, chưa có nhãn |
| 2H: 8 cụm, 50 mô tả | Chúc, Hoàng Anh | Dương | ASSIGNED, chưa có nhãn |

Hải Anh phụ trách xác nhận location/category/business rules; Chúc đối chiếu lifecycle/recurrence; Thành Lê phát triển model và chỉ nhận dev; Hoàng Anh kiểm integrity/reproduction/QA. Công Thành làm reference review/evaluation, không được tính là independent reviewer của bộ do mình điều phối.

Private assignments có một dòng/cụm; public matrix chỉ có phạm vi theo tòa. Raw input tách từng batch/reviewer, blank tên/ngày/nhãn, ràng buộc immutable checksum của dataset. Cần xác nhận thực tế `NO_REFERENCE_ACCESS`; ai đã đọc đáp án không được dùng lượt đó làm blind annotation. Không khẳng định các thành viên đã đọc hoặc đã xác nhận eligibility.

Cluster labels được đổi sang pair relations theo ID ổn định. Kappa tính trước adjudication, riêng từng cặp reviewer, không gộp bốn người thành một Cohen's kappa. UNCERTAIN là lớp riêng, missing không thành negative; chỉ adjudicate bất đồng thật với lý do/người/thời gian và giữ nguyên raw bytes theo hash. Hiện thiếu **200 quyết định cá nhân**, human agreement **NOT_RUN**, không có adjudication.

## 3. Privacy và tổ chức file

Shared repository giữ code/schema, registry nguồn tối giản, review attestation, matrix phân công, dev-only inputs, aggregate metrics/config/checksums, tests và hướng dẫn. Full dataset, split membership, private mapping, blind packets, detailed predictions/case analysis và raw labels nằm ở authorized external package. CLI từ chối ghi private answers vào repo; ignore rules ngăn thêm lại các artifact riêng thông thường.

V1 đã từng có toàn bộ reference/test trong commit `46a67b9`. Di chuyển file hiện tại không xóa exposure trong Git history và không tạo lại một final holdout chưa xem. V2 là **reviewed preliminary evaluation**; cần cluster mới và reviewer chưa đọc đáp án cho holdout cuối. Chưa làm dataset CP4.

```text
evaluation/duplicate-detection/
  dataset.json, build_dataset.py                 # một fixture CP1 nguyên bản
  reference_fixture.py, reference-relations.json # overlay regression tối giản
  evaluate.py, test_dataset.py, test_reference_fixture.py
  checkpoint2/                                  # validators/pilot/generators/tests cần thiết
  independent-evaluation/
    workflow.py, run_evaluation.py, run_regressions.py, export_review.mjs
    dataset.schema.json, sources.json, README.md, test_independent.py
    annotations/assignments.csv, reference-review.json
    dev/classification.json, prototypes.json
    results/                                    # aggregate outputs, không test answers
```

Nguồn tối giản giữ source ID/type, pinned commit/path/hash hoặc URL và xác nhận learning floors của Công Thành. CP2 reuse từ `87a53e6`; AI `c3e56e8`; backend rules `bf16b75`; frontend fixture context `3a9d1ea`. Không xem mock/fixture thành sự cố thật. Full Sources worksheet chỉ nằm trong workbook riêng, không sao chép phần giải thích dài vào repo.

## 4. Dọn legacy và migration

Các artifact không còn cần được xóa khỏi active tree; Git giữ lịch sử:

- Báo cáo review cũ `AI_Label_Review_2026-11-23.txt` và `label-review-2026-11-23.json`.
- Bản dataset materialized `dataset.ai-reviewed.json`; hai snapshot metrics `results-2026-11-22.json`, `results-ai-reviewed-2026-11-23.json`; báo cáo tổng hợp cũ `evaluation-report.md`.
- `model-manifest-2026-11-22.json` trùng hoàn toàn manifest trong `ai-service`; giữ một bản model ID/revision/config/checksum cần thiết ở `ai-service/model-manifest.json`.
- `materialize_review.py` và `test_ai_review.py` được thay bằng loader/overlay và bốn regression assertions trong `test_reference_fixture.py`. Nhãn lịch sử giữ nguồn automated, không gán lại cho Công Thành.
- `checkpoint2/fill_synthetic_proposals.py`, các filled drafts/ZIP/CSV/JSON trung gian trong `synthetic-demo/generated/`, forms đã sinh, exploratory results, hai split manifests, packet ví dụ và hướng dẫn hoàn tất pilot cũ.
- Full CP3 dataset/splits/blind packet/mapping/raw templates và detailed prediction CSV được bỏ khỏi shared tree; bản hiện hành nằm trong external package. Không tạo thư mục archive hoặc bản dataset song song trong repo.

`checkpoint2/build_examples.py`, `prepare_splits.py`, `compare_methods.py` và tests chuyển sang load fixture gốc + overlay tại runtime. Hai test đề xuất điền sẵn được chuyển thành kiểm blank-packet export và ngăn proposal đổi tên/thời gian thành human label. Không bỏ assertion về integrity, uncertainty hay API behavior để làm xanh test. Generator exercise yêu cầu output rõ ràng; benchmark/checker dùng input/plan được chỉ định.

Giữ CP1 generator/source/IDs/provenance gốc để kiểm hồi quy, các schema/intake/raw-label/adjudication contracts CP2, specification synthetic nhỏ và model manifest duy nhất. Bằng chứng tích hợp/runtime của thành viên khác vẫn giữ khi còn giá trị QA/reproducibility. Các provenance identifier hoặc branch `codex/...` lịch sử cần thiết không được đổi thành tên người. Danh sách xóa đầy đủ được ghi trong `results/validation.json`; current docs không trỏ tới artifact đã xóa.

## 5. Phương pháp và kết quả v2

AI source ghim `c3e56e8e57e8e258b57f2e695099d51b706f2e66` được xác minh bằng Git. Model `Xenova/multilingual-e5-small`, ONNX quantized CPU, revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`. Không sửa production model hoặc thay model âm thầm.

Giữ threshold/margin đã chọn từ dev v1: lexical **.95/.12**, E5 **.90/.02**; defaults .85/.08 ghi riêng. Rebuild prototypes từ dev đã hiệu chỉnh. Không tune lại từ test đã quan sát.

### Duplicate detection

50 query test, **40 có positive hợp lệ**, 10 không có positive hợp lệ. Cùng candidate IDs, ordering và language scope cho mọi cách. MRR cutoff 5; Recall dùng toàn bộ eligible positives. Suggestions top5 với threshold .35. Precision dùng nhãn reference đã review, loại UNCERTAIN khỏi mẫu số, chưa phải precision từ independent double annotation.

| Phương pháp | R@3 | R@5 | MRR@5 | Reference precision | Known/uncertain selections | Query không gợi ý |
|---|---:|---:|---:|---:|---|---:|
| Location-only control | .8800 | 1.0000 | 1.0000 | .8676 | 136 / 0 | 8 |
| Location/category | .8800 | 1.0000 | 1.0000 | .8082 | 146 / 5 | 6 |
| TF-IDF | .4292 | .5667 | .6971 | .7317 | 41 / 0 | 20 |
| E5 | .8800 | 1.0000 | 1.0000 | .5221 | 226 / 10 | 0 |

Location/category hiện dùng E5 category prediction đã freeze, có category ở **18/50 query**, cùng field input cho mọi phương pháp; không dùng gold query category. Lexical 0% coverage v1 được giải thích bởi cả 50 best scores dưới threshold .95, không phải mismatch schema/code category. Location-only control cho thấy sửa vị trí hợp lệ đã làm location rất dễ phân biệt trong tập nhỏ. Không diễn giải Recall cao thành bằng chứng E5 vượt baseline hoặc đạt chất lượng ngoài campus.

E5 VI→VI N=24, EN→EN N=8, VI→EN N=24 đều R@3/R@5/MRR@5=1. EN→VI N=16 có R@3=.8906, R@5/MRR@5=1. Các nhóm dùng lại query theo language protocol; không cộng mẫu thành independent observations.

### Classification

| Phương pháp | N | Accuracy | Macro-F1 | Coverage | Abstention | Accuracy khi nhận prediction |
|---|---:|---:|---:|---:|---:|---:|
| Lexical | 50 | .0400 | .0000 | .0000 | 1.0000 | N/A (0 accepted) |
| E5 | 50 | .3600 | .4532 | .3600 | .6400 | .9444 (18 accepted) |

E5 per-category: CIVIL P=1/R=.25/F1=.40; ELECTRICAL P=.8333/R=.4167/F1=.5556; HVAC P=0/R=0/F1=0; PLUMBING P=1/R=.75/F1=.8571. Mỗi category support=12; hai incomplete references có category-null. Confusion matrix giữ hàng/column abstain, tính đủ 50 mẫu. Macro-F1 được đối chiếu evaluator của Thành Lê.

E5 VI N=33: accuracy .4242, macro-F1 .5292, coverage .4545. EN N=17: accuracy .2353, macro-F1 .2143, coverage .1765. 28 abstention do threshold, 4 do margin. Dev resubstitution F1=1 nhưng dev leave-one-cluster-out F1 chỉ **.3882** (lexical 0): prototype overfitting/generalization là hạn chế thật, không có bằng chứng lỗi phép tính. Báo cáo incomplete nhắc đèn có thể được dự đoán ELECTRICAL hợp lý; target abstain được giữ theo reference đã review, nên đây cũng là hạn chế label policy cần nhóm xác nhận, không tự đổi nhãn để tăng điểm.

No-candidate cases được báo unassessable riêng, không thành negative-only. Closed/merged/future/self và các failure episodes được giữ tách khỏi semantic labels. Error analysis công khai chỉ tổng hợp; case text/labels và traces ở private package. Các kết quả v1 đã bị supersede cho dataset hiện hành, không sửa metric thủ công hoặc gọi v2 là untouched holdout.

## 6. Kiểm thử và tái lập

- 87 evaluation tests: 45 CP1/CP2 assertions được giữ/migrate và 42 CP3 tests; chạy với private v2 hoặc in-memory software fixtures khi không có private data.
- 18 AI service tests trên main; 11 interface/metric tests của pinned AI source. Không triển khai CP4 từ các tests có sẵn đó.
- Dataset/schema, review metadata, reviewer/author separation, A21/VI/EN location, ID/pair/split integrity, missing/UNCERTAIN, adjudication/kappa, privacy và accepted/abstain metrics đều được kiểm.
- Hai lượt actual E5 frozen cần cho cùng metric/prediction/config bytes. Checksum giữ source/model/config/dataset; text chuẩn LF, raw submissions giữ exact bytes.
- Workbook cuối có đủ 6 sheet, toàn bộ 100 mô tả, review hoàn thành và independent status pending; kiểm content/style/formula/XML và render, không khẳng định đã tự động mở ứng dụng Excel gốc.
- Evidence cuối ở `results/validation.json`. Chạy `git diff --check` và kiểm tra toàn bộ diff trước commit.

Lệnh cài model/worktree và tái lập Windows đầy đủ trong [README](../evaluation/duplicate-detection/independent-evaluation/README.md). Lệnh chính:

```powershell
$env:PYTHONUTF8='1'
$pkg='evaluation/duplicate-detection/independent-evaluation'
$env:VASTFIX_EVAL_DATA=Join-Path $env:USERPROFILE 'Downloads/VastFix_CP3_Private_Evaluation/dataset.json'
.venv/Scripts/python.exe -B "$pkg/workflow.py" validate
.venv/Scripts/python.exe -B "$pkg/workflow.py" prepare
.venv/Scripts/python.exe -B "$pkg/run_evaluation.py" --ai-source "$env:TEMP/vastfix-ai-cp3-c3e56e8" --model-dir .venv/models/multilingual-e5-small
.venv/Scripts/python.exe -B "$pkg/workflow.py" check-artifacts
.venv/Scripts/python.exe -B "$pkg/workflow.py" check-artifacts --manifest "$pkg/results/checksums.json"
.venv/Scripts/python.exe -B "$pkg/run_regressions.py"
git diff --check
```

## 7. Trạng thái CT và bàn giao

| Mã | Kỹ thuật / bằng chứng | Human review / phụ thuộc | Sẵn sàng tích hợp |
|---|---|---|---|
| 3-CT1 | Guideline và schema/validator đã cập nhật | Reference definitions đã review; nhóm chốt taxonomy cuối | Sẵn sàng review code/protocol |
| 3-CT2 | 16 cụm/100 mô tả/26 pairs, provenance/version và A21 correction được validate | Reference review hoàn tất; occurrence chưa xác minh | Sẵn sàng dùng preliminary dataset theo quyền truy cập |
| 3-CT3 | Batch packets, 2 reviewer/cụm, raw import/archiving và blindness confirmation | Chờ 200 nhãn cá nhân và xác nhận chưa xem reference | Workflow sẵn sàng; annotation PARTIAL |
| 3-CT4 | Pair conversion, pre-adjudication per-pair kappa, reasons và consistency checks | Kappa NOT_RUN, chưa có bất đồng thật để adjudicate | Kỹ thuật sẵn sàng; evidence WAITING |
| 3-CT5 | Baseline/TF-IDF/E5 thật, classification cross-check, fixed config và language metrics | Reviewed preliminary test; chưa có final holdout/independent labels | Sẵn sàng review adapter và kết quả sơ bộ |
| 3-CT6 | Regression, hashes, privacy separation, reproduction, workbook và handoff | Chờ QA tích hợp và nhóm/giảng viên nghiệm thu | Sẵn sàng bàn giao kỹ thuật có điều kiện |

Gửi Thành Lê `dev/classification.json`, `dev/prototypes.json`, aggregate classifier diagnostics và taxonomy cần chốt; không gửi private test package. Gửi Hải Anh schema, mapping/location correction và candidate/episode contracts. Gửi Hoàng Anh README, test runner, aggregate results/validation và private package chỉ khi được ủy quyền cho QA; vai trò blind reviewer không được nhận đáp án trước.

Workbook cuối ở Downloads, tách khỏi repository và không ghi đè bản đầu. Reference review được ghi đúng Công Thành; ô correction/comment tương lai vẫn có thể điền. Sau này importer nhận workbook hoặc quyết định theo stable ID, cần review date/time thật và evidence nếu xác nhận occurrence, tạo version ngoài repo và tái lập output theo checksum mới. Local feature branch không tự chứng minh integrated CP3 acceptance hoặc supervisor approval.
