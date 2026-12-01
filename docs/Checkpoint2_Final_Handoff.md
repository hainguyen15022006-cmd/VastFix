# VastFix — bàn giao `finircp2`

Ngày 01/12/2026. Nhánh tích hợp phần của cả 7 thành viên; không phải thay đổi phạm vi đề tài đã được supervisor duyệt. CP2 tập trung báo cáo có ảnh, vòng đời công việc, gộp/hủy gộp và nền tảng đánh giá AI. Follow/feedback, notifications/SLA tự động, map/admin/classify và yêu cầu cuối kỳ vẫn còn ở các checkpoint tiếp theo.

## Đầu ra theo người

| Người | Có trên nhánh này |
| --- | --- |
| Hải Anh | Migration/storage ảnh riêng tư, quyền, merge/reverse/review, transaction/version, hợp đồng/ERD; thêm quy trình cấp STAFF dev có nhật ký và dọn draft quá 7 ngày. |
| Chúc | API toàn bộ workflow, list/detail, phân trang, quyền và cạnh tranh; bổ sung tên người thao tác cho lịch sử quản lý. |
| Dương | Báo cáo có ảnh, my-reports API/UI, STAFF start/progress/materials/evidence/submit; sửa mất chi tiết vị trí và xóa nội dung khi upload báo mất quyền. |
| Sơn | Quản lý đủ vòng đời, so sánh/gộp/hủy/rà lại; hiện chi tiết vị trí, tên người thao tác và kiểm quyền khi đọc lại nguồn. |
| Thành Lê | Baseline/E5 chọn tường minh, model manifest/checksum, readiness/fallback, CPU concurrency, overlay Docker và kiểm tích hợp E5 thật. |
| Công Thành | Import/nguồn dữ liệu, biểu mẫu 7 người, packets cho hai reviewer, raw/adjudication, kiểm mọi cặp, chốt nhãn, split và evaluator pilot chạy được. **Đóng góp thật/nhãn người chưa có**. |
| Hoàng Anh | Nhánh QA đã ghép; suite `test:cp2` chạy ba vai qua UI, stack production nội bộ, email thật vào Mailpit, kiểm restart/ảnh/AI-off và bằng chứng/video. |

Các lỗi D1/D2 của Dương và lỗi bỏ sót cặp nhãn của Công Thành đã có kiểm thử hồi quy. Test reverse của Sơn đã chờ request bất đồng bộ đúng cách. Report gốc, ảnh đã nộp và lịch sử gộp không bị xóa/viết lại.

## Chạy bản local CP2

```bash
git fetch origin
git switch finircp2
npm ci
npm run demo:env
docker compose -f compose.yaml -f compose.cp2.yaml up -d --build --wait
```

Web http://127.0.0.1:3000; Mailpit http://127.0.0.1:8025 (giữ 8026 nếu máy đã cấu hình); DB host 5434. Nếu đang dùng DB có dữ liệu, giữ volume và backup trước nâng cấp; không `down -v`, reset hay seed tùy ý. Migration được chạy bằng service `migrate`; exit 0 của service này là bình thường.

`compose.cp2.yaml` chạy Next production mode, xác thực thật, tắt demo-session shortcut. SMTP plaintext chỉ được cho phép tường minh với Mailpit nội bộ cổng 1025, không thông tin đăng nhập. SMTP bên ngoài trong production vẫn yêu cầu TLS; `.env`/secret/model không nằm trong Git.

Đăng ký REPORTER/STAFF/MANAGER bằng email USTH trên máy thử rồi bấm link trong Mailpit. Cấp MANAGER đầu tiên và STAFF qua người vận hành DB local:

```bash
DATABASE_URL='postgresql://vastfix_dev:vastfix_dev_only@127.0.0.1:5434/vastfix_dev' npm run auth:bootstrap-manager -- manager@usth.edu.vn
DATABASE_URL='postgresql://vastfix_dev:vastfix_dev_only@127.0.0.1:5434/vastfix_dev' npm run auth:grant-staff -- staff@usth.edu.vn manager@usth.edu.vn 'CP2: thành viên phụ trách xử lý'
```

