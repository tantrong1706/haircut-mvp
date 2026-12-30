import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { PublicContact } from "../components/PublicContact";

type Props = {
  onBack?: () => void;
  onNavigate?: (page: "privacy" | "terms") => void;
};

export function TermsPage({ onBack, onNavigate }: Props = {}) {

  return (
    <section className="privacy-page">
      <header className="page-header">
        {onBack ? (
          <button type="button" className="secondary-button legal-back-button" onClick={onBack}>
            <ArrowLeft size={18} aria-hidden="true" />
            Quay lại
          </button>
        ) : null}
        <BrandLogo />
        <p className="eyebrow">CH Haircut Salon</p>
        <h1>Điều khoản sử dụng</h1>
        <p className="muted">Cập nhật: 23/12/2026</p>
      </header>

      <div className="panel privacy-content">
        <h2>1. Phạm vi dịch vụ</h2>
        <p>
          CH Haircut Salon hỗ trợ salon quản lý chi nhánh, yêu cầu tích điểm, lịch sử phục vụ, điểm chăm sóc
          khách hàng, vòng quay và mã quà. Khách truy cập Web bằng QR của chi nhánh; chủ
          salon và nhân viên sử dụng tài khoản được phân quyền riêng.
        </p>

        <h2>2. Xác nhận và tài khoản</h2>
        <p>
          Khách chịu trách nhiệm xác nhận đúng salon, chi nhánh và thông tin hiển thị trước khi tạo
          lượt. Khách xác thực số điện thoại bằng OTP qua Firebase Authentication để đăng nhập.
          Trên cùng trình duyệt, phiên hợp lệ được giữ cho những lần truy cập sau. Chủ salon và nhân viên phải bảo vệ
          tài khoản đăng nhập, không chia sẻ quyền truy cập và thông báo ngay khi nghi ngờ tài khoản
          bị sử dụng trái phép.
        </p>

        <h2>3. Quy tắc sử dụng</h2>
        <p>
          Người dùng không được tạo lượt giả, tự cộng điểm, giả mạo khách hoặc nhân viên, khai thác
          lỗi, can thiệp QR, mã quà hay truy cập dữ liệu của salon khác. CH Haircut Salon có thể
          giới hạn hoặc khóa tài khoản khi phát hiện hành vi gây hại, gian lận hoặc vi phạm pháp
          luật.
        </p>

        <h2>4. Điểm, vòng quay và quà</h2>
        <p>
          Điểm và quà là chương trình chăm sóc khách do từng salon cấu hình, không phải tiền, không
          chuyển nhượng và không quy đổi thành tiền mặt. Salon chịu trách nhiệm công bố điều kiện,
          thời hạn và thực hiện phần thưởng đã cung cấp cho khách.
        </p>

        <h2>5. Ảnh và ghi chú phục vụ</h2>
        <p>
          Nhân viên chỉ được lưu ảnh kiểu tóc khi khách đã đồng ý. Ghi chú và ảnh phải phục vụ trực
          tiếp cho lần cắt tóc, không được dùng cho mục đích khác hoặc chứa nội dung không phù hợp.
          Ảnh và ghi chú có thể được lưu trước khi xác nhận cộng điểm hoặc bổ sung vào lượt cắt gần nhất đã hoàn tất.
          Ghi chú chỉ dành cho chủ salon và nhân viên được phân quyền. Khách đã đăng nhập có thể xem ảnh của chính mình trong Lịch sử khi ảnh được lưu với sự đồng ý và quyền ảnh còn hiệu lực.
          Việc từ chối lưu ảnh không cản trở yêu cầu tích điểm từ QR; nhân viên vẫn xác nhận điểm.
        </p>

        <h2>6. Dữ liệu cá nhân</h2>
        <p>
          Việc thu thập, sử dụng, bảo vệ và xóa dữ liệu được mô tả tại{" "}
          <a
            href={onNavigate ? "#privacy" : "/privacy"}
            onClick={(event) => {
              if (onNavigate) {
                event.preventDefault();
                onNavigate("privacy");
              }
            }}
          >
            Chính sách quyền riêng tư
          </a>
          . Khi khách rút lại đồng ý hoặc gửi yêu cầu xóa hợp lệ qua chức năng trên Web hoặc liên hệ salon, hệ thống sẽ tiếp nhận và
          xử lý dữ liệu liên quan theo quy trình bảo mật của CH Haircut Salon.
        </p>

        <h2>7. Tính sẵn sàng của dịch vụ</h2>
        <p>
          CH Haircut Salon cố gắng duy trì dịch vụ ổn định nhưng có thể tạm gián đoạn do bảo trì,
          kết nối mạng, Firebase hoặc sự kiện ngoài khả năng kiểm soát. Các thay đổi quan
          trọng sẽ được triển khai theo hướng bảo vệ dữ liệu và hạn chế ảnh hưởng tới hoạt động
          salon.
        </p>

        <h2>8. Trách nhiệm</h2>
        <p>
          Salon chịu trách nhiệm về dịch vụ cắt tóc, nội dung ghi chú, chương trình điểm và việc
          thực hiện quà. CH Haircut Salon cung cấp nền tảng kỹ thuật và không thay thế thỏa thuận
          dịch vụ trực tiếp giữa salon với khách hàng.
        </p>

        <h2>9. Thay đổi điều khoản</h2>
        <p>
          Điều khoản có thể được cập nhật khi chức năng hoặc quy định pháp luật thay đổi. Phiên bản
          hiện hành và ngày cập nhật được công bố tại trang này. Thay đổi đáng kể về xử lý dữ liệu
          cần được thông báo và xin lựa chọn tương ứng; không coi việc tiếp tục dùng ứng dụng là
          đồng ý lưu ảnh hoặc bật giám sát tùy chọn.
        </p>

        <h2>10. Liên hệ</h2>
        <PublicContact />
        <p>
          <a
            href={onNavigate ? "#privacy" : "/privacy"}
            onClick={(event) => {
              if (onNavigate) {
                event.preventDefault();
                onNavigate("privacy");
              }
            }}
          >
            Chính sách quyền riêng tư
          </a>
          <br />
          <a
            href={onNavigate ? "#privacy" : "/data-rights"}
            onClick={(event) => {
              if (onNavigate) {
                event.preventDefault();
                onNavigate("privacy");
              }
            }}
          >
            Hướng dẫn yêu cầu xem, sửa hoặc xóa dữ liệu
          </a>
          <br /><a href="/cookies">Cookie và lựa chọn giám sát</a>
          <br /><a href="/service-policy">Chính sách dịch vụ và phí</a>
        </p>
      </div>
    </section>
  );
}
