import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "./db/client";
import { provinces, wards } from "./db/schema";
import { matchesEachTerm, matchesPlain, searchTerms } from "./search";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";

export const ADDRESS_SUGGESTION_LIMIT = 20;

// Như ô địa chỉ của mgst-app: gợi ý ghép từ nhỏ tới lớn "Xã, Tỉnh"; so trên chuỗi đã ghép để gõ cả dấu phẩy vẫn khớp.
export async function addressSuggestions(
  actor: SessionUser,
  q: string,
): Promise<{ ok: true; rows: string[] } | { ok: false; message: string; status: 403 }> {
  if (!can(actor, "insurance") && !can(actor, "vouchers"))
    return { ok: false, message: "Không có quyền Bảo hiểm.", status: 403 };
  return { ok: true, rows: await suggestAddresses(q) };
}

// Web học sinh gọi qua route riêng bằng token của hồ sơ, trang quản lý gọi qua addressSuggestions.
export async function suggestAddresses(q: string): Promise<string[]> {
  const terms = searchTerms(q);
  if (!terms.length) return [];
  const label = sql<string>`${wards.name} || ', ' || ${provinces.name}`;
  // Chữ "thanh" khớp mọi "Thành phố": xếp theo số từ khớp tên xã trước, không thì "ben thanh" ra Bến Cát trước Bến Thành.
  const wardHits = sql.join(
    terms.map((t) => sql`(case when ${matchesPlain(wards.name, t)} then 1 else 0 end)`),
    sql` + `,
  );
  const rows = await db
    .select({ label })
    .from(wards)
    .innerJoin(provinces, eq(provinces.code, wards.provinceCode))
    .where(matchesEachTerm([label], q))
    .orderBy(desc(wardHits), asc(provinces.name), asc(wards.name))
    .limit(ADDRESS_SUGGESTION_LIMIT);
  return rows.map((r) => r.label);
}
