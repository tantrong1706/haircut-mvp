# Web — vòng quay tại quầy cho nhân viên

Yêu cầu trực tiếp, không có tệp kế hoạch. Mở trang thợ, thấy ngay vòng quay như
chủ, chọn khách rồi xác nhận. Không đổi quyền xem hay đổi quà của tài khoản.

Nhánh `codex/staff-wheel-parity`: RED `0366e9e`, GREEN `d471f14`. Lệnh chạy từ
`customer-web` trừ khi ghi chú khác.

| Đảm bảo | Kiểm tra | RED | GREEN |
| --- | --- | --- | --- |
| Cùng kích thước và tâm nút như chủ, tên quà hiện trước khi chọn khách, quay bằng dữ liệu mẫu | Playwright: `npm run test:owner:browser -- --output=../.tmp/staff-wheel-e2e --reporter=line --workers=2 --grep "staff opens" --timeout=14000` | 5 lỗi, màn 320px chỉ rộng 100 thay vì 262px | 5/5 |
| Kiểm tra lại điểm sau khi chọn khách; nút khóa nếu thiếu quyền, hủy không ghi | Vitest: `npm run test:run -- src/pages/StaffPage.test.tsx src/features/salon/SalonFreeWheel.test.tsx --coverage --coverage.include=src/features/salon/SalonFreeWheel.tsx --coverage.reporter=text --coverage.reportsDirectory=../.tmp/staff-parity` | Thiếu nhãn quà, 1 lỗi | 19/19, riêng SalonFreeWheel.tsx 99,47% dòng, 92,85% nhánh |
| API chỉ trả ô đang bật, mức điểm, phiên bản; từ chối sai chi nhánh và salon | Firestore giả lập trong `firebase`: `npx --yes firebase-tools@15.22.3 emulators:exec --project demo-haircut --only firestore 'npm --prefix functions exec -- vitest run --testTimeout=20000 test/adversarial.audit.test.ts'` | Yêu cầu ID khách, 1 lỗi | 35/35 |
| Quản lý quà, ghi chú, điểm và giao diện của chủ | `npm run test:run -- src/pages/OwnerPage.regression.test.tsx src/pages/StaffPage.notes.test.tsx src/features/owner/OwnerPanels.test.tsx --testTimeout=15000` | — | 32/32 |

Toàn bộ Playwright chủ + thợ: `npm run test:owner:browser -- --output=../.tmp/staff-full-browser --reporter=line --workers=2` đạt 75/75.
Web `npm run lint`, `npm run format:check`, `npm run build:web` và Functions
`npm run check` (119 bài đơn vị), `npm run build` đều đạt.
Không dùng dữ liệu thật. Chưa thử trên thiết bị vật lý hoặc phát hành.
Khi được duyệt: cập nhật `previewSalonWheel` trước Customer Hosting. Không sửa
Rules hoặc logic trừ điểm/cấp quà.

## Bổ sung: khôi phục SĐT đầy đủ cho chủ salon

Theo yêu cầu tiếp theo của chủ dự án. RED `316df70` → GREEN `4fce2af`.
Chỉ chủ đúng salon nhận SĐT đầy đủ. Bên thợ vẫn hiển thị ba số cuối;
không suy ra SĐT từ đuôi số. Tìm theo ba số vẫn hoạt động.

| Đảm bảo | Lệnh | RED | GREEN |
| --- | --- | --- | --- |
| Hiện số nội địa khi có đủ số và giữ dạng che nếu thiếu | `npm run test:run -- src/features/owner/OwnerPanels.test.tsx src/components/CustomerPointAction.test.tsx src/features/salon/SalonFreeWheel.test.tsx --coverage --coverage.include=src/features/owner/ownerFormatters.ts --coverage.include=src/features/salon/SalonFreeWheel.tsx --coverage.reporter=text --coverage.reportsDirectory=../.tmp/owner-phones` | 4 lỗi | 25/25; 94,35% dòng, 90% nhánh trong phạm vi trên |
| Danh bạ, xác nhận tích điểm, quay tại quầy và che số cho thợ | `npm run test:owner:browser -- --output=../.tmp/owner-phone-browser --reporter=line --workers=2 --project=phone-360 --grep "staff opens|owner confirms the cost|customer directory opens|directory offers points"` | 3 lỗi | 4/4; bỏ `--project=phone-360` chạy trên 5 màn hình đạt 20/20 |
| Cùng đuôi số nhưng khác khách, vai trò và salon | Chạy lại lệnh Firestore ở bảng trên | Thiếu SĐT của chủ | 35/35 |

Build Web và Functions, lint, Functions 119/119 đạt. Web format báo 1 dòng,
đã định dạng và chạy lại đạt. Dữ liệu kiểm thử giả, chưa phát hành.
Phạm vi cần duyệt chung: Customer Hosting, `previewSalonWheel`, `searchSalonCustomers`.
