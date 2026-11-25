import { readIds } from "./customerBankFilters";
import { pickParam, queryOf, readDay, readParam, type Params } from "./urlParams";
import { VOUCHER_STATES, type VoucherState } from "./voucherState";
import { ZALO_STATUS_LABEL, type ZaloStatus } from "./zaloFilters";

export type VoucherFilters = {
  q: string;
  from: string;
  to: string;
  school: string[];
  bank: string[];
  state: VoucherState | "";
  zalo: ZaloStatus | "";
};

export const VOUCHER_ZALO_STATUSES = Object.keys(ZALO_STATUS_LABEL) as ZaloStatus[];

export const parseVoucherFilters = (sp: Params): VoucherFilters => ({
  q: readParam(sp, "q").trim(),
  from: readDay(sp, "from"),
  to: readDay(sp, "to"),
  school: readIds(readParam(sp, "school")),
  bank: readIds(readParam(sp, "bank")),
  state: pickParam(readParam(sp, "state"), VOUCHER_STATES),
  zalo: pickParam(readParam(sp, "zalo"), VOUCHER_ZALO_STATUSES),
});

export const voucherFilterQuery = (f: VoucherFilters, extra: Record<string, string> = {}) =>
  queryOf({ ...f, school: f.school.join(","), bank: f.bank.join(","), ...extra });
