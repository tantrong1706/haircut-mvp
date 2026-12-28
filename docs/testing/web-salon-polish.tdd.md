# CH Hair Web — giao diện khách, chủ salon và nhân viên

Luồng kiểm tra lấy từ yêu cầu làm gọn, rõ chữ trên cả ba vai trò và ảnh chụp giao diện Web trước khi sửa. Mốc so sánh: `1d6f1f1`. Các lệnh dưới đây chạy trong `customer-web/`, dùng dữ liệu mẫu.

## Kiểm thử trước và sau thay đổi

RED `0c4e1d0` → GREEN `e22f666`. Không đổi cách đăng nhập, quyền, dữ liệu, điểm, quà hay vòng quay.

| Luồng | Kiểm thử và lệnh | Trước | Sau |
| --- | --- | --- | --- |
| Nhân viên chuyển từ vòng quay đến hàng chờ, không chọn khách hoặc ghi lượt | `npm run test:run -- src/pages/StaffPage.test.tsx --testNamePattern="jump to"` | Thiếu liên kết | 1 đạt, 11 ngoài bộ lọc |
| Khách đăng nhập bằng điện thoại; quản lý đăng nhập qua email | `npm run test:e2e:run -- e2e/web-barber.spec.ts --grep "both entry forms\|Customer typography" --project=mobile-chromium --output=../.tmp/polish-auth --reporter=line` | Thiếu tên trường, tiêu đề mảnh (300) | 2/2, tiêu đề và nút 600 |
| Chủ tìm khách ở màn hình 320 px, nhận ra nút xóa | `npm run test:owner:browser -- --grep "directory puts" --project=phone-320 --output=../.tmp/polish-directory --reporter=line` | Ô nhập và nút lệch hàng khoảng 61 px | 1/1, cùng hàng, không tràn |

## Rà giao diện

- `src/pages/AuthGate.tsx:365` — tách ảnh và biểu mẫu trên máy tính, sửa tương phản tiêu đề đặt lại mật khẩu; giữ xác thực cũ.
- `src/pages/WebCustomerEntryPage.tsx:273` — đọc rõ nhãn, nội dung và nút OTP. `src/App.tsx:406` — đánh dấu mục đang mở cho trình đọc màn hình.
- `src/pages/OwnerPage.tsx:953` — loại biểu tượng đè lên chữ viết tắt. `src/pages/OwnerPage.tsx:1561` — nhãn trường mời nhân viên luôn hiện. `src/pages/OwnerPage.tsx:1894` — nhóm thao tác theo khách, tách xóa khỏi tác vụ thường dùng.
- `src/pages/StaffPage.tsx:589` — lối tắt đến `#staff-queue`, chuyển tiêu điểm đến vùng chờ tại dòng 668.
- `src/styles/salon-ui.css:792` — thay nút xem ảnh mặc định bằng nút có vùng bấm cao ít nhất 44 px.

## Xác minh

- `npm run test:run -- --maxWorkers=2 --minWorkers=1 --fileParallelism --testTimeout=20000 --coverage --coverage.reporter=text --coverage.reportsDirectory=../.tmp/polish-web-coverage`: 443/443 trên 77 tệp. Độ phủ 82,71% dòng, 80,97% nhánh chỉ trên ba dịch vụ api/firebase/qr theo cấu hình Vitest. Không phải độ phủ giao diện.
- `npm run test:returning:browser -- --output=../.tmp/polish-returning --reporter=line`: 12/12 luồng khách quay lại, gồm nhập tên và kiểm tra số đuôi.
- `npm run test:e2e -- --workers=2 --output=../.tmp/polish-verified-web --reporter=line`: 102/102, gồm kiểm tra tương phản vùng đặt lại mật khẩu với axe, luồng QR, khôi phục phiên, đăng xuất và trang khách. Lệnh npm lồng nhau dùng thư mục kết quả mặc định của Playwright.
- `npm run test:owner:browser -- --workers=2 --output=../.tmp/polish-verified-salon --reporter=line`: 80/80, gồm kiểm tra tên viết tắt, quản lý nhân viên, duyệt, cộng điểm, chỉnh điểm, đổi quà và vòng quay.
- `npm run lint`, `npm run format:check`, `tsc --noEmit`, `npm run build:web`: đạt. Bộ kiểm tra đầu ra xác nhận 62 tệp.
- Chụp riêng 14 màn hình tại mỗi kích thước 320, 390, 1400 px bằng WebKit và Chromium. Không tràn ngang; bấm lối tắt chờ chuyển tiêu điểm và cuộn đến đúng vùng. Tại 390 px hai lối tắt lịch sử và quà nằm cùng hàng, phía trên thanh điều hướng.
- Phạm vi: trình duyệt mô phỏng, dữ liệu mẫu tại máy; chưa thử trên thiết bị vật lý, không gửi OTP, không thay dữ liệu salon thật. Ảnh và bản xem thử chỉ ở thư mục tạm, không đóng gói vào sản phẩm.