Thay bằng tài khoản đã đăng ký/xác minh của nhóm. Windows PowerShell đặt `$env:DATABASE_URL='...'` trước rồi chạy các lệnh npm. Bootstrap chỉ khi chưa có manager đã xác minh; nếu DB đã có tài khoản của nhóm, dùng tài khoản đó. Cấp STAFF là công cụ dev có audit, không phải màn quản trị cuối kỳ.

## E5 và cấu hình AI

Baseline-v1 là mặc định, threshold 0.35 và timeout 5 giây; cấu hình kế thừa CP1, chưa được hiệu chỉnh trên pilot người. E5 đã có đường chạy CPU/Docker và manifest pinned. Không gọi score là xác suất hoặc cho AI quyết định merge.

```bash
python ai-service/prepare_model.py .venv/e5-small
docker compose -f compose.yaml -f compose.cp2.yaml -f ai-service/compose.e5.yaml up -d --build --wait
```

Model nằm ngoài Git, bind mount read-only; đặt `VASTFIX_MODEL_DIR` nếu ở nơi khác. Cài requirements embedding khi chạy Python trực tiếp; Docker overlay tự cài. `/health`/`/ready` phải báo model thực và 200; thiếu/sai checksum trả 503, web vẫn cho gửi báo cáo. Lệnh tải model cần Internet trước buổi demo.

## Kiểm tra và dọn draft

```bash
npm run build
npm run test:smtp
npm run test:workflow
npm run test:photos
npm run test:merges
npm run test:reporter-flow
PLAYWRIGHT_CHANNEL=chrome npm run test:ui
npm run test:cp2
python -m pytest -q evaluation/duplicate-detection
```

AI unit chạy từ `ai-service`: `python -m pytest -q tests`. Khi E5 thật đã mở: `CP2_E5_URL=http://127.0.0.1:8000 npm run test:ai-integration`. API scripts dùng DB tạm, không DB nhóm. `test:cp2` mặc định AI off để kiểm luồng tự chủ; chế độ Docker có quy trình riêng trong runbook và chỉ dùng project/cổng thử riêng.

`npm run photos:cleanup` chỉ báo dry-run các draft chưa gắn Report/submission, quá 7 ngày, tối đa 500/lượt. Sau khi đọc kết quả, thêm `-- --apply` nếu muốn dọn trên DB local đúng cấu hình. Ảnh gốc/evidence đã nộp không được chọn. Tệp mồ côi không có metadata không tự bị xóa; cần người vận hành kiểm trước. Với ảnh nằm trong Docker volume, chạy cùng volume qua `docker compose -f compose.yaml -f compose.cp2.yaml run --rm --no-deps -e NODE_ENV=development web npm run photos:cleanup` (thêm `-- --apply` khi đã kiểm dry-run). Không trỏ DB Docker vào một thư mục ảnh host khác rồi dọn metadata.

## Hai luồng demo

1. Dương REPORTER tạo `[CP2-DEMO]` có ảnh → Sơn MANAGER tiếp nhận/ưu tiên/hạn/giao STAFF → Dương STAFF start, tiến độ/vật tư, upload/nộp → Sơn trả lại → Dương nộp lần hai → Sơn xem minh chứng và đóng → REPORTER xem CLOSED. Reload kiểm dữ liệu/lịch sử/ảnh còn.
2. Tạo hai Report riêng, cùng thiết bị/lần hỏng, chưa giao → MANAGER so sánh và gộp → xem Report gốc ở đích → hủy đúng mergeId → nguồn reviewRequired → chọn loại/ưu tiên/hạn/lý do để rà → giao việc. Chỉ rõ không đổi Report/ảnh; khác thiết bị hoặc không chắc thì không gộp.

