# CP5 AI — bản demo tích hợp cho Hải Anh, Thành Lê và Hoàng Anh

Nhánh dùng chung: `demo/cp5-ai`. Nền: `main` `c3cb605`; nhận nguyên nhánh
`feat/thanh-le-cp5-ai` tại `6416f67`. Đây là tích hợp AI CP5 vào bản demo
CP3/CP4 đã chốt, không bao gồm các nhánh CP5 riêng của Chúc/Sơn/Công Thành.
Mã bản cần ghi khi kiểm lại: `git rev-parse HEAD` trên nhánh này.

## Cấu hình đã giữ

- E5 thật, `multilingual-e5-small-q8-v1`, model/tokenizer theo manifest của Thành.
- Gợi ý đa nguồn `multisource`, tối đa 5 Issue, ngưỡng 0.35.
- Phân loại 0.85, margin 0.08; được phép không gợi ý loại. Không tự chỉnh ngưỡng
  theo dữ liệu 25 ca đã được nhóm xem. Người dùng vẫn tự chọn loại và gửi phiếu.
- Hai proxy AI timeout 5 giây. Model thiếu/lỗi/timeout không chặn tạo Report.
- Overlay `compose.cp5-demo.yaml` bật gộp mở rộng, SLA và seed danh mục diễn tập
  rõ ràng. Lịch SLA và các tầng/khu vực seed vẫn là minh họa theo tài liệu gốc.
- Bản kiểm và dữ liệu đều tách khỏi database/volume demo cũ. Không nhập bảng
  25 ca, ngày giờ giả định hoặc nhãn người thật vào seed trong lần ghép này.

## Dựng lại trên máy demo

1. Fetch và chuyển sang `demo/cp5-ai`, đối chiếu commit nhóm gửi. Máy cần Node 24,
   Docker Compose, Chrome cho ca trình duyệt. Cài dependencies bằng `npm ci`;
   không dùng lại thư viện cũ của checkpoint trước nếu thiếu package trong lockfile.
2. Chạy `npm run demo:env`. Chuẩn bị model đã kiểm checksum theo
   [model card của Thành](Thanh_Le_CP5_Model_Card.md). Điền vào `.env` các mục bên
   dưới. Không đưa `.env`, model, mật khẩu hoặc dữ liệu riêng lên Git.

```dotenv
# VASTFIX_MODEL_DIR phải là đường dẫn tuyệt đối tới thư mục chứa hai file model.
# Sửa đường dẫn này cho đúng máy của bạn trước khi chạy.
VASTFIX_MODEL_DIR=/absolute/path/to/verified-e5-model
VASTFIX_IMAGE_TAG=cp5-ai-demo
VASTFIX_WEB_PORT=3195
VASTFIX_DB_PORT=55515
VASTFIX_AI_PORT=18187
VASTFIX_MAIL_UI_PORT=18035
```

3. Dùng project riêng dưới đây. Chỉ dùng cho demo local, không đưa cấu hình DB
   phát triển hoặc phiên demo này ra Internet.

```sh
docker compose -p vastfix-cp5-ai-demo -f compose.yaml -f ai-service/compose.e5.yaml -f compose.cp5-ai.yaml -f compose.cp5-demo.yaml --profile sla up -d --build --wait
```

Web: `http://127.0.0.1:3195`; Mailpit: `http://127.0.0.1:18035`;
AI ready: `http://127.0.0.1:18187/ready` (200, đúng model version).
Migration container kết thúc mã 0 là bình thường. Mật khẩu local do `demo:env`
tạo nằm trong `.env`; không gửi thông tin đó lên issue/commit công khai.

4. Trước khi trình chiếu, chuẩn bị dữ liệu diễn tập sạch của buổi demo. Bài kiểm
   tự động tạo tài khoản/phiếu tổng hợp có đánh dấu, không phải dữ liệu khảo sát.
   Không xóa volume cũ của nhóm để dọn các phiếu kiểm thử.

## Kết quả kiểm trên máy Hải Anh, 23/12/2026 (UTC+07)

