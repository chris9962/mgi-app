import type { OrderStatus } from "./insurance";

export const VOUCHER_STATE_LABEL = {
  issued: "Đã cấp",
  confirmed: "Đã xác nhận mua",
  insured: "Đã có bảo hiểm",
} as const;
export type VoucherState = keyof typeof VOUCHER_STATE_LABEL;

// Trạng thái suy ra từ dữ liệu xác nhận và đơn còn hiệu lực, không lưu riêng để khỏi lệch nhau.
export const voucherState = (
  confirmedAt: Date | null,
  orderStatus: OrderStatus | null | undefined,
): VoucherState => (!confirmedAt ? "issued" : orderStatus === "done" ? "insured" : "confirmed");

export const VOUCHER_STATES = Object.keys(VOUCHER_STATE_LABEL) as VoucherState[];