Thành Lê giải thích model đang chạy; Công Thành trình bày fixture và giới hạn. Không gọi ảnh màu synthetic trong video là sửa chữa thực, không gọi dữ liệu AI-reviewed là nhãn người. Hoàng Anh mở kết quả QA; Hải Anh nêu rõ D01 còn chờ dữ liệu/nhãn và ghi nhận ý kiến thầy.

## Phần còn cần con người

Nhóm xác nhận chưa có pilot/nhãn người. Xem [FINISH_PILOT](../evaluation/duplicate-detection/checkpoint2/FINISH_PILOT.md) và [biểu mẫu](../evaluation/duplicate-detection/checkpoint2/forms/index.csv). Công cụ đã sẵn sàng nhưng D01 và nghiệm thu toàn bộ CP2 vẫn chưa thể ghi đạt khi 0 cụm/0 nhãn. Không đổi HUMAN_REVIEWED hoặc tự đặt người đọc/thời gian đọc để lấp chỗ thiếu.

Xem [kết quả cuối](Checkpoint2_Final_Verification.md). Chạy được trên nhánh và có kết quả kỹ thuật không thay nghiệm thu supervisor.


## QA Docker riêng và video

Không chạy script ghi dữ liệu thử trên DB nhóm. Tạo project/cổng riêng, chuẩn bị model trước:

```bash
npm run demo:cp2-env
docker compose -p vastfix-cp2-review --env-file data/private/cp2-review.env -f compose.yaml -f compose.cp2.yaml -f ai-service/compose.e5.yaml up -d --build --wait
CP2_RECORD_VIDEO=1 node --env-file=data/private/cp2-review.env scripts/check-cp2-integrated.mjs --write
```

Script giữ rate limit xác thực và chờ retry khi tạo nhiều tài khoản thử, đăng ký/xác minh qua Mailpit thật, dùng ba UI thật; restart web kiểm checksum ảnh/session và tắt/bật AI kiểm fallback. Tài khoản/report/ảnh trong project này là synthetic fixture. Video cần `npx playwright install ffmpeg`; Chrome dùng `PLAYWRIGHT_CHANNEL=chrome`. Windows đặt biến môi trường bằng PowerShell thay cú pháp POSIX. Kết quả nằm trong `test-results/cp2-stack`; video không chứa thao tác nhập mật khẩu vì đăng nhập qua API session thật. Dùng `CP2_EVIDENCE_DIR` để giữ riêng từng lượt.

Stack thử ban đầu được dựng từ baseline CP1 (4 migrations) trước khi thêm photo migration; checksum của 9 bảng cũ được đối chiếu trước khi tạo tài khoản/phiếu mới. Đây là kiểm thử DB sao chép/baseline riêng, không chứng minh đã chạy migration trên DB cá nhân của từng thành viên.


## Bổ sung: bộ thực hành đã soạn ngày 01/12

Có [10 tình huống/50 mô tả giả lập, nhãn tham chiếu AI và gói đọc riêng cho 7 người](../evaluation/duplicate-detection/checkpoint2/synthetic-demo/README.md). Đây là bộ mới tách khỏi pilot chính; không thay đổi trạng thái 0 quan sát/0 nhãn người. Gói gửi người đọc không chứa đáp án AI. Sau khi người thật nộp file độc lập, Công Thành mới tổng hợp nhãn và bất đồng thực tế.

Theo yêu cầu điền hộ, có thêm [7 bản nháp AI đã điền](../evaluation/duplicate-detection/checkpoint2/synthetic-demo/generated/ai-filled-drafts/VastFix_CP2_7_Ban_nhap_AI_da_dien.zip), tách riêng gói trống. Tổng 264 dòng phân công, 132 cặp duy nhất; người điền thực tế ghi AI assistant, tên thành viên chỉ là người nhận. Các bản này không tăng số nhãn người và không hoàn tất D01. Khi đã xem đáp án, đọc lại là kiểm có hỗ trợ AI; muốn đo đồng thuận độc lập cần bộ cặp mới chưa lộ đáp án.
