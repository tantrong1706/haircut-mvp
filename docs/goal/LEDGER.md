# CH Hair — sổ theo dõi mục tiêu (LEDGER)

**Mục tiêu:** vận hành CH Hair hằng ngày tại salon thật: khách tích điểm/đổi quà trên Web;
chủ biết trước phí, Admin đối soát được tiền thực nhận, chi phí và phần còn lại. Phạm vi cuối:
Customer Web, Admin, thanh toán chính thức, HAIRCUT Manager Android và iOS (chủ/staff).
**Trạng thái 01/12/2026 (Asia/Ho_Chi_Minh): CHƯA HOÀN THÀNH — 0/5 điều kiện đã đủ chứng cứ.**
Không quy đổi các ca test thành phần trăm hoàn thành mục tiêu.

## 0. Quy tắc và giới hạn

- Kỳ đủ = tháng dương lịch Asia/Ho_Chi_Minh, đo liên tục từ 00:00 ngày 1. Khách đủ điều kiện
  có ≥1 lượt xác nhận trong salon/kỳ; chuẩn hóa SĐT/định danh đã xác minh và chống trùng khóa
  salon+khách+kỳ. Chính sách hủy sau xác nhận chưa duyệt.
- Đối chiếu OTP ba lớp: yêu cầu theo salon, SMS Google gửi, chi phí Google tính. Không điền số
  thiếu bằng 0; chi phí dự án không phải chi phí salon. Giá chưa chốt; phần được trừ trước chia
  50/50 phải thống nhất bằng văn bản và dựa trên chứng từ.
- Không bật đo khách thật, đổi IAM/cấu hình Firebase (SMS region, App Check, ngân sách), chuyển
  dữ liệu, bật thu, chốt giá, thanh toán, ký/nộp thay, merge main, deploy production, upload/gửi
  xét duyệt nếu chưa duyệt riêng đúng hành động. Không lộ SĐT, khóa, OTP, raw QR hoặc dữ liệu thật.
  Giữ đăng nhập/tích điểm/quà hiện có. Chỉ test dữ liệu giả, mô phỏng, tài liệu và đọc an toàn.
- Phân biệt chứng cứ: **Đã xác minh** = quan sát có SHA/môi trường/ngày và phạm vi rõ;
  **Đã làm chưa xác minh** = bản nháp/fixture/chưa có chứng cứ vận hành thật;
  **Đang chờ** = cần đúng người duyệt/cung cấp bằng chứng; **Bị chặn** = thiếu nguồn/thẩm quyền/
  phản hồi/thời gian. Chỉ chuyển một điều kiện sang HOÀN THÀNH khi toàn bộ checklist của nó
  đạt, không dùng build, mô phỏng hay draft thay cho biên bản/sao kê/store.

## 1. Nguồn và baseline ngày 01/12

