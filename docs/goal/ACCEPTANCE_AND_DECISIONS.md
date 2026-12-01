# CH Hair — cổng nghiệm thu và quyết định nghiệp vụ

Ngày lập: 01/12/2026 (Asia/Ho_Chi_Minh). **Bản nháp để duyệt**, không phổ biến giá,
không bật cờ, không phát sinh giao dịch, không thay dữ liệu thật. Ledger là nơi duy nhất
đánh dấu từng điều kiện hoàn thành theo bằng chứng.

## 1. Biên bản Chí Hào (chưa ký)

Người xác nhận: chủ salon, nhân viên thực hiện, chủ dự án. Ngày/giờ, phiên bản Hosting/API,
thiết bị và mã bằng chứng đã làm sạch: ______. Không chứa SĐT, mã OTP, link QR ký hoặc ảnh khách.

| Ca nghiệm thu                                          | Kỳ vọng                                                      | Kết quả/bằng chứng |
| ------------------------------------------------------ | ------------------------------------------------------------ | ------------------ |
| QR chi nhánh thật hợp lệ; QR sai/hết hạn               | đúng salon, từ chối QR không hợp lệ                          | Chưa thực hiện     |
| Đăng nhập khách qua Phone Auth; giữ phiên              | OTP hợp lệ, vào đúng hồ sơ, không tăng điểm                  | Chưa thực hiện     |
| Khách yêu cầu tích điểm, staff đúng chi nhánh xác nhận | đúng một lượt/điểm; gửi lại không cộng thêm                  | Chưa thực hiện     |
| Xem điểm/hồ sơ/lịch sử                                 | chỉ dữ liệu được phép; không nhìn thấy ảnh nội bộ trái quyền | Chưa thực hiện     |
| Đổi quà khi đủ điều kiện, thử dùng mã lại              | đúng trừ điểm, mã chỉ sử dụng được theo chính sách           | Chưa thực hiện     |
| Mạng yếu/đăng nhập lại                                 | không tạo trùng, lỗi có hướng xử lý                          | Chưa thực hiện     |
| Chủ, staff sai chi nhánh, salon khác, Admin            | không đọc/ghi ngoài phạm vi; audit thao tác Admin            | Chưa thực hiện     |

Chỉ làm trên production sau khi có phê duyệt thử cụ thể; ưu tiên lượt sử dụng tự nhiên,
không tạo điểm/quà giả cho khách thật. Thử tiêu cực và các tình huống phá dữ liệu ở
emulator/staging demo. Không hiện dữ liệu định danh trên biên bản. Chủ salon ký: ______.
Chủ dự án ký: ______.

## 2. Kỳ đo miễn phí

- Chủ dự án duyệt đúng mã, môi trường, salon, thời điểm, phương án tắt và quyền truy cập
  báo cáo. Kiểm App Check trên thiết bị thật ở môi trường được duyệt; không dùng debug token
  để giả lập chứng cứ production. Cờ đo/thu phí độc lập, mặc định tắt; kỳ đo không thu phí.
- Mốc sớm nhất là ngày 01 của tháng đủ điều kiện sau phê duyệt. Nếu bật sau 00:00 hoặc
  gián đoạn/mất số liệu không thể phục hồi, đánh dấu kỳ không trọn vẹn; không điền giả số thiếu.
- Khóa khách kỳ dựa trên salon ID + ID khách đã xác minh/chuẩn hóa + YYYY-MM theo
  Asia/Ho_Chi_Minh. Mốc thời gian server của lượt xác nhận; người chưa được xác nhận không tính.
  Trùng cùng salon/kỳ đếm một; hai salon đếm riêng. Không dùng hồ sơ tạo mới hoặc lượt yêu cầu
  OTP thay cho số khách đủ điều kiện. Không ghi SĐT thô vào log/báo cáo/meter.
- Luồng đo phải fail-open đối với đăng nhập/tích điểm nhưng không fail-open về quyền,
  App Check hay bảo mật. Lỗi đo có cảnh báo đã làm sạch, không buộc khách thử lại OTP.
  Gắn event ID chống trùng, ghi dấu khoảng phủ đo và phiên bản cờ. Không coi lỗi đếm = 0.
