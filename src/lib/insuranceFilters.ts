import { readIds } from "./customerBankFilters";
import {
  INSURANCE_PRODUCTS,
  ORDER_STATUSES,
  type InsuranceProduct,
  type OrderStatus,
} from "./insurance";
import { pickParam, queryOf, readDay, readParam, type Params } from "./urlParams";

export type InsuranceFilters = {
  q: string;
  from: string;
  to: string;
  school: string[];
  product: InsuranceProduct | "";
  status: OrderStatus | "";
};

export const parseInsuranceFilters = (sp: Params): InsuranceFilters => ({
  q: readParam(sp, "q").trim(),
  from: readDay(sp, "from"),
  to: readDay(sp, "to"),
  school: readIds(readParam(sp, "school")),
  product: pickParam(readParam(sp, "product"), INSURANCE_PRODUCTS),
  status: pickParam(readParam(sp, "status"), ORDER_STATUSES),
});

export const insuranceFilterQuery = (f: InsuranceFilters, extra: Record<string, string> = {}) =>
  queryOf({ ...f, school: f.school.join(","), ...extra });
