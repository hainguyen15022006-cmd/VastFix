# Nguồn dữ liệu và xác minh

## Phân loại nguồn

- `observed`: người đóng góp xác nhận trực tiếp quan sát hoặc có quyền truy cập bản ghi nguồn, cung cấp nguồn tham chiếu và thời điểm quan sát. Chỉ dùng từ “quan sát thực” sau khi người điều phối kiểm tra.
- `scenario`: tình huống được viết để mô phỏng một quy trình/sự cố có thể xảy ra; luôn ghi rõ là giả lập.
- `synthetic`: dữ liệu tạo ra để thử schema, kiểm thử API hoặc evaluator; không đại diện cho sự cố thực.

Mỗi description ghi riêng nguồn gốc của cluster và description. Bản sao dịch/diễn đạt lại vẫn giữ nguồn gốc của cluster ban đầu. Không suy ra nguồn hoặc thời gian từ nội dung câu chữ.

## Kiểm tra metadata

Trước khi nhận một cluster: kiểm tra building/floor/area/detail đủ phân biệt đối tượng; kiểm tra tác giả mô tả object và occurrence; kiểm tra mốc thời gian/closed state nếu có; kiểm tra tối thiểu 4 câu Việt, 1 câu Anh và một hard negative; kiểm tra quyền sử dụng và xóa thông tin cá nhân. Nếu thiếu căn cứ thì để trạng thái `PENDING`/`UNCERTAIN`, không tự bổ sung dữ kiện.

Vị trí campus trong CP1 là fixture tổng hợp. Scenario draft ở `dataset/scenario-drafts.json` dùng địa điểm giả lập; không khẳng định USTH có phòng/thiết bị được nêu.

## Dấu vết CP1 được giữ nguyên

`evaluation/duplicate-detection/dataset.json` và `dataset.ai-reviewed.json` là hai artifact CP1 riêng. Các ID, mô tả, provenance và quyết định trong đó không được ghi đè bởi CP2. Bản review ngày 23/11 là **AI_REVIEWED**, 14 case được chấp nhận trong phạm vi review và 8 case còn UNCERTAIN; nó không chứng minh quan sát thực hoặc đồng thuận của người.

Nhật ký AI review ghi SHA-256 của nguồn và có materializer kiểm tra hash trước khi tái tạo bản review. Kết quả CP2 runtime của Thành Lê ở commit `7e3dbc5` lấy cùng bản review, có manifest mô hình và evaluator; đó là báo cáo do chủ runtime ghi nhận, chưa được chạy lại trong workspace này.
