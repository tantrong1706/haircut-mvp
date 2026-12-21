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