- Repo: [tantrong1706/haircut-mvp](https://github.com/tantrong1706/haircut-mvp).
  Remote main `22e158e5d668e7af657d59b5bee29b29d6206f78`, merge PR #96
  (23/11/2026 19:57 giờ VN). Nhánh công việc riêng `codex/ch-hair-goal-ledger`.
  Không nhập main, không deploy.
- 26/11 theo chủ dự án: Chí Hào dùng thật; tháng 10 có 19 hồ sơ khách khác nhau, 20 lượt
  xác nhận; 35 SMS toàn dự án Google; giá giả định 3.500đ/khách; bộ đếm OTP đã code/test local
  (tắt); báo phí/SePay mô phỏng; đã nộp hồ sơ hộ kinh doanh; chưa thu và app chưa phát hành.
  **Chưa xác minh lại** dữ liệu, kỳ đo, chi phí, tình trạng đăng ký, tiền thực nhận hoặc store.
  19 hồ sơ không tự động được coi là 19 khách đủ điều kiện nếu chưa khớp lượt đã xác nhận.
- `git ls-remote` và danh sách remote xác nhận không thấy `codex/web-otp-reporting`.
  Chưa có nguồn code/report OTP theo salon hoặc SePay mô phỏng nêu trong baseline để rà.
  Không kết luận code chưa từng tồn tại; có thể nằm trên máy/nhánh chưa push.
- Nhánh `codex/auth-cost-optimization` (`6468f47`, [PR #82](https://github.com/tantrong1706/haircut-mvp/pull/82))
  là passkey/cost-control, policy đếm reservation **không** phải OTP salon/billing; main đi trước
  119 commit, branch thêm 7. `codex/monthly-plus-pro-preview` (`c652ea1`,
  [PR #81](https://github.com/tantrong1706/haircut-mvp/pull/81)) chỉ UI dự kiến giá chưa công bố,
  không có thanh toán; main đi trước 119 commit, branch thêm 3. Cả hai PR mở/chưa merge,
  không tự tích hợp.
- `docs/RELEASE_STATUS.md`, `docs/ADMIN_RELEASE_STATUS.md` giữ proof release cũ 05–06/11;
  không phải xác nhận production ngày hôm nay. Đã GET ẩn danh 01/12:
  Customer /, /privacy, /terms, /delete-account và Admin / đều HTTP 200. Web HTML SHA-256
  `6bb26b2858e5abc9777f1c2940347612f771c6ac99fe9cab4d99e49bc1bff9ab`,
  Admin HTML SHA-256 `bb9409bf6430a62166ea2f7fa50e3c6baaed0248bfa7739dcf5f98635cc1b1dc`.
  Admin hash khác biên bản 06/11; không xác minh source deploy chính xác. Cùng HTML 200
  có thể là SPA fallback, không chứng minh các route render hay API hoạt động.
  Không gửi OTP, đăng nhập, sửa dữ liệu hoặc đọc hồ sơ khách thật.

## 2. Tiến độ theo điều kiện hoàn thành

| Điều kiện                                 | Trạng thái hiện tại               | Bằng chứng đã xác minh / đã làm chưa xác minh                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Việc còn lại và cổng mở                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Vận hành salon, quyền và khôi phục     | Chưa đạt — **Đang chờ salon**     | Local trên baseline: Web 417/417, Admin 98/98, Functions unit 119/119, Rules 35/35, integration 281/281. Rules kiểm chủ/staff/khách khác tenant, Storage; callable kiểm adversarial/Admin/owner và các quyền nghiệp vụ. Diễn tập export, restart, import emulator khớp 4/4 record giả. Biên bản Web đã soạn, chưa ký.                                                                                                                                                                                              | Chí Hào + chủ dự án xác nhận bằng biên bản QR, login, tích điểm, hồ sơ, đổi quà trên thiết bị thật; chứng cứ phạm vi deploy và support thật. Diễn tập staging/backup thật chỉ nếu được duyệt riêng; nếu cần thêm phạm vi Storage/Auth phải test bổ sung.                                                                              |
| 2. Ít nhất một kỳ đo đủ, miễn phí         | **Bị chặn**                       | Mô phỏng đủ tháng, khách duy nhất, driver OTP/chi phí, sai biệt và lỗi ghi riêng khỏi nghiệp vụ PASS. Chưa xác minh code OTP báo cáo vì thiếu nhánh; chưa App Check thật, chưa chạy kỳ thật. Dữ liệu tháng 10 chỉ baseline được cung cấp.                                                                                                                                                                                                                                                                          | Cấp nhánh/code local OTP và bằng chứng kiểm thử; chủ dự án duyệt chính xác triển khai thử App Check/đo (cờ mặc định tắt), salon, môi trường, khoảng thời gian. Chỉ khi đã bật đúng đầu tháng mới ghi kỳ; cuối kỳ nhận 3 lớp dữ liệu và đối soát khách; chủ dự án duyệt giá từ số thật.                                                |
| 3. Phí, SePay, đối soát và chia tiền      | **Bị chặn**                       | Có preview Plus/Pro cũ chưa merge; thiết kế sổ, quy trình đối soát và 18 ca fixture tổng hợp PASS (trong đó có thanh toán). Chưa có endpoint SePay hoặc báo phí hiện tại để kiểm thực. Không có sao kê hoặc tiền nhận thật.                                                                                                                                                                                                                                                                                        | Duyệt giá và D1–D3, cơ sở pháp lý/tài khoản nhận; test tích hợp provider sandbox với chữ ký thật, id chống trùng transaction, lỗi/concurrency, sao kê, tắt cờ không ảnh hưởng khách; nghiệm thu màn owner/Admin; phê duyệt phát hành/thu riêng. Chạy ≥1 kỳ thu thật, đối soát và ký thỏa thuận chi phí chia 50/50. Không tự thu/chia. |
| 4. Pháp lý, hỗ trợ và bàn giao            | Chưa đạt — **Đang chờ xác nhận**  | [LEGAL_AND_STORES.md](LEGAL_AND_STORES.md) có bảng nguồn văn bản, áp dụng/không chờ người xác nhận. Đã soạn checklist biên bản & vận hành [ACCEPTANCE_AND_DECISIONS.md](ACCEPTANCE_AND_DECISIONS.md). Repo có privacy/support/runbook; 3 URL policy trả HTML 200, chưa chứng minh nghiệp vụ.                                                                                                                                                                                                                       | Chủ dự án cung cấp kết quả hồ sơ HKD; kế toán/luật sư xác nhận thuế/hóa đơn, TMĐT, dữ liệu cá nhân, đồng ý/xóa/thỏa thuận salon/điều khoản; ký và nghiệm thu thực. Xác minh hệ thống hỗ trợ, tài liệu và người nhận bàn giao.                                                                                                         |
| 5. Web/Admin chính thức + Manager 2 store | Chưa đạt — **Đang chờ phê duyệt** | Web/Admin HTTP 200. 4 workspace build local PASS, Manager 87/87 unit. [PR #97](https://github.com/tantrong1706/haircut-mvp/pull/97) draft head `a1b8609`, [Manager Native](https://github.com/tantrong1706/haircut-mvp/actions/runs/45228238798) CI Android debug và iOS Simulator unsigned success; cùng head Build Web/CodeQL/Lighthouse success. Nhánh `codex/manager-ios-package-proof` `504e65e` (30/11) thêm proof đóng gói unsigned; chưa xác minh workflow của SHA đó. Target source Android 36, iOS 15.0. | Xác minh source/cấu hình Web/Admin live, giám sát & cảnh báo thật. Duyệt D4 và môi trường demo, thử signed Android/iOS trên thiết bị thật, xác minh privacy/xóa/reviewer, closed-test nếu thuộc diện, ký và xin duyệt từng lần gửi/phát hành; bằng chứng store + smoke sau release. Build/CI không phải app đã phát hành.             |

## 3. Bằng chứng kỹ thuật mốc 01/12

Mọi lệnh kiểm thử code đều từ baseline trên, Node 24.22.3 (repo CI yêu cầu Node 22;
không coi môi trường này là CI chính thức), Java 21, npm ci --ignore-scripts,
Firebase CLI 15.35.0 chỉ cho demo/emulator; không ghi biến ra ngoài repo. Repo workflow
pin CLI 15.22.3, dùng phiên bản mới hơn trong lần chạy cô lập theo tiền lệ tài liệu Admin.
Không sử dụng credential thật, SMS thật hoặc production deploy.

| Lệnh / phạm vi                                                                                                                                               | Kết quả                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cd firebase/functions && npm run test:unit`                                                                                                                 | 119/119 PASS                                                                                                                                                                                                                                                                                                                                   |
| `cd customer-web && npm run test:run`                                                                                                                        | 417/417 PASS (74 file), gồm normalizeVietnamPhone đã có                                                                                                                                                                                                                                                                                        |
| `cd apps/admin-web && npm test`                                                                                                                              | 98/98 PASS (9 file)                                                                                                                                                                                                                                                                                                                            |
| `cd apps/manager-mobile && npm test`                                                                                                                         | 87/87 PASS (23 file)                                                                                                                                                                                                                                                                                                                           |
| Rules: `firebase-tools@15.35.0 emulators:exec --project demo-haircut --only firestore,storage "npm --prefix functions run test:rules:emulator"` từ firebase/ | Lần 1: 28 PASS, 7 FAIL Storage (5 unauthorized, 2 timeout). Retry chỉ bỏ proxy trong process emulator loopback đã tải sẵn (không đổi rule): 35/35 PASS. Cảnh báo evaluation uploadGrantVersion thiếu trên một fixture được ghi nhận, không sửa/nới guard.                                                                                      |
| Integration: cùng emulator/config, `npm --prefix functions run test:integration:emulator`                                                                    | 281/281 PASS (13 file), chạy tách khỏi Rules sau lần đầu                                                                                                                                                                                                                                                                                       |
| Functions build; Customer Web CI fixture build; Admin build; Manager Web bundle build                                                                        | 4/4 PASS; Manager có cảnh báo chunk >500kB, không phải lỗi build hay native release.                                                                                                                                                                                                                                                           |
| `node --test test/goal-billing-simulation.test.mjs`                                                                                                          | 18/18 PASS. Chỉ acceptance model dữ liệu giả, không có SDK/provider hoặc runtime billing.                                                                                                                                                                                                                                                      |
| `bash test/helpers/goal-restore-drill.sh`                                                                                                                    | Lần 1 seed 4/4 nhưng hub export không truy cập được; retry bỏ proxy loopback, cache CLI/jar sẵn có: export thành công, restart/import, verify 4/4 giá trị khớp. Project `demo-ch-hair-recovery`, port 18080, temp snapshot xóa sau chạy. Không phải restore backup production/staging thật.                                                    |
| Root `node --test test/*.test.mjs`                                                                                                                           | Lần 1 thiếu dependencies, 97 PASS/7 FAIL; sau npm ci 170 PASS/1 FAIL (17 fixture mới lúc đó). Lỗi còn lại thực thi preflight PowerShell, host không có pwsh (spawn status null). Không bỏ hoặc sửa assertion. Kết quả cuối sau 18 fixture mới: 171 PASS/1 FAIL trên 172. Secret scan 777 tracked files và CSP check PASS, không in credential. |
| Browser E2E                                                                                                                                                  | Không chạy được: tải Chrome for Testing Playwright bị HTTP 403 nhiều lần; chromium hệ thống thiếu executable. Không tuyên bố PASS. Bằng chứng browser CI ở các SHA/PR cũ không thay cho chạy mới.                                                                                                                                              |

Lệnh khôi phục có thể chạy lại trên máy dev có CLI/Java/emulator cache. Nếu môi trường proxy
làm hub/Storage loopback lỗi, chỉ bỏ proxy trong child process test sau khi đã tải CLI/jar,
không đổi proxy hệ thống hay rule; ví dụ:

```bash
env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy \
  -u npm_config_http_proxy -u npm_config_https_proxy npm_config_offline=true \
  bash test/helpers/goal-restore-drill.sh
```

Chứng cứ source phân quyền chi tiết: `firebase/functions/test/firestore.rules.test.ts`
(đọc salon mình, sai branch, owner không sửa điểm trực tiếp/salon khác, không tự cấp
Admin), `adversarial.audit.test.ts` (owner submit salon khác, truy cập khách/quà salon khác),
`adminSupport.integration.test.ts` (quyền Admin có scope, cursor sai tenant, transaction/audit),
`webCustomer.integration.test.ts` và `ownerWorkspace.integration.test.ts`.
Những test này thực thi source trên emulator, không phải giấy chứng nhận bảo mật toàn hệ thống.

## 4. Quyết định và phụ thuộc

- **G0 — thiếu source:** chủ dự án cung cấp/đẩy nhánh `codex/web-otp-reporting` lên remote
  riêng hoặc bản patch và dữ liệu mô phỏng SePay, không có secret/thông tin khách. Mở bước
  review code thực, regression và chuẩn bị shadow measurement, chưa bật.
- **G1 — nghiệm thu salon:** chủ Chí Hào và chủ dự án xác nhận phiên bản/biên bản Web.
  Mở điều kiện vận hành thật. Nếu phải tạo thử/phát sinh SMS/điểm, cần duyệt cụ thể.
- **G2 — pilot:** chủ dự án duyệt chính xác phiên bản, salon, App Check môi trường được duyệt,
  flag và rollback. Nếu chưa bật lúc 00:00 ngày 01/12/2026 thì tháng 12 không đủ;
  kỳ sớm nhất có thể là tháng 01/2027 nếu chuẩn bị và được duyệt kịp. Không tự bật theo lịch.
- **G3 — D1/D2/D3:** hủy lượt, phân bổ chung, khoản trừ chia 50/50; chủ dự án/kế toán/các bên
  duyệt [đề xuất](ACCEPTANCE_AND_DECISIONS.md#4-bốn-quyết-định-chưa-chốt--trình-chủ-dự-án-không-triển-khai-tự-động).
  Mở giá sau kỳ số thật và sổ phí chính thức.
- **G4 — pháp lý:** kết quả HKD, kế toán/luật sư xác nhận bảng; chủ dự án duyệt ký/nộp/thu riêng.
- **G5 — D4 + native:** chủ dự án chọn loại account dựa trên tư cách đã xác minh; duyệt
  môi trường demo, device test, ký, upload/review/release từng cổng. Google closed-test nếu
  áp dụng không thể rút ngắn bằng CI. Không tự mua tài khoản/chứng chỉ.

## 5. Nhật ký mốc

| Ngày       | Mốc                                   | Trạng thái và giới hạn                                                                      |
| ---------- | ------------------------------------- | ------------------------------------------------------------------------------------------- |
| 01/12/2026 | M0 baseline remote + HTTP             | Đã xác minh main/nhánh/PR và URL HTTP, chưa xác minh prod version/dữ liệu thật.             |
| 01/12/2026 | M1 test local/mô phỏng + restore demo | Đã xác minh số test mục 3; giữ lỗi lần đầu/bị chặn, không coi provider hoặc pilot thật đạt. |
| 01/12/2026 | M2 biên bản, đề xuất và pháp lý/store | Đã làm tài liệu nháp, nguồn chính thức đã tra; mọi quyết định/biên bản còn chờ.             |

Tiếp tục bằng cách cập nhật dòng trạng thái và bằng chứng của **đúng mốc** sau khi nhận
source/đã duyệt. Không tự merge, deploy, đổi cấu hình hoặc bật thu khi chờ. Không đánh dấu
hoàn thành cho tới khi cả năm điều kiện đủ chứng cứ thật.

Mốc M3: secret scan và CSP đồng bộ PASS; root 171/172 (thiếu pwsh); diff chỉ docs/test helper. Không thay runtime, rules, config, workflow hoặc dependency.
