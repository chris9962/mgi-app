import { BRAND_NAME, BRAND_SHORT } from "./brand";

// Đổi câu chữ ở CONSENT_SECTIONS thì đổi số này: hồ sơ lưu số phiên bản để biết học sinh đã đồng ý nội dung nào, khác bản này thì web hỏi lại.
export const CONSENT_VERSION = "2026-12-16";

// Job scripts/photo-retention.ts xoá ảnh theo đúng số ngày ghi trong điều khoản.
export const PROOF_PHOTO_DAYS = 60;

export const CONSENT_TITLE = "Điều khoản xử lý dữ liệu cá nhân";

export const CONSENT_SECTIONS: { title: string; lines: string[] }[] = [
  { title: "Đơn vị thu thập dữ liệu", lines: [`${BRAND_NAME}.`] },
  {
    title: "Dữ liệu thu thập",
    lines: [
      "Họ tên, lớp, trường, ngày sinh, SĐT của học sinh.",
      "SĐT của phụ huynh khi học sinh dưới 18 tuổi.",
      "Khi nhận bảo hiểm: địa chỉ, số thành viên trong hộ, biển số, loại, số khung, số máy của xe, tin nhắn và tên Zalo xác nhận mua.",
      "Ảnh chụp màn hình app ngân hàng. Ảnh có thể chứa số tài khoản, số CCCD, thông tin thẻ, lịch sử giao dịch, là dữ liệu cá nhân nhạy cảm.",
    ],
  },
  {
    title: "Mục đích",
    lines: [
      "Xác nhận học sinh đã mở tài khoản ngân hàng.",
      "Gửi mã voucher bảo hiểm qua Zalo OA tới SĐT phụ huynh, hoặc SĐT của học sinh đủ 18 tuổi.",
      "Mua bảo hiểm PVI cho học sinh đã xác nhận mua.",
      `${BRAND_SHORT} không dùng dữ liệu cho mục đích khác.`,
    ],
  },
  {
    title: "Bên nhận dữ liệu",
    lines: [
      "Zalo nhận SĐT nhận tin, họ tên, lớp, trường của học sinh và mã voucher.",
      "PVI nhận thông tin ghi trên đơn bảo hiểm.",
      `${BRAND_SHORT} không bán dữ liệu.`,
    ],
  },
  {
    title: "Thời gian lưu",
    lines: [
      `Dữ liệu cá nhân cơ bản: ${BRAND_SHORT} lưu tới khi học sinh hoặc phụ huynh yêu cầu xoá.`,
      `Ảnh chụp màn hình app ngân hàng: ${BRAND_SHORT} tự xoá sau ${PROOF_PHOTO_DAYS} ngày kể từ ngày gửi ảnh.`,
    ],
  },
  {
    title: "Quyền của học sinh và phụ huynh",
    lines: [
      "Xem, sửa, yêu cầu xoá dữ liệu.",
      "Yêu cầu hạn chế xử lý, rút lại đồng ý, khiếu nại.",
      `${BRAND_SHORT} trả lời yêu cầu trong 2 ngày làm việc.`,
      "Rút lại đồng ý không áp dụng cho phần xử lý đã xong trước đó.",
    ],
  },
  {
    title: "Cam kết của người khai",
    lines: [
      "Người khai đủ 16 tuổi.",
      "Thông tin khai đầy đủ, chính xác.",
      "Phụ huynh đã đồng ý cho khai SĐT của phụ huynh.",
    ],
  },
  { title: "Liên hệ", lines: [`Gửi yêu cầu qua Zalo của ${BRAND_SHORT} trên trang này.`] },
];
