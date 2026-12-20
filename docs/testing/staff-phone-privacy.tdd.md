# Web: giới hạn SĐT khách cho thợ ở phía máy chủ

Yêu cầu trực tiếp, không có tệp kế hoạch. Chủ giữ số đầy đủ trong đúng salon.
Nhân viên cần chọn khách và xác nhận; chỉ nhận 3 số cuối từ máy chủ. Thợ vẫn có
thể nhập số khi thêm mới: nội dung họ tự gõ có trong request trên chính máy đó.

| Hành vi | RED → GREEN | Kiểm chứng trên dữ liệu giả |
| --- | --- | --- |
| Chặn đọc bản ghi hàng chờ nguyên gốc ngay cả trong chi nhánh | 59d06aa → ad149e4 | 2 ca bị cho đọc trước sửa; Functions `npm run test:rules`: 35/35 sau sửa. |
| Chi nhánh, tên tự sinh, lịch sử, cộng điểm và đổi quà theo đúng khách | 59d06aa → ad149e4 | Thiếu API hàng chờ, còn đủ 4 số, giao diện yêu cầu nhập 4 số. Firestore: 76/76 ca adversarial, returning, customerName sau khi sửa đối chiếu tên. |
| Không gửi số thứ tư khi tra cứu và cộng điểm | 0f329c4 → 39dd7a4 | StaffPage gửi cả số trước sửa. `npm run test:run -- src/pages/StaffPage.test.tsx` đạt 11/11. `npm run test:returning:browser`: 12/12 kể cả kiểm tra payload và ngoại lệ tạo mới. |
| Loại bỏ dữ liệu demo, khoá nội bộ và log kỹ thuật khỏi bản phát hành | bb756ba → f592e35 | `node scripts/check-public-output.mjs` báo 3 tệp trước sửa; `npm run build:web` kiểm tra đạt 60 tệp sau sửa. |

- Web: `npm run test:run -- --maxWorkers=2 --minWorkers=1 --fileParallelism --testTimeout=20000`: 438/438.
- Functions: `npm run test:integration`: 293/293; `npm run check`: 119/119 test đơn vị.
- `npm run test:run -- src/services/staffQueue.test.ts src/components/ReturningCustomerPoints.test.tsx src/components/CustomerRewardActions.test.tsx src/features/salon/SalonFreeWheel.test.tsx src/pages/StaffPage.test.tsx --coverage --coverage.include=src/services/staffQueue.ts --coverage.include=src/components/ReturningCustomerPoints.tsx --coverage.include=src/components/CustomerRewardActions.tsx --coverage.reporter=text --coverage.reportsDirectory=../.tmp/staff-privacy-coverage --testTimeout=18000`:
  37/37, 98,17% dòng và 89,8% nhánh trên phạm vi này.
- Hàng chờ Web thợ gọi API đã lọc khi mở và sau thao tác, làm mới 10 giây khi
  tab hiện. Không trả tài liệu Firestore thô. Sau khi rollout cần tải lại tab cũ.
- Thứ tự: Functions, Web, rồi giới hạn quyền đọc chair_sessions. Đối chiếu
  với Rules đang chạy để không thay quyền khác. Không sửa dữ liệu lịch sử.
- Không khẳng định xoá số từng được gửi tới thiết bị trước bản sửa hoặc che chữ
  trong ảnh. Không sử dụng tài khoản/OTP thật. App Check chỉ kiểm tra tương thích,
  không tự bật enforcement trước khi có bằng chứng token trên thiết bị thật.
