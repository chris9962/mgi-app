import type { BankDoneText } from "./bankDoneTextForm";
import type { BankGift } from "./giftForm";
import type { StudentGuideSteps } from "./guideSteps";
import type { VoucherState } from "./voucherState";

export type CustomerStatus = "new" | "banks_selected" | "pending_review" | "reviewed";

export type StudentSchool = {
  id: string;
  name: string;
  active: boolean;
};

// Trường đọc theo link QR: bước 1 chưa có hồ sơ nên link Zalo đi cùng trường. schoolClass: link của QR lớp.
export type PublicSchool = StudentSchool & {
  zaloUrl: string;
  schoolClass?: { id: string; name: string; active: boolean };
};

// Ngân hàng ở bước 2: thông tin hiện trong hộp xem trước khi chọn.
export type StudentBankInfo = {
  id: string;
  name: string;
  kind: "bank" | "wallet";
  logoUrl: string | null;
  hotline: string | null;
  overview: string | null;
  website: string | null;
  appName: string | null;
  foundedYear: number | null;
  headquarters: string | null;
  // Số tiền ghi trên thẻ ở bước Chọn ngân hàng; null khi mã sẽ chia là mã Công ty chuyển.
  gift: BankGift | null;
};

export type CustomerBankStatus = "selected" | "pending" | "passed" | "failed";

// Ngân hàng Chờ kiểm tra vẫn đổi được ảnh, phòng học sinh chọn nhầm ảnh (chốt 2026-12-11).
export const photosEditable = (status: CustomerBankStatus): boolean =>
  status === "selected" || status === "pending";

export type StudentPhotoSlot = {
  id: string;
  name: string;
  sampleUrl: string | null;
  photo: { url: string; sizeBytes: number } | null;
};

export type StudentBank = {
  id: string;
  bankId: string;
  bankCode: string;
  name: string;
  // Ví giữ hướng dẫn 4 bước có mã giới thiệu, ngân hàng 2 bước (chốt 2026-12-16).
  kind: "bank" | "wallet";
  appName: string | null;
  logoUrl: string | null;
  slot: number;
  status: CustomerBankStatus;
  // Chỉ có khi Không đạt; dòng Không đạt trước migration 0028 không có lý do.
  failReason: string;
  // Chọn từ màn Kết quả: mở trong hộp Mở thêm ngân hàng.
  added: boolean;
  // Bước 1 của hướng dẫn (chốt 2026-12-24): chưa xem hết video thì màn video tự mở, chưa bấm Mở link QR thì bước Gửi ảnh khoá.
  videoWatched: boolean;
  linkOpened: boolean;
  // Hướng dẫn chọn Hiện, bắt buộc sao chép (chốt 2026-12-25): chưa sao chép đủ mã thì bước Gửi ảnh khoá.
  referralCodeCopied: boolean;
  daoSaleCopied: boolean;
  referralCode: string;
  daoSale: string;
  qrUrl: string | null;
  openUrl: string | null;
  steps: StudentGuideSteps | null;
  slots: StudentPhotoSlot[];
  // Quà của mã Ngân hàng tự chuyển, có từ lúc gửi kiểm tra.
  gift: (BankGift & { paid: boolean }) | null;
  // Quà của mã Ngân hàng tự chuyển khi ngân hàng còn đang làm: hộp chúc mừng ghi đúng quà của ngân hàng kế (chốt 2026-12-11).
  giftOffer: BankGift | null;
};

export type StudentState = {
  customer: { id: string; fullName: string; className: string; status: CustomerStatus };
  school: { id: string; name: string; active: boolean };
  // Giờ gửi muộn nhất của các ngân hàng đang chờ kiểm tra; null khi không còn ngân hàng nào chờ.
  pendingSince: string | null;
  dob: string | null;
  phone: string;
  parentPhone: string | null;
  needsConsent: boolean;
  vouchers: StudentVoucher[];
  eligibleBanks: StudentBankInfo[];
  // Số ngân hàng trường cho mở: ngân hàng đã chọn cộng ngân hàng còn mở thêm được.
  bankTotal: number;
  banks: StudentBank[];
  zaloUrl: string;
  zaloOaUrl: string;
  thanksText: string;
  // Bộ câu của trường; trường chưa chọn thì là 4 câu Quỹ khuyến học.
  bankDoneText: BankDoneText;
  gifts: StudentGift[];
};

// Quà 20.000 đồng của mã Công ty chuyển, từ ngân hàng Đạt thứ 2; claim là tài khoản học sinh đã khai.
export type StudentGift = {
  bankId: string;
  bankName: string;
  // Quà của ví: học sinh chọn một trong receivers (ngân hàng loại Ngân hàng đã Đạt) để nhận.
  wallet: boolean;
  receivers: { bankId: string; bankName: string }[];
  // bankId, bankName của claim là ngân hàng nhận.
  claim: {
    bankId: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
    paidAt: string | null;
  } | null;
};

// Không có mã voucher: mã chỉ đi qua tin Zalo. issuing là dòng đang cấp của đơn chưa xong. certificate chỉ có khi PVI đã cấp giấy.
// Mỗi mã một thẻ, ghi ngân hàng cấp mã (chốt 2026-12-10); bankId null là mã không còn gắn dòng ngân hàng.
export type StudentVoucher = {
  bankId: string | null;
  bankName: string | null;
  state: VoucherState;
  // Chỉ có số nhận tin: trạng thái gửi chỉ hiện ở trang quản lý (chốt 2026-12-15).
  zalo: { phone: string };
  issuing: string | null;
  certificate: { product: string; number: string; url: string; downloadUrl: string } | null;
};
