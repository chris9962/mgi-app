import type { OrderStatus } from "./insurance";

export const VOUCHER_STATE_LABEL = {
  issued: "Đã cấp",
  ordered: "Đang tạo bảo hiểm",
  insured: "Đã có bảo hiểm",
} as const;
export type VoucherState = keyof typeof VOUCHER_STATE_LABEL;

// Trạng thái suy ra từ đơn còn hiệu lực, không lưu riêng để khỏi lệch nhau.
export const voucherState = (orderStatus: OrderStatus | null | undefined): VoucherState =>
  !orderStatus ? "issued" : orderStatus === "done" ? "insured" : "ordered";

export const VOUCHER_STATES = Object.keys(VOUCHER_STATE_LABEL) as VoucherState[];