| Kiểm | Kết quả |
| --- | --- |
| Typecheck, production build | PASS với dependencies trong lockfile |
| AI service tests | 31 passed; một cảnh báo deprecation từ thư viện |
| CP2 ba vai trên Chrome + PostgreSQL thử riêng | 9 nhóm PASS; tạo ảnh, nhân viên, trả lại/nộp lại, đóng/mở, gộp/hủy, xung đột, quyền |
| CP3 foundation + manager browser | 11 nhóm PASS |
| CP4 + CP5 E5 thật + AI browser + SLA + manager browser | 23 nhóm PASS |
| Compose DB/migrate/mail/AI/web/SLA | PASS, migrate exit 0 và các dịch vụ chạy khỏe |
| Compose browser: email thật qua Mailpit, E5, lưu Report, quản lý, phân trang, quyền | PASS; gồm lọc CLOSED/SUBMITTED, VI/EN và phân trang trên 25 phiếu |

CP5 kiểm trực tiếp hai runtime khác nhau: E5 có model trả ready 200 và E5
thiếu model trả 503. Trên Next production build, đã thử VI/EN, lý do gợi ý,
follow không tạo Report, snapshot sau hủy gộp, loại bỏ ca đóng và đưa lại khi
mở, lỗi HTTP, model thiếu và timeout; các ca lỗi vẫn tạo Report với loại chọn tay.
Chrome kiểm thêm gửi từ giao diện khi model thiếu. Các bài CP2/CP3 kiểm phần
giao diện ba vai; test CP2 chủ động tắt AI để kiểm luồng dự phòng.

Đã cập nhật bài `check-stack-browser.mjs` cũ: thay kỳ vọng bộ lọc chỉ có một
trạng thái bị khóa bằng kiểm lọc CLOSED/SUBMITTED thật qua API và giao diện.
Không thay đổi logic sản phẩm để làm bài kiểm qua.

Các bằng chứng được lưu trong `docs/evidence/cp5-ai-demo-2026-12-23/`.
Không coi kết quả chức năng này là chỉ số chất lượng AI hay nhãn độc lập.
Không dùng số đo Windows của Thành như số đo tốc độ máy Hải Anh.

## Lệnh QA đã chạy

```sh
npm run typecheck
npm run build
node scripts/check-cp2-integrated.mjs
node scripts/check-cp3-foundation.mjs --manager-browser
```

Đối với CP5, dựng hai service loopback riêng (có model/thiếu model), đặt
`CP4_REAL_AI_URL` và `CP5_MISSING_AI_URL`, rồi chạy:

```sh
node scripts/check-cp4-platform.mjs --cp5-ai --ai-browser --sla --manager-browser
```

Bài kiểm tạo PostgreSQL dùng một lần, có các cổng riêng theo runner. Không trỏ
vào DB của buổi demo. Chrome mặc định; đổi `PLAYWRIGHT_CHANNEL` nếu cần.

## Bàn giao tiếp theo

- Thành Lê: chạy lại T04/T12 trên đúng commit và máy Hoàng Anh chuẩn bị; ghi mode,
  model version và nếu đo tốc độ thì đo mới bằng `benchmark_cp5.py`.
- Dương + Thành Lê: tập gợi ý VI/EN, theo dõi, gửi riêng và phục hồi khi AI lỗi.
- Hoàng Anh: dựng lại bằng bốn file Compose trên, kiểm cổng/model/.env, rồi tập
  trên thiết bị trình chiếu và ghi bằng chứng cùng commit. Máy khác máy hiện tại
  chưa được chứng nhận bằng kết quả kiểm trên đây.
- Hải Anh: giữ kịch bản 15 phút đã chốt. Bản ghép này xử lý phần AI CP5; việc rà
  bảng 25 ca, đọc nhãn độc lập, các nhánh CP5 khác và tổng duyệt cả bài tiếp tục
  theo kế hoạch, không tự đánh dấu hoàn thành từ lần kiểm kỹ thuật này.
