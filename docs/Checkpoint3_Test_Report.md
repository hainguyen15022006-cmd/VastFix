# CP3 · Báo cáo QA và tích hợp

Người giữ: Hoàng Anh (QA/tích hợp). **Bản 2, 17/12/2026** (bản 1 ngày 10/12 chỉ có baseline CP2 vì khi đó chưa có API CP3). Chỉ ghi PASS khi đã chạy trên commit ghi dưới đây và có log. PASS của CP2 không thay cho test CP3.

## Kiểm lại trên bản ghép QA

Bản ghép trên nền `7041c99` đã chạy lại script QA CP3, đạt 14/14 nhóm G1/G2. Đợt kiểm mới có thêm Playwright 76/76 ở cổng tùy chỉnh, Web gọi E5 thật và Docker nâng cấp/restart. Phạm vi và giới hạn của lượt mới ghi trong [báo cáo kiểm thử CP4](cp4/CP4_Test_Report.md#kiểm-lại-trên-bản-ghép-qa).

Các kết luận bên dưới ghi lần chạy gốc của Hoàng Anh. Hai cụm thực địa, nhãn độc lập, diễn tập và xác nhận của thầy cần bằng chứng của nhóm.

## Kết luận đợt chạy gốc

- **Kỹ thuật G1 và G2: ĐẠT trên bản ghép, trong môi trường đã thử.** Script QA độc lập 14/14 nhóm PASS; mọi suite của thành viên chạy lại trên cùng bản ghép đều PASS. Không phát hiện P0/P1.
- **G3 chưa đóng hoàn toàn.** Còn thiếu: Docker cài sạch/restart cho bản CP3 (E01/E02), E5 thật, kiểm tay giao diện (đổi tài khoản, EN, màn hẹp) trên stack thật, video demo. Đây là thiếu bằng chứng, không phải lỗi đã thấy.
- **Dữ liệu: PARTIAL.** Bộ CP3 của Công Thành có 16 cụm/100 mô tả nhưng provenance là SCENARIO, occurrence UNVERIFIED, mới một lượt review tham chiếu; chưa có hai nhãn người độc lập. 2 cụm thật của Hoàng Anh: WAITING.
- **Thầy nghiệm thu: chưa.**

## 1. Bản được kiểm

| Mục | Giá trị |
| --- | --- |
| Nhánh QA | `test/cp3-integration` |
| Commit code được test | `158e5da` = `origin/feat/cp34-sla-manager-integration` `b3d5e04` (Hải Anh, 17/12) + merge `origin/feat/cp4-final-evaluation` `ada57a3` (Công Thành). Commit QA phía trên chỉ thêm tài liệu, log và script QA. |
| Đã có trong bản ghép | `feat/cp3-follow-foundation` 6baeb24 · `feat/cp3-feedback-notifications` 5017f43 · `feat/cp4-platform-catalog-map` f544795 · `feat/cp3-manager-overview` f4eea90 · `codex/thanh-le-cp3-cp4` c3e56e8 · `feat/duong-cp3-cp4` 7f9173e · `feat/cp3-independent-evaluation` 46bedea · `feat/cp4-final-evaluation` ada57a3 · nền `main` 057ca4f |
| Xung đột khi ghép | Không có. Không sửa code của thành viên. |
| Môi trường E1 | Linux x86_64 cloud (Ubuntu 24.04), Node 24.24.0, npm 11.21.3, PostgreSQL 17 tạm qua `embedded-postgres`, Google Chrome for Testing 158 (Playwright `chrome`), Python 3.13.18; user thường, không root. |
| Thiết bị/trình duyệt đã thật sự dùng | **Chỉ E1.** Chưa chạy bản này trên Windows, Docker, Safari/iOS hay điện thoại thật. |
| Thời điểm chạy | 17/12/2026, 15:52-16:00 UTC (22:52-23:00 giờ Việt Nam) |
| Bằng chứng | [`docs/qa-evidence/2026-12-17_158e5da/`](qa-evidence/2026-12-17_158e5da/) |

## 2. Suite tự động (E1, commit 158e5da)

| Lệnh | Kết quả | Log |
| --- | --- | --- |
| `npm run typecheck` | PASS | `typecheck.log.txt` |
| `npm run build` | PASS | `build.log.txt` |
| `npm run test:smtp` | PASS 4/4 | `smtp.log.txt` |
| `npm run test:workflow` | PASS | `workflow.log.txt` |
| `npm run test:photos` | PASS 9/9 nhóm | `photos.log.txt` |
| `npm run test:merges` | PASS 12/12 nhóm | `merges.log.txt` |
| `npm run test:reporter-flow` | PASS 7/7 nhóm | `reporter-flow.log.txt` |
| `npm run test:cp3-foundation` (Hải Anh/Chúc) | PASS 10/10 nhóm (nhóm AI thật tùy chọn không bật) | `cp3-foundation.log.txt` |
| `npm run test:cp4-platform` (gồm SLA workflow) | PASS 12/12 nhóm | `cp4-platform.log.txt` |
| `node scripts/check-duong-cp2.mjs --cp34` (Dương) | PASS | `duong-cp34.log.txt` |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:ui` | PASS 76/76 (fixture/route, gồm test CP3 của Sơn và Dương) | `ui.log.txt` |
| `npm run test:cp2` | PASS 9/9 nhóm, ba vai qua UI thật | `cp2.log.txt` |
| `pytest ai-service/tests` | PASS 31/31 | `ai-pytest.log.txt` |
| `pytest evaluation/duplicate-detection` | PASS 107, skip 1 | `eval-pytest.log.txt` |
| **`node scripts/qa-cp3-g1g2.mjs` (QA)** | **PASS 14/14 nhóm** | `qa-cp3-g1g2.log.txt`, `qa-cp3-g1g2.json` |

Hồi quy CP2: không có lỗi so với baseline 10/12 (`3a9d1ea`).

## 3. Kiểm độc lập G1/G2 của QA

`scripts/qa-cp3-g1g2.mjs` do QA viết riêng, không dùng lại assert của BE. Năm tài khoản (REPORTER A/B, STAFF A/B, MANAGER), PostgreSQL tạm, Better Auth thật, `next start` production, gọi HTTP trực tiếp. AI chỉ là fixture để có `followToken`.

| Nhóm | Ca trong ma trận | Đã kiểm |
| --- | --- | --- |
| G1 follow | F01-F07, F09 | Chưa đăng nhập 401; RB đổi UUID không follow/xem summary được; follow qua gợi ý không tạo Report/Issue; follow lặp và hai request song song vẫn 1 dòng; summary không chứa ảnh, email hay ID người báo; RB vẫn không đọc được ảnh; bỏ follow lặp an toàn |
| G1 thông báo | N01, N03-N05 | Assign tạo đúng 1 thông báo cho SA; assign version cũ 409 không để lại thông báo; SB/RB không mark-read được của SA; mark-read lặp giữ `readAt`; unreadCount giảm đúng 1 |
| G2 đóng/feedback | FB01-FB11 | Đóng: chỉ RA (người báo) và RB (follower) nhận, mỗi người 1; chưa đạt thiếu lý do bị chặn; STAFF/người ngoài bị chặn; lặp y nguyên trả bản cũ, khác nội dung 409; không tự reopen; manager nhận 1 thông báo chưa đạt, hài lòng không báo; chỉ manager xem/ghi nhận, ghi nhận lặp giữ thời điểm; reopen chặn `closeEventId` cũ; đóng lần hai có cycle mới, phản hồi lần một còn nguyên |
| Overview | OV01, OV02, OV04 | Chỉ manager; tổng = tổng theo trạng thái; nguồn đang gộp không bị đếm đôi, reverse đếm lại đúng |
| Ca khó | H01-H03 | RA vừa báo đích vừa follow nguồn chỉ nhận 1 thông báo; chủ nguồn nhận cập nhật đích; reverse: nguồn về, không chép kết quả đóng, chủ nguồn mất quyền phản hồi đích, nguồn `reviewRequired` |

Các ca race/rollback còn lại (N02, H04, H05) và classify khi AI lỗi (H07) được kiểm bằng test của BE, QA chạy lại trên cùng bản ghép. Chi tiết từng dòng ở [ma trận](Checkpoint3_Test_Matrix.md).

## 4. Hồi quy workflow/merge/ảnh, AI bật/tắt, validator (Bước 3)

| ID | Phạm vi | Kết quả |
| --- | --- | --- |
| R01-R08 | Workflow/merge/ảnh/UI/ba vai CP2 | PASS (mục 2) |
| R09a | AI tắt | PASS: `test:cp2`, `test:reporter-flow`, foundation (timeout/503/JSON hỏng) vẫn gửi được báo cáo |
| R09b | AI bật, runtime baseline thật | PASS: uvicorn `/health` 200 `baseline-v1`, `/ready` 200, `/duplicates` 200, payload sai 422, `/classify` 200 (abstain null/null với mô tả mẫu, model `baseline-v1:classify-v1:t0.85:m0.08`). Log `ai-on-baseline.log.txt` |
| R10 | AI E5 thật | NOT RUN: môi trường thử không tải được model từ huggingface |
| R12 | Validator dữ liệu | PARTIAL: 107 test PASS; `workflow.py validate` của Công Thành cần `VASTFIX_EVAL_DATA` (dữ liệu riêng ngoài repo), QA chưa có quyền truy cập nên chưa chạy lại. Không sửa nhãn để validator xanh |
| E04 | Preview CP3 ở production | PASS: `/vi` và `/en/manager/cp3-preview` 404 |
| E01-E03 | Docker cài sạch, restart, nâng cấp DB Docker thật | NOT RUN cho bản này (lượt 10/12: Docker Hub 429). Nâng cấp CP2→CP3→CP4 đã PASS trên DB tạm trong test BE |

## 5. Lỗi và ghi chú

| ID | Mức | Mô tả | Owner | Trạng thái |
| --- | --- | --- | --- | --- |
| QA3-01 | P2 | npm 11.21 không chạy install script của `embedded-postgres`, `@prisma/engines`, `prisma`, `esbuild`, `@swc/core`; script API lỗi nếu không chạy tay. Cách làm tiếp ở runbook mục 2. Đề nghị chốt `allowScripts` trong `package.json`. | Hải Anh (quyết định) | OPEN |
| QA3-02 | Ghi chú | Thiếu `.env` thì typecheck/build lỗi `DATABASE_URL`. Runbook yêu cầu `npm run demo:env` trước. | QA | Đã ghi runbook |
| QA3-03 | Ghi chú | Triage bắt buộc `dueAt` khi chưa có policy SLA hoạt động (ghi cho người viết test/demo). | — | Không phải lỗi |
| QA3-04 | Thiếu bằng chứng | Docker sạch/restart, E5 thật, kiểm tay UI EN/đổi tài khoản/màn hẹp, video demo | QA | OPEN |

**P0 = 0, P1 = 0 trong phạm vi đã chạy.** Chưa ghi đạt G3 vì QA3-04 còn mở.

## 6. Dữ liệu

| Mục | Trạng thái |
| --- | --- |
| Bộ CP3 Công Thành `vastfix-cp3-reviewed-reference-v2` | 16 cụm × 6 mô tả + 4 báo cáo thiếu thông tin; SCENARIO/UNVERIFIED; 1 review tham chiếu, chưa có hai nhãn người độc lập → PARTIAL |
| 2 cụm thật của Hoàng Anh | WAITING: mẫu ở [`qa/cp3-du-lieu/`](qa/cp3-du-lieu/) |
| Đọc gói độc lập của Hoàng Anh | WAITING: chưa có gói đọc ẩn đáp án được phát |
