import { can, canManageAnyBank } from "./permissions";
import { searchTerms } from "./search";
import { plain } from "./text";
import type { SessionUser } from "./types";

export type QaItem = {
  id: string;
  question: string;
  steps: string[];
  // Tên spec quay clip trong e2e/flows/hoi-dap: scripts/qa-upload.ts đổi video của spec này sang mp4 rồi tải lên S3.
  clip: string;
  // Giây trong clip lấy làm ảnh bìa: clip không tải trước nên thiếu ảnh bìa thì khung video chỉ là nền xám.
  poster: number;
  visibleTo: (user: SessionUser) => boolean;
};

// Ai thấy câu nào dùng đúng điều kiện mở trang ở src/components/shell/menu.ts (chốt 2026-12-06).
export const QA: QaItem[] = [
  {
    id: "review-customer",
    question: "Làm sao duyệt hồ sơ học sinh?",
    steps: [
      "Mở Hồ sơ học sinh, mở hồ sơ.",
      "Mở tab Ngân hàng, xem ảnh của từng ngân hàng.",
      "Ảnh đúng: bấm Đạt. Ảnh sai: bấm Không đạt.",
      "Đạt: bấm Đạt ở hộp xác nhận. Không đạt: nhập lý do rồi bấm Không đạt.",
    ],
    clip: "HD-1-duyet-ho-so",
    poster: 16.5,
    visibleTo: (u) => can(u, "customers"),
  },
  {
    id: "gift-paid",
    question: "Làm sao đánh dấu đã chuyển khoản quà?",
    steps: [
      "Mở Hồ sơ học sinh, mở hồ sơ.",
      "Mở tab Quà tặng, chuyển khoản vào tài khoản học sinh đã nhập.",
      "Bấm Đã chuyển quà.",
      "Bấm Đã chuyển.",
    ],
    clip: "HD-2-da-chuyen-qua",
    poster: 16,
    visibleTo: (u) => can(u, "customers") && can(u, "vouchers"),
  },
  {
    id: "gift-insurance",
    question: "Làm sao tặng bảo hiểm cho học sinh?",
    steps: [
      "Mở Mã voucher, tìm học sinh theo mã voucher, họ tên hoặc SĐT phụ huynh.",
      "Bấm Tặng bảo hiểm.",
      "Chọn loại bảo hiểm, nhập các ô còn trống.",
      "Bấm Tạo đơn.",
    ],
    clip: "HD-3-tang-bao-hiem",
    poster: 22,
    visibleTo: (u) => can(u, "vouchers"),
  },
  {
    id: "student-login-link",
    question: "Học sinh nhắn Zalo OA xin vào lại hồ sơ thì làm sao?",
    steps: [
      "Mở hồ sơ, lấy SĐT phụ huynh ghi trong hồ sơ.",
      "Tra SĐT đó bằng Zalo cá nhân.",
      "So tên và ảnh đại diện Zalo với người đang nhắn. Không khớp thì không gửi link.",
      "Khớp: ở thẻ Phiên đăng nhập, bấm Tạo link đăng nhập, bấm Sao chép link, gửi link cho người đang nhắn.",
    ],
    clip: "HD-4-xac-nhan-zalo-oa",
    poster: 24,
    visibleTo: (u) => can(u, "customers"),
  },
  {
    id: "export-columns",
    question: "Làm sao xuất Excel chỉ một số cột?",
    steps: ["Bấm Xuất Excel.", "Bỏ tick các cột không cần.", "Bấm Xuất Excel lần nữa."],
    clip: "HD-5-xuat-excel-chon-cot",
    poster: 11,
    visibleTo: (u) => can(u, "export_excel"),
  },
  {
    id: "bank-guide",
    question: "Làm sao thêm hướng dẫn mở tài khoản cho ngân hàng?",
    steps: [
      "Mở Ngân hàng, bấm icon sách ở ngân hàng cần sửa.",
      "Bấm Thêm hướng dẫn, đặt tên hướng dẫn.",
      "Ở Bước 2, bật hoặc tắt Hiện mã giới thiệu.",
      "Sửa clip và Ảnh cần nộp nếu cần, rồi bấm Lưu.",
    ],
    clip: "HD-6-them-huong-dan",
    poster: 24,
    visibleTo: canManageAnyBank,
  },
  {
    id: "code-guide",
    question: "Làm sao chọn hướng dẫn và người chuyển quà cho mã giới thiệu?",
    steps: [
      "Mở Mã giới thiệu, bấm icon bút của mã. Mã mới thì bấm Thêm mã.",
      "Chọn Hướng dẫn.",
      "Chọn Người chuyển quà: Công ty chuyển hoặc Ngân hàng tự chuyển.",
      "Bấm Lưu.",
    ],
    clip: "HD-7-ma-chon-huong-dan",
    poster: 15,
    visibleTo: canManageAnyBank,
  },
];

export const qaFor = (user: SessionUser): QaItem[] => QA.filter((q) => q.visibleTo(user));

export const searchQa = (user: SessionUser, q: string): QaItem[] => {
  const terms = searchTerms(q);
  return qaFor(user).filter((item) => {
    const text = plain([item.question, ...item.steps].join(" "));
    return terms.every((t) => text.includes(t));
  });
};

export const qaVideoKey = (id: string) => `qa/${id}.mp4`;
export const qaPosterKey = (id: string) => `qa/${id}.webp`;

// Khoá đi vào Key của S3: chỉ nhận chữ thường, số, gạch nối, không có dấu chấm hay gạch chéo lạ.
export const isQaKey = (key: string): boolean =>
  /^qa\/[a-z0-9]+(-[a-z0-9]+)*\.(mp4|webp)$/.test(key);
