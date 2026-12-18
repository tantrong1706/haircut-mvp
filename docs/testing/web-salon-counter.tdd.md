# Quầy salon trên Web — 16/12/2026

Yêu cầu trực tiếp: giữ nhận diện tối và đỏ cam của Web, quay vui tại quầy, thêm
khách trực tiếp và tìm theo tên hoặc ba số cuối. Chỉ thay đổi Web và hỗ trợ
tra cứu trong `searchSalonCustomers`. Không sửa hoặc phát hành ứng dụng native.

## Bằng chứng

- RED `b3c5e5a`: giao diện chưa có vùng vòng quay và ô tìm 3 số; truy vấn
  `007` bị từ chối trong Firestore Emulator.
- GREEN `c96bd3e`: hai trang có vòng quay không ghi dữ liệu, giữ luồng thêm khách
  không SMS và lựa chọn riêng từng khách khi trùng đuôi. Ba số là khóa tra cứu;
  không dùng làm mã xác thực. Các API điểm và quà vẫn kiểm tra ID và 4 số như cũ.
  Che số trên giao diện không có nghĩa là thay đổi hợp đồng dữ liệu cho người đã có quyền.

| Mục kiểm tra | Bằng chứng tại máy |
| --- | --- |
| Web | `npm run test:run -- --maxWorkers=2 --minWorkers=1 --fileParallelism --testTimeout=18000 --coverage --coverage.include=src/features/salon/** --coverage.reporter=text --coverage.reportsDirectory=../.tmp/web-coverage`: 426/426 đạt trước khi chỉnh bố cục cuối. |
| Tái kiểm tra Web | `npm run test:run -- src/pages/OwnerPage.regression.test.tsx src/pages/StaffPage.test.tsx src/components/ReturningCustomerPoints.test.tsx src/features/salon src/features/owner/OwnerPanels.test.tsx src/components/CustomerNameEditor.test.tsx src/components/CustomerPointAction.test.tsx src/services/customerSuffixLookup.test.ts --coverage --coverage.include=src/features/salon/** --coverage.reporter=text --coverage.reportsDirectory=../.tmp/counter-coverage`: 68/68 đạt. Hai mô-đun mới: 100% dòng, 97,82% nhánh, không phải độ phủ toàn ứng dụng. |
| Chủ salon | `npm run test:owner:browser -- --output=../.tmp/owner-isolated --reporter=line --workers=2`: 70/70 đạt. Có kiểm tra các tab, tạo lượt, nút xác nhận, quay và tìm khách. |
| Nhân viên | `npm run test:returning:browser -- --output=../.tmp/staff-isolated --reporter=line`: 12/12 đạt. Hai khách trùng 678 nhưng số thứ tư khác nhau; chỉ hồ sơ đã chọn mới được dùng cho thao tác. |
| Giao diện | Playwright trên hai trang mẫu, chặn mạng ngoài localhost: Pixel 5, iPhone 13, 320×568, 1280×900. 8/8 đạt, gồm khớp kim sau hai lượt quay, mở/đóng biểu mẫu, không tràn ngang. |
| Máy chủ | Trong `firebase`: `npx --yes firebase-tools@15.22.3 emulators:exec --project demo-haircut --only firestore "npm --prefix functions exec -- vitest run --testTimeout=20000 test/adversarial.audit.test.ts"`: 28/28 đạt, gồm phân trang, số 0 đầu, kiểm tra chi nhánh và cách ly salon. |
| Công cụ | Web: lint, format:check, build:web đạt. Functions: typecheck, lint, format:check, build và 119/119 kiểm thử đơn vị đạt. |

Lần đầu kiểm thử chủ salon có một lỗi hết thời gian trên tablet; chạy riêng
hai lần đều đạt. Khi chạy song song, các máy chủ thử nghiệm dùng chung cache,
gây HTTP 504 Outdated Optimize Dep cho qrcode.js. Đã dừng lần chạy lỗi, tách
cache Vite và chạy lại cả hai bộ trình duyệt thành công, không nới timeout.

Chưa chạy CI hay thử dữ liệu thật. Không gửi OTP, không cộng điểm hoặc cấp quà thật.
Khi được duyệt, cần triển khai API tìm khách trước bản Web; API vẫn nhận truy vấn 4 số
từ trình duyệt cũ. Không cần sửa hàng loạt hồ sơ.

