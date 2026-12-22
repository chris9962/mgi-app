import { z } from "zod";
import type { CustomerStatus } from "./studentState";
import { dayRange, pickParam, queryOf, readDay, readParam, type Params } from "./urlParams";

export { dayRange };

// Chủ dự án bỏ nhãn "Mới" ngày 2026-12-03: hồ sơ chưa chọn ngân hàng không có nhãn, không có trong bộ lọc, ô Excel để trống.
export const CUSTOMER_STATUSES = [
  "banks_selected",
  "pending_review",
  "reviewed",
] as const satisfies readonly CustomerStatus[];

export const CUSTOMER_STATUS_LABEL: Record<CustomerStatus, string> = {
  new: "",
  banks_selected: "Đã chọn ngân hàng",
  pending_review: "Chờ kiểm tra",
  reviewed: "Đã kiểm tra",
};

export const PASSED_LABEL = {
  "1": "Đạt 1 ngân hàng",
  "2": "Đạt 2 ngân hàng",
  "3": "Đạt từ 3 ngân hàng",
} as const;
export const CHECK_LABEL = { full: "Đủ khung đạt", missing: "Có khung không đạt" } as const;

// Giá trị của dòng Không có ở bộ lọc Lớp: hồ sơ để trống Đơn vị nên không thuộc lớp nào.
export const NO_CLASS = "none";

export type CustomerFilters = {
  q: string;
  school: string[];
  class: string[];
  status: CustomerStatus | "";
  from: string;
  to: string;
  passed: keyof typeof PASSED_LABEL | "";
  check: keyof typeof CHECK_LABEL | "";
};

const isId = (v: string) => z.uuid().safeParse(v).success;
const readList = (v: string, valid: (item: string) => boolean): string[] =>
  [...new Set(v.split(",").filter(valid))].slice(0, 50);

export const readIds = (v: string): string[] => readList(v, isId);

// Bộ lọc nằm trên URL: trang, route xuất Excel và chip đọc cùng một chỗ, giá trị lạ thì bỏ.
export function parseCustomerFilters(sp: Params): CustomerFilters {
  const school = readIds(readParam(sp, "school"));
  return {
    q: readParam(sp, "q").trim(),
    school,
    // Chủ dự án chốt 2026-12-22: chỉ lọc lớp khi đang lọc trường.
    class: school.length ? readList(readParam(sp, "class"), (v) => v === NO_CLASS || isId(v)) : [],
    status: pickParam(readParam(sp, "status"), CUSTOMER_STATUSES),
    from: readDay(sp, "from"),
    to: readDay(sp, "to"),
    passed: pickParam(readParam(sp, "passed"), ["1", "2", "3"] as const),
    check: pickParam(readParam(sp, "check"), ["full", "missing"] as const),
  };
}

export const customerFilterQuery = (
  f: CustomerFilters,
  extra: Record<string, string> = {},
): string => queryOf({ ...f, school: f.school.join(","), class: f.class.join(","), ...extra });
