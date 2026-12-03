import { pickParam, queryOf, readParam, type Params } from "./urlParams";

// Loại tin duy nhất hiện có; DB chỉ nhận giá trị này (check zalo_messages_kind).
export const ZALO_KIND_VOUCHER = "voucher";

export const ZALO_STATUS_LABEL = { failed: "Lỗi", queued: "Đang gửi", sent: "Đã gửi" } as const;
export type ZaloStatus = keyof typeof ZALO_STATUS_LABEL;

export type ZaloFilters = { q: string; status: ZaloStatus | "all" };

export const parseZaloFilters = (sp: Params): ZaloFilters => ({
  q: readParam(sp, "q").trim(),
  status: pickParam(readParam(sp, "status"), ["failed", "queued", "sent"] as const) || "all",
});

export const zaloFilterQuery = (f: ZaloFilters, extra: Record<string, string> = {}) =>
  queryOf({ q: f.q, status: f.status === "all" ? "" : f.status, ...extra });
