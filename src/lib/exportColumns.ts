// Hộp Xuất Excel và máy chủ đọc cùng danh sách này, nên tên cột trong hộp khớp tên cột trong file.
export const EXPORT_SCREENS = [
  "customers",
  "customer-banks",
  "schools",
  "vouchers",
  "insurance",
] as const;
export type ExportScreen = (typeof EXPORT_SCREENS)[number];

export type ExportColumnOption = { key: string; label: string; group: string };

const group = (name: string, columns: [key: string, label: string][]): ExportColumnOption[] =>
  columns.map(([key, label]) => ({ key, label, group: name }));

// STT luôn đứng đầu file nên không có ở đây. File ghi tên cột và tên nhóm VIẾT HOA.
export const EXPORT_COLUMNS: Record<ExportScreen, ExportColumnOption[]> = {
  customers: [
    ...group("Học sinh", [
      ["fullName", "Họ tên"],
      ["className", "Đơn vị"],
      ["schoolName", "Trường"],
      ["dob", "Ngày sinh"],
      ["phone", "SĐT"],
      ["parentPhone", "SĐT phụ huynh"],
      ["status", "Trạng thái"],
      ["submittedAt", "Gửi lúc"],
    ]),
    // File lặp nhóm này cho mỗi ngân hàng, tên nhóm trong file là mã ngân hàng.
    ...group("Ngân hàng", [
      ["bankStatus", "Trạng thái"],
      ["receiveBank", "Ngân hàng nhận"],
      ["accountNumber", "Số tài khoản"],
      ["accountName", "Tên chủ tài khoản"],
      ["giftAmount", "Số tiền quà"],
      ["giftTransfer", "Chuyển quà"],
    ]),
  ],
  "customer-banks": [
    ...group("Học sinh", [
      ["createdAt", "Ngày"],
      ["fullName", "Họ tên"],
      ["className", "Đơn vị"],
      ["schoolName", "Trường"],
      ["phone", "SĐT"],
    ]),
    ...group("Ngân hàng", [
      ["bankName", "Ngân hàng"],
      ["referralCode", "Mã giới thiệu"],
      ["daoSale", "Mã DAO SALE"],
      ["status", "Trạng thái"],
      ["photoCheck", "Xác thực ảnh"],
      ["reviewer", "Người kiểm"],
      ["reviewedAt", "Kiểm lúc"],
    ]),
  ],
  schools: [
    ...group("Trường", [
      ["name", "Trường"],
      ["wardName", "Xã/phường"],
      ["provinceName", "Tỉnh"],
      ["contactName", "Người liên hệ"],
      ["contactPhone", "SĐT liên hệ"],
      ["active", "Trạng thái"],
      ["qrLink", "Link QR"],
      ["classCount", "Lớp"],
    ]),
    ...group("Hồ sơ học sinh", [
      ["customerCount", "Hồ sơ"],
      ["passedCount", "Đạt ≥ 1"],
    ]),
  ],
  vouchers: [
    ...group("Voucher", [
      ["issuedAt", "Ngày cấp"],
      ["code", "Mã voucher"],
      ["bank", "Ngân hàng"],
      ["zalo", "Tin Zalo"],
      ["state", "Trạng thái"],
      ["certificate", "Giấy chứng nhận"],
    ]),
    ...group("Học sinh", [
      ["fullName", "Họ tên"],
      ["className", "Đơn vị"],
      ["schoolName", "Trường"],
    ]),
  ],
  // Chép cột file Bảo hiểm của mgst-app, bỏ cột mgi-bank không có dữ liệu: gói, mã nhân viên, phòng, chức vụ.
  insurance: [
    ...group("Đơn bảo hiểm", [
      ["createdAt", "Ngày tạo đơn"],
      ["code", "Mã đơn"],
      ["licensePlate", "Biển số xe"],
      ["product", "Loại bảo hiểm"],
      ["fee", "Phí"],
      ["startDate", "Hiệu lực từ"],
      ["endDate", "Ngày kết thúc"],
      ["status", "Trạng thái"],
      ["certificateNo", "Số giấy chứng nhận"],
    ]),
    ...group("Học sinh", [
      ["fullName", "Họ tên"],
      ["className", "Đơn vị"],
      ["schoolName", "Trường"],
    ]),
    ...group("Nhân sự", [
      ["createdBy", "Người tạo"],
      ["handledBy", "Người xử lý"],
    ]),
  ],
};

// Không có cols: lấy mọi cột, cho link cũ và trang chưa tải lại sau deploy.
export function pickedKeys(screen: ExportScreen, raw: string | null): string[] | null {
  if (raw === null) return null;
  const asked = raw.split(",");
  return EXPORT_COLUMNS[screen].map((c) => c.key).filter((k) => asked.includes(k));
}