- Cuối kỳ xuất **tổng hợp**, bao gồm:
  (A) khách đủ điều kiện, lượt xác nhận, lượt hủy/chờ quyết định;
  (B) yêu cầu OTP theo salon, chưa phân loại, lỗi/retry, khoảng trống;
  (C) số SMS Google gửi toàn dự án cùng khung thời gian (nguồn, độ trễ, múi giờ);
  (D) bill/SKU, tiền tệ, tín dụng/thuế/điều chỉnh nếu xuất hiện; chi phí thực bị tính theo
  chứng từ, chi phí dùng chung và chưa phân bổ.
  Đối chiếu ba lớp, không ép bằng nhau (một yêu cầu nội bộ không đồng nghĩa một SMS/đơn vị bị tính).
  Không quy số SMS/chi phí dự án thành thực tế riêng của Chí Hào nếu thiếu bằng chứng.
  [Firebase pricing](https://firebase.google.com/pricing/) và
  [Firebase Auth FAQ](https://firebase.google.com/docs/auth/faq-and-troubleshooting) là
  nguồn kỹ thuật tham chiếu; hóa đơn và số liệu tài khoản mới xác nhận khoản thực trả.
- Bảng kỳ: salon/kỳ, thời lượng đo dự kiến/thực tế, nguồn chứng cứ, số liệu A–D,
  chênh lệch và giải thích, dữ liệu chưa đủ, người đối soát, ngày duyệt. Không tự định giá.
- Mốc người dùng cung cấp tháng 10 (19 khách, 20 lượt, 35 SMS toàn dự án) là điểm xuất phát
  **chưa xác minh lại**. 3.500đ/khách chỉ là giả định cũ, không phải bảng giá.

## 3. Thanh toán và đối soát (thiết kế dự kiến)

Tách ba nhóm sổ: kỳ phí (tạm tính -> đã chốt, có phiên bản), tiền vào thực nhận (immutable,
định danh giao dịch), công nợ/sai lệch và điều chỉnh (audit). Không ghi tiền nhận từ số dự kiến.
Chủ thấy số khách/dữ liệu đầu vào, giá đã duyệt, công thức, thời điểm và những khoản chưa chốt.
Admin thấy tổng đã chốt, đã nhận có bằng chứng, chưa phân bổ, thiếu/thừa, giao dịch trễ, điều
chỉnh có actor/reason/timestamp/giá trị trước-sau; phân quyền server, không dựa UI.

| Ca sandbox                                                  | Hành vi cần chứng minh trên tích hợp thật trước thu tiền                                   |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Đúng mã, đúng tiền vào                                      | ghép đúng kỳ/salon, cập nhật một lần                                                       |
| Thiếu / thừa                                                | ghi thực nhận; số còn thiếu/thừa riêng, không tự hoàn tiền hoặc xóa                        |
| Sai mã / không mã                                           | đưa vào sổ chưa phân bổ để đối soát, không tự ghép salon                                   |
| Trùng/retry, nhiều lần đến đồng thời                        | giao dịch ATOMIC theo ID SePay; cùng ID dữ liệu khác -> cảnh báo                           |
| Trả muộn, kỳ đã chốt                                        | ghi thời điểm thực; không sửa kỳ cũ nếu chưa có quy tắc duyệt                              |
| Sai chữ ký, body không hợp lệ, tiền ra/tài khoản không đúng | từ chối, không mutate sổ; log tối thiểu                                                    |
| Timeout/lỗi ghi sau/trước commit                            | không ACK thành công trước lưu bền vững; retry không tạo bản ghi trùng                     |
| Webhook mất hoàn toàn                                       | đối soát với sao kê/API đọc được duyệt; bản ghi bù qua cùng khóa ID                        |
| Tắt thu phí                                                 | không tạo kỳ thu mới; đề xuất vẫn giữ khả năng đối soát tiền đến muộn; không chặn OTP/điểm |
| Điều chỉnh tay                                              | phân quyền, lý do, audit; không thay bản gốc sao kê                                        |

[SePay webhook chính thức](https://docs.sepay.vn/tich-hop-webhooks.html): chọn xác thực có
chữ ký được duyệt (ưu tiên HMAC), kiểm raw body theo tài liệu nhà cung cấp; chặn trùng theo ID
ở transaction/database, không theo số tiền. Retry chỉ trong một số loại lỗi/cấu hình; do đó
cần đối soát định kỳ độc lập. Không dùng mô phỏng boolean authenticated làm chứng cứ chữ ký.
Test fixture `test/goal-billing-simulation.test.mjs` chỉ minh họa invariants, chưa có endpoint.

Chứng từ mỗi kỳ thu: số tiền đã chốt, giao dịch vào có ID, số chưa khớp, sao kê đã làm sạch,
phí ngân hàng/SePay, chi phí thực có chứng từ, thuế/hoàn trả/điều chỉnh đã xác nhận, còn lại.
Công thức dự kiến: tiền thực nhận đủ đối soát trừ **chỉ khoản chi phí được thống nhất bằng văn bản**;
chia 50/50 phần còn lại nếu thỏa thuận đã ký và đã xử lý sai lệch. Không tự chuyển tiền.
Không gọi số dư này lợi nhuận kế toán nếu chưa được kế toán xác nhận.

## 4. Bốn quyết định chưa chốt — trình chủ dự án, không triển khai tự động

| ID                 | Đề xuất                                                                                                                                                  | Phương án khác / hệ quả                                                                                                                         | Người duyệt                  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| D1 Hủy lượt        | trước khi khóa kỳ: đếm lại còn ≥1 lượt hợp lệ; sau khóa: giữ snapshot và ghi điều chỉnh kỳ tiếp theo nếu được duyệt                                      | đếm theo sự kiện xác nhận ban đầu: đơn giản, có nguy cơ tính lượt sau đó bị hủy                                                                 | Chủ dự án + salon            |
| D2 Chi phí chung   | giữ riêng chi phí dự án chưa phân bổ; sau kỳ thử đề xuất phân bổ tỷ lệ dựa trên driver chứng minh được (OTP, khách hoặc sử dụng), công bố giới hạn       | chia đều/giữ bên vận hành chịu; tránh trình bày là chi phí thực riêng                                                                           | Chủ dự án + kế toán          |
| D3 Chia 50/50      | lập danh mục chi phí được trừ: chi phí thanh toán, hạ tầng thực tế có chứng từ và thuế/hoàn tiền theo kế toán; khoản dùng chung chỉ trừ theo D2 đã duyệt | chỉ trừ chi phí trực tiếp; phải thống nhất phạm vi, kỳ, xử lý lỗ và sai lệch                                                                    | Các bên thỏa thuận + kế toán |
| D4 Tài khoản store | đợi hồ sơ kinh doanh và cơ quan/store xác minh tư cách, đánh giá thông tin công khai trước khi chọn personal/organization                                | individual có tên pháp lý cá nhân công khai; organization cần tư cách và xác minh phù hợp, không tự coi hộ kinh doanh là pháp nhân đủ điều kiện | Chủ dự án + tư vấn           |

Bổ sung cổng P1: giá dựa trên kỳ đo thật; P2: phương án đối soát khoản đến muộn khi cờ thu tắt;
P3: tài khoản thanh toán, ký/quy trình hóa đơn; P4: ngưỡng cảnh báo/RTO/RPO/rollback; P5:
môi trường demo cho Manager và phạm vi phát hành. Tất cả chưa duyệt.

## 5. Vận hành và khôi phục

- Theo dõi HTTPS/phiên bản Web/Admin, lỗi callable, App Check, độ trễ và tỷ lệ login/điểm thành
  công; đo OTP, chi phí, webhook failed/mismatch và công nợ chỉ khi được duyệt.
- Cảnh báo gợi ý: lỗi đăng nhập/điểm tăng hoặc không thể truy cập -> incident; webhook gián đoạn
  -> không tự đánh dấu đã thanh toán, tiếp tục đối soát. Chưa chốt ngưỡng hoặc đổi dự án.
- Dùng `docs/OPERATIONS_MONITORING.md`, `docs/incident-runbook.md`,
  `docs/PRODUCTION_OPERATIONS.md` và `docs/ADMIN_OPERATIONS.md` để bàn giao. Checklist pilot
  cũ có nội dung Zalo đã nghỉ; dùng biên bản Web ở mục 1 cho mục tiêu này.
- Khôi phục: staging/demo riêng, xác nhận nguồn/đích và backup checksum; tạm dừng ghi ở đúng môi
  trường; thử export/import, xác nhận số lượng, tenant, tổng điểm/quà và audit sau khôi phục,
  lỗi phải có phương án khắc phục. Import Firestore là gộp và không xóa bản ghi mới; không thực
  hiện trên production khi chưa duyệt. Không chạy `-Execute` của script backup/restore thật.
- Hỗ trợ: xác minh email đã duyệt và đường dẫn privacy/terms/delete-account; operator nhận
  ticket bằng mã yêu cầu đã làm sạch, xác định severity/owner/ETA, không gửi OTP/SĐT/log bí mật.
  Bàn giao release SHA, bản ghi phụ thuộc, người chịu trách nhiệm, checklist mở/tắt cờ, backup
  và biên bản salon. Chủ dự án nhận bàn giao: ______.