## Bổ sung: Tổng quan chỉ còn một vòng quay có kiểm tra điểm

Chủ chọn khách ngay trên vòng quay. Thợ có quyền tra cứu dùng luồng tương tự tại chi
nhánh được phân công. Gói quà chỉnh ở Vòng quay; thêm khách và báo cáo nằm trong
Duyệt điểm. Chỉ tải và làm mới báo cáo khi chủ mở mục này.

- RED `1f6f0a9`, `0196242`, `950f1de`: còn biểu mẫu ở Tổng quan, thiếu nhãn quà đã lưu,
  thiếu ô tìm khách và chưa chấp nhận số di động đầy đủ trong chế độ vòng quay.
- GREEN `3768dbf`: trình duyệt khóa nút cho đến khi chủ hoặc thợ chọn khách đủ điểm.
  Server xác minh lại khi quay, bỏ qua ô đã tắt, từ chối cấu hình cũ, không ghi lịch
  sử quà và không trừ điểm. Kết quả không phải là mã đổi quà.

| Kiểm tra | Kết quả |
| --- | --- |
| Web `npm run test:run -- --maxWorkers=2 --minWorkers=1 --fileParallelism --testTimeout=18000 --coverage --coverage.include=src/features/salon/** --coverage.include=src/features/owner/OwnerReport.tsx --coverage.reporter=text --coverage.reportsDirectory=../.tmp/new-wheel-coverage` | 432/432. Độ phủ trên phạm vi đã chọn: 98,67% dòng, 92,14% nhánh. |
| `npm run test:owner:browser -- --output=../.tmp/owner-points-gate --reporter=line --workers=2` | 70/70, gồm chọn khách, vòng quay, quản lý quà, chuyển tab, báo cáo và nhập trực tiếp. |
| `npm run test:returning:browser -- --output=../.tmp/staff-points-gate --reporter=line` | 12/12 kiểm thử hồi quy tìm khách và thao tác thợ. |
| Functions `npm run check` và `npm run build` | 119/119 bài đơn vị, đồng bộ hợp đồng, kiểu, lint, định dạng và build đạt. |
| Firestore Emulator `test/adversarial.audit.test.ts` như lệnh ở trên | 30/30, gồm sai salon/chi nhánh, thợ chưa được cấp quyền, số đầy đủ, tên, ba số, điểm vừa giảm và thay đổi cấu hình. |
| Web `npm run lint`, `npm run format:check`, `npm run build:test`, `npm run build:web` | Đạt. |

Phạm vi cần phát hành sau khi duyệt: `searchSalonCustomers`, `previewSalonWheel` và Web.
Chưa phát hành, chưa sửa Rules/IAM, không dùng hồ sơ thật để thử.

## Quay thưởng tại quầy thay cho quay thử

- RED `d049d14`: 4 bài Web thiếu hộp xác nhận/lượt thật, 4 bài Firestore thiếu
  API hoặc bước xem điểm còn trả về một kết quả quay thử.
- Chủ salon hoặc thợ có quyền đổi quà, đúng chi nhánh, tìm và chọn một khách,
  xác nhận mức trừ trước khi quay. Cài đặt trừ điểm khi khách tự quay không đổi.
  Máy chủ trừ điểm và ghi kết quả cùng giao dịch. Ô không trúng không sinh mã quà.
  Nút thử lại giữ nguyên mã lượt, không cho tự chọn kết quả hay quay lại miễn phí.
- Kiểm thử bằng dữ liệu giả: Web tập trung 50/50 (99,38% dòng, 93,30% nhánh
  trên phạm vi salon và OwnerReport), Playwright chủ 70/70, tìm khách thợ 12/12;
  Functions đơn vị 119/119, Firestore adversarial 34/34 gồm hai người thao tác
  đồng thời. Lint, định dạng, build Functions, Web test và Web production đạt.
- Mục tiêu phát hành: `searchSalonCustomers`, `previewSalonWheel` (chỉ đọc),
  `spinSalonWheel` và Customer Hosting. Không thử ghi dữ liệu production.
