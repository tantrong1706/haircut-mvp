# Chữ và vòng quay khách Web

Yêu cầu trực tiếp: khách đọc được quà, điểm và kết quả, dùng nút ở tâm trên điện thoại.
Không đổi API, xác suất hay cách cập nhật điểm. Kiểm thử tại customer-web với phiên giả.

| Bảo đảm | RED | GREEN |
| --- | --- | --- |
| Nhãn quà đúng dữ liệu salon, thông báo kết quả và mức điểm cho khách | 0654556: 3 bài Vitest lỗi; 3 trình duyệt thấy nút ngoài vòng | 583a7b2: 34/34 bài, 6/6 kiểm tra hình học và thời gian quay |
| Thẻ đọc được, không bị thanh dưới che nút | c21caf1: cỡ nhãn cũ 11px, fdc4238: đáy nút 590,8px vượt mép nav 560px | 4d2f03c, fcb03b6: nhãn từ 14px, bố cục đạt 320px và 360px |
| Không mở quay bằng quà mặc định khi chưa tải được cấu hình | fdc4238: nút vẫn khả dụng | fcb03b6: khóa tới khi tải lại thành công |

- `npm run test:run -- src/pages/WheelPage.test.tsx src/pages/HomePage.test.tsx src/pages/RewardsPage.test.tsx --coverage --coverage.include=src/pages/WheelPage.tsx --coverage.include=src/components/CustomerPrizeDial.tsx --coverage.reporter=text --coverage.reportsDirectory=../.tmp/guest-wheel-coverage`: 35/35. Độ phủ phạm vi WheelPage + CustomerPrizeDial: 97,37% dòng, 87,74% nhánh.
- `npm run build:test` và `npm run test:e2e:run -- e2e/customer-navigation.spec.ts e2e/web-barber.spec.ts --workers=2 --output=../.tmp/customer-wheel-final-browser --reporter=line`: 36/36, gồm Chrome máy tính, Chromium di động, WebKit di động, quay 6,5 giây, tâm nút, góc chữ sau khi dừng và không tràn ngang.
- `npm run lint`, `npm run format:check`, `npm run build:web`: đạt sau sửa lỗi Fast Refresh; kiểm tra 61 tệp production đạt.
- Ảnh chụp từ bản thử cục bộ, không dùng hồ sơ khách thật. Chưa chạy CI hay phát hành Hosting.

## Đồng bộ vòng quay của khách, chủ và thợ

Yêu cầu bổ sung sau bản khách: cả ba dùng PrizeDial và usePrizeDial. Chủ/thợ
vẫn phải xác nhận khách. Không thay API, quyền xem SĐT, cách tính điểm hoặc xác suất.

- RED `7bc4c4a`: quầy chưa có mặt số chung, còn thoát sau 1,7 giây.
  GREEN `f5d37df`: `npm run test:run -- src/features/salon/SalonFreeWheel.test.tsx src/pages/WheelPage.test.tsx --testTimeout=15000`: 26/26.
- `npm run test:owner:browser -- --workers=2 --output=../.tmp/pr102-shared-counter --reporter=line --grep "staff opens|owner confirms the cost"`: 10/10. Chủ, thợ đều quay 6,5 giây trừ khi bật giảm chuyển động. Kiểm tra kết quả đúng ô sau khi dừng.
- `npm run test:e2e:run -- e2e/customer-navigation.spec.ts e2e/web-barber.spec.ts --workers=2 --output=../.tmp/pr102-guest-combined --reporter=line`: 36/36.
- `npm run test:run -- src/features/salon/SalonFreeWheel.test.tsx src/pages/WheelPage.test.tsx src/pages/StaffPage.test.tsx src/pages/OwnerPage.regression.test.tsx src/pages/HomePage.test.tsx src/pages/RewardsPage.test.tsx --coverage --coverage.include=src/components/PrizeDial.tsx --coverage.include=src/components/usePrizeDial.ts --coverage.include=src/pages/WheelPage.tsx --coverage.include=src/features/salon/SalonFreeWheel.tsx --coverage.reporter=text --coverage.reportsDirectory=../.tmp/synced-dial-coverage --testTimeout=20000`: 6 tệp đạt, 97,84% dòng và 91,2% nhánh trên các tệp được chọn.
- So sánh cục bộ 3 vai trò trên các màn hình rộng 320, 360, 390, 768, 900, 1024 và
  1440 px bằng Playwright với cấu hình quà mẫu chung. Ban đầu lệch 4–12 px do
  khoảng đệm điện thoại. Sau sửa, 21/21 trường hợp giống đường kính, nhãn, biểu tượng
  và màu của các ô, không tràn ngang.
- Các lệnh và kết quả dùng tên CustomerPrizeDial ở trên là bằng chứng trước
  khi đổi tên thành PrizeDial. Chỉ phát hành Customer Hosting sau kiểm tra trên main.
