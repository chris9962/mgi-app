import { vietnamDay } from "./dates";

export const INSURANCE_PRODUCTS = ["motorbike", "electric", "student"] as const;
export type InsuranceProduct = (typeof INSURANCE_PRODUCTS)[number];

export const PRODUCT_LABEL: Record<InsuranceProduct, string> = {
  motorbike: "Bảo hiểm xe máy 1 năm",
  electric: "Bảo hiểm tai nạn hộ sử dụng điện 1 năm",
  student: "Bảo hiểm tai nạn học sinh 1 năm",
};
export const PRODUCT_ISSUING: Record<InsuranceProduct, string> = {
  motorbike: "Đang cấp bảo hiểm xe máy bắt buộc",
  electric: "Đang cấp bảo hiểm tai nạn hộ sử dụng điện",
  student: "Đang cấp bảo hiểm tai nạn học sinh",
};
export const PRODUCT_SHORT: Record<InsuranceProduct, string> = {
  motorbike: "Xe máy",
  electric: "Tai nạn điện",
  student: "Tai nạn học sinh",
};

export const GENDERS = ["male", "female"] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABEL: Record<Gender, string> = { male: "Nam", female: "Nữ" };

// Mã nhóm đối tượng bảo hiểm của PVI, gửi ở ma_dd.
export const INSURED_GROUPS = ["0407", "0408"] as const;
export type InsuredGroup = (typeof INSURED_GROUPS)[number];
export const INSURED_GROUP_LABEL: Record<InsuredGroup, string> = {
  "0407": "Khối trường THPT (Cấp 3)",
  "0408": "Khối trường đại học, cao đẳng, TH chuyên nghiệp",
};

// Phí và số tiền bảo hiểm nằm trong dữ liệu gửi PVI.
export const PRODUCT_PRICE: Record<InsuranceProduct, { fee: number; sumInsured: number }> = {
  motorbike: { fee: 100_000, sumInsured: 0 },
  electric: { fee: 100_000, sumInsured: 40_000_000 },
  student: { fee: 100_000, sumInsured: 50_000_000 },
};

// Học sinh không là chủ hộ: hộ sử dụng điện để trống họ tên, ngày sinh; rời loại đó thì điền lại của học sinh.
export function valueOnProductChange(
  from: InsuranceProduct,
  to: InsuranceProduct,
  current: string,
  studentValue: string,
): string {
  if (to === "electric") return "";
  return from === "electric" ? studentValue : current;
}

export const ORDER_STATUSES = [
  "queued",
  "creating",
  "awaiting_certificate",
  "manual_queued",
  "manual_progress",
  "awaiting_approval",
  "done",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  queued: "Chờ tạo",
  creating: "Đang tạo",
  awaiting_certificate: "Đợi GCN",
  manual_queued: "Chờ làm tay",
  manual_progress: "Đang làm tay",
  awaiting_approval: "Chờ duyệt",
  done: "Hoàn thành",
  cancelled: "Đơn đã huỷ",
};

export type OrderAction =
  "edit" | "take" | "resend" | "manual" | "submit" | "finish" | "cancel" | "recreate";

const ACTIONS: Record<OrderStatus, OrderAction[]> = {
  queued: ["edit", "manual", "cancel"],
  creating: [],
  // PVI đã có hợp đồng: làm tay nữa là hai hợp đồng. Sai thì huỷ rồi tạo đơn khác, như mgst-app.
  awaiting_certificate: ["cancel"],
  manual_queued: ["edit", "take", "resend", "cancel"],
  manual_progress: ["edit", "resend", "submit", "finish", "cancel"],
  // Extension đã tạo đơn trên PVI 360, chờ người có quyền ký: sửa hay gửi lại là hai hợp đồng.
  awaiting_approval: ["finish", "cancel"],
  done: ["cancel"],
  // Đơn huỷ vì sai thông tin thì lập đơn mới từ chính nó, như mgst-app.
  cancelled: ["recreate"],
};

// PVI đã nhận hoặc có thể đã nhận đơn (pviSent) thì không sửa được: dữ liệu ở app sẽ khác hợp đồng. Sai thì huỷ rồi tạo đơn khác.
// Đơn đang làm tay chỉ người giữ đơn được gửi lại: người khác gửi lại trong lúc họ lập đơn trên cổng PVI thì ra hai hợp đồng.
export const orderActions = (order: {
  status: OrderStatus;
  pviSent: boolean;
  isHandler: boolean;
  apiOn: boolean;
}): OrderAction[] =>
  ACTIONS[order.status].filter((a) =>
    a === "resend"
      ? order.apiOn && (order.status !== "manual_progress" || order.isHandler)
      : a === "edit"
        ? !order.pviSent
        : true,
  );

// Như mgst-app: PVI đã có hoặc có thể đã có hợp đồng, đặt tay sang trạng thái khác là app lệch với PVI. Sai thì huỷ rồi cấp lại.
export const statusLockedByPvi = (order: { status: OrderStatus; pviSent: boolean }): boolean =>
  order.status === "awaiting_approval" ||
  (order.pviSent &&
    (order.status === "creating" ||
      order.status === "awaiting_certificate" ||
      order.status === "done"));

// PVI lưu ngày vào cột smalldatetime: ngày kết thúc sau mốc này là PVI từ chối cả đơn (đơn mgst-app 2026-09-20).
export const PVI_MAX_DATE = "2079-06-06";

// Danh mục LOAIXEMOTOR của PVI; PVI không kiểm mã lạ mà in sai lên giấy, nên app phải chặn.
export const VEHICLE_TYPES = [
  { code: "1001", label: "Dưới 50 cc" },
  { code: "1002", label: "Từ 50 cc trở lên" },
  { code: "1003", label: "Xe máy điện" },
  { code: "2001", label: "Xe mô tô ba bánh" },
  { code: "2002", label: "Xe gắn máy và các loại xe cơ giới tương tự" },
] as const;
// Loại xe duy nhất đang bán, như mgst-app; các mã còn lại chỉ để đọc nhãn.
export const DEFAULT_VEHICLE_TYPE = "1002";
export const vehicleTypeLabel = (code: string): string =>
  VEHICLE_TYPES.find((v) => v.code === code)?.label ?? code;

// Số in trên giấy: xe máy in số seri, tai nạn điện in số GCN riêng, đơn làm tay chỉ có số nhân viên nhập.
export const certificateNo = (o: {
  product: InsuranceProduct;
  policyNumber: string;
  policyGcn: string;
  serialNumber: string;
}): string =>
  (o.product === "motorbike" ? o.serialNumber : o.product === "electric" ? o.policyGcn : "") ||
  o.policyNumber;

// Sản phẩm nào cũng 1 năm. 29/02 cộng năm không nhuận thì về 28/02, không nhảy sang tháng 3.
export function policyEndDate(startDate: string): string {
  const [y, m, d] = startDate.split("-").map(Number);
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export const defaultStartDate = (now = new Date()): string =>
  vietnamDay(new Date(now.getTime() + 24 * 3600 * 1000));

// Địa chỉ mặc định của đơn học sinh, chủ dự án chốt 2026-12-23. Đơn vị không bắt buộc nên có thể trống.
export const studentAddress = (o: { className: string; schoolName: string }): string =>
  [o.className.trim(), o.schoolName.trim()].filter(Boolean).join(", ");
