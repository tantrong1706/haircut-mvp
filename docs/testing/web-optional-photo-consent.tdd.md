# Web — quyền ảnh độc lập với yêu cầu điểm (23/12/2026)

Base `cd9b12e5970f12d125f57634f96416927305e8a3`. Thay đổi này nhằm giảm ma sát và tránh buộc khách đồng ý một mục đích không cần thiết cho yêu cầu tích điểm. Tham chiếu Điều 9 Luật 91/2025/QH15; đây không phải chứng nhận tuân thủ pháp luật.

- RED: cập nhật kỳ vọng Web để chưa chọn ảnh vẫn gửi `allowPhoto: false`, nội dung mô tả quyền ảnh rõ ràng và điều khoản khớp History. 3 bài thất bại, 17 đạt.
- GREEN: 34/34 bài Web tập trung (`WebCustomerEntryPage`, `TermsPage`, `HistoryPage`, `webCustomerApi`) đạt.
- Firebase emulator dự án `demo-haircut`, Firestore + Storage: 55/55 bài trong `webCustomer.integration`, `webCustomerPrivacy.integration`, `photoUploadOperations.integration` đạt; script emulator báo exit 0 rồi CLI gặp lỗi kiểm tra cập nhật do môi trường. Không gửi OTP thật, không dùng project thật.
- Khách không chọn ảnh (hoặc client cũ không gửi boolean) vẫn tạo một yêu cầu chờ duyệt, lưu quyết định `false` phiên bản `web-checkin-v4`; giá trị sai kiểu bị từ chối. Không cấp operation upload ảnh, điểm chỉ cộng khi thợ đúng quyền xác nhận. Retry/tenant, cooldown và bảo vệ ảnh giữ nguyên.
- Điều khoản và chính sách được cập nhật để mô tả đúng tính năng xem ảnh của chính khách; ghi chú vẫn nội bộ. Không đổi hoặc tự đặt thông tin pháp lý/địa chỉ. Không sửa chương trình thưởng, không thu phí.

Phạm vi triển khai nếu được chủ dự án duyệt sau CI: chức năng `checkInWebCustomer` (trước) và Customer Hosting (sau). Không deploy Functions hàng loạt, Rules, Admin, native, không sửa hồ sơ hoặc quyền khách đang phục vụ. Chỉ phát hành khi các điều kiện pháp lý/vận hành cần thiết được xác minh.
- Toàn bộ Web 438/438 bài đạt; typecheck Functions và build Web với cấu hình CI giả lập đạt; kiểm tra artifact production 60 tệp đạt. E2E Chromium chưa chạy thành công vì binary trình duyệt trên Cloud không có và download bị lỗi kết nối; cần đợi CI, không đánh dấu E2E PASS.
