import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, pool } from "../src/server/db/client";
import { bankGuides, banks, provinces, wards } from "../src/server/db/schema";
import { putImage } from "../src/server/storage";
import bankList from "./data/banks.json";
import { guideSeeds, seedGuideSteps } from "./lib/bankGuideSteps";
import { DEFAULT_GUIDE_NAME, newBankGuide } from "../src/lib/guideSteps";
import vnAddress from "./data/vnAddress.json";

// Danh mục 34 tỉnh, 3.321 xã sau sáp nhập 2025, chép từ mgst-app. Chỉ nạp khi bảng tỉnh còn rỗng.
async function seedAddress(): Promise<string> {
  const [{ n }] = await db.select({ n: count() }).from(provinces);
  if (n > 0) return `Bỏ qua tỉnh, xã: bảng provinces đã có ${n} dòng.`;

  // Một transaction: gãy giữa chừng thì không còn bảng tỉnh đủ mà bảng xã thiếu.
  await db.transaction(async (tx) => {
    await tx
      .insert(provinces)
      .values(vnAddress.provinces.map((p) => ({ code: p.id, name: p.name })));
    // File nguồn có tên xã lẫn ký tự xuống dòng, chuẩn hoá lúc nạp thay vì sửa file.
    const rows = vnAddress.wards.map((w) => ({
      code: w.id,
      provinceCode: w.provinceId,
      name: w.name.replace(/\s+/g, " ").trim(),
    }));
    for (let i = 0; i < rows.length; i += 500)
      await tx.insert(wards).values(rows.slice(i, i + 500));
  });
  return `Nạp ${vnAddress.provinces.length} tỉnh, ${vnAddress.wards.length} xã.`;
}

// 12 ngân hàng chép từ mgst-app 2026-11-05, logo từ bộ logo VietQR. Ngân hàng đã có thì không đè tên, thứ tự, trạng thái Quản trị đã sửa.
async function seedBanks(): Promise<string> {
  const rows = bankList.map((b) => ({
    code: b.code,
    name: b.name,
    shortName: b.shortName,
    sortOrder: b.sortOrder,
    active: b.active,
    hotline: b.hotline,
  }));
  const added = await db
    .insert(banks)
    .values(rows)
    .onConflictDoNothing({ target: banks.code })
    .returning({ code: banks.code });
  // Logo ở đây chỉ để khởi đầu: ngân hàng đã có logo do Quản trị tải lên thì giữ nguyên.
  const missing = await db
    .select({ code: banks.code })
    .from(banks)
    .where(
      and(
        inArray(
          banks.code,
          bankList.map((b) => b.code),
        ),
        isNull(banks.logoKey),
      ),
    );
  for (const { code } of missing) {
    const file = bankList.find((b) => b.code === code)!.logo;
    const put = await putImage(
      new Uint8Array(readFileSync(join(import.meta.dir, "data/bank-logos", file))),
      "logos",
    );
    if (!put.ok) throw new Error(`Logo ${code}: ${put.message}`);
    await db
      .update(banks)
      .set({ logoKey: put.key })
      .where(and(eq(banks.code, code), isNull(banks.logoKey)));
  }
  // Hồ sơ ngân hàng chỉ điền vào ô còn trống: Quản trị đã sửa thì giữ.
  for (const b of bankList) {
    await db
      .update(banks)
      .set({
        hotline: sql`coalesce(${banks.hotline}, ${b.hotline})`,
        overview: sql`coalesce(${banks.overview}, ${b.overview})`,
        website: sql`coalesce(${banks.website}, ${b.website})`,
        appName: sql`coalesce(${banks.appName}, ${b.appName})`,
        foundedYear: sql`coalesce(${banks.foundedYear}, ${b.foundedYear})`,
        headquarters: sql`coalesce(${banks.headquarters}, ${b.headquarters})`,
      })
      .where(eq(banks.code, b.code));
  }
  return `Thêm ${added.length} ngân hàng, tải logo cho ${missing.length} ngân hàng.`;
}

// Mỗi ngân hàng một hướng dẫn 4 bước khởi đầu (2026-12-08): link tải app, clip của TPBank và MB Bank. Ngân hàng đã có hướng dẫn thì giữ.
async function seedGuides(): Promise<string> {
  const empty = await db
    .select({ id: banks.id, code: banks.code, appName: banks.appName })
    .from(banks)
    .where(
      and(
        inArray(
          banks.code,
          bankList.map((b) => b.code),
        ),
        sql`not exists (select 1 from ${bankGuides} g where g.bank_id = ${sql.raw(`"banks"."id"`)})`,
      ),
    );
  for (const { id, code, appName } of empty) {
    const seed = guideSeeds.find((g) => g.code === code);
    const steps = seed ? seedGuideSteps(seed, appName) : null;
    await db
      .insert(bankGuides)
      .values(
        steps
          ? { bankId: id, name: DEFAULT_GUIDE_NAME, steps }
          : { bankId: id, ...newBankGuide(appName) },
      );
  }
  return `Tạo hướng dẫn cho ${empty.length} ngân hàng.`;
}

async function main() {
  console.log(await seedAddress());
  console.log(await seedBanks());
  console.log(await seedGuides());
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
