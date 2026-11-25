import type { VoucherState } from "./voucherState";

export type CustomerStatus = "new" | "banks_selected" | "pending_review" | "reviewed" | "no_bank";

export type StudentSchool = {
  id: string;
  name: string;
  active: boolean;
  banks: { id: string; name: string; logoUrl: string | null }[];
};

// Ngân hàng ở bước 2: thông tin và hướng dẫn hiện trong hộp xem trước khi chọn.
export type StudentBankInfo = {
  id: string;
  name: string;
  logoUrl: string | null;
  hotline: string | null;
  overview: string | null;
  website: string | null;
  appName: string | null;
  foundedYear: number | null;
  headquarters: string | null;
  steps: string[];
};

export type CustomerBankStatus = "selected" | "pending" | "passed" | "failed";

export type StudentPhotoSlot = {
  id: string;
  name: string;
  sampleUrl: string | null;
  photo: { url: string; sizeBytes: number } | null;
};

export type StudentBank = {
  id: string;
  bankId: string;
  name: string;
  logoUrl: string | null;
  slot: number;
  status: CustomerBankStatus;
  referralCode: string;
  qrUrl: string | null;
  openUrl: string | null;
  steps: string[];
  slots: StudentPhotoSlot[];
};

export type StudentState = {
  customer: { id: string; fullName: string; className: string; status: CustomerStatus };
  school: { id: string; name: string; active: boolean };
  submittedAt: string | null;
  reviewedAt: string | null;
  parentPhone: string;
  voucher: StudentVoucher | null;
  eligibleBanks: StudentBankInfo[];
  existingBanks: string[];
  banks: StudentBank[];
  zaloUrl: string;
  zaloOaUrl: string;
  thanksText: string;
  gift: StudentGift;
};

// Quà 20.000 đồng: đủ điều kiện khi đã gửi kiểm tra từ 2 ngân hàng; claim là tài khoản học sinh đã khai.
export type StudentGift = {
  eligible: boolean;
  banks: { id: string; name: string }[];
  claim: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    paidAt: string | null;
  } | null;
};

// message: câu học sinh sao chép rồi nhắn tới Zalo OA. certificate chỉ có khi PVI đã cấp giấy.
export type StudentVoucher = {
  code: string;
  state: VoucherState;
  message: string;
  certificate: { product: string; number: string; url: string; downloadUrl: string } | null;
};
