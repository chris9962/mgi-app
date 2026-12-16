import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { cleanTestUsers } from "./helpers";
import { insertCustomer, setupProgram } from "./fixtures";
import { db } from "../../src/server/db/client";
import { customerBanks, proofPhotos } from "../../src/server/db/schema";
import { photoCutoff, removeExpiredPhotos } from "../../src/server/photoRetention";

// Mốc năm 2000: DB local có ảnh thật của máy dev, test chỉ được chạm ảnh do test tạo.
const CUTOFF = new Date("2000-03-01T00:00:00Z");
const OLD = new Date("2000-02-29T23:59:59Z");
let rowId: string;
let slotId: string;

const addPhoto = async (createdAt: Date, replacedAt: Date | null = null) => {
  const key = `proofs/2000-01-01/${randomUUID()}.webp`;
  await db
    .insert(proofPhotos)
    .values({ customerBankId: rowId, slotId, s3Key: key, sizeBytes: 1, createdAt, replacedAt });
  return key;
};
const keysInDb = async () =>
  (
    await db
      .select({ key: proofPhotos.s3Key })
      .from(proofPhotos)
      .where(eq(proofPhotos.customerBankId, rowId))
  ).map((r) => r.key);

beforeAll(async () => {
  await cleanTestUsers();
  const p = await setupProgram("reten", ["A"]);
  const c = await insertCustomer(p, {
    fullName: "Retention Trần",
    status: "reviewed",
    banks: [{ key: "A", status: "passed" }],
  });
  rowId = c.rows.A;
  slotId = p.slot.A;
});
afterAll(cleanTestUsers);

describe("xoá ảnh app ngân hàng quá 60 ngày", () => {
  test("mốc xoá là đúng 60 ngày trước giờ chạy", () => {
    expect(photoCutoff(new Date("2026-12-16T03:00:00Z")).toISOString()).toBe(
      "2026-10-17T03:00:00.000Z",
    );
  });

  test("chạy khô chỉ đếm; chạy thật xoá ảnh quá hạn kể cả ảnh đã bị thay, giữ ảnh còn hạn và dòng ngân hàng", async () => {
    const current = await addPhoto(CUTOFF);
    const replaced = await addPhoto(OLD, OLD);
    const removed: string[] = [];
    const remove = async (key: string) => void removed.push(key);

    const dry = await removeExpiredPhotos({ olderThan: CUTOFF, dryRun: true, remove });
    expect(dry).toEqual({ expired: [replaced], removed: [], failed: [] });
    expect(removed).toEqual([]);
    expect((await keysInDb()).sort()).toEqual([current, replaced].sort());

    const r = await removeExpiredPhotos({ olderThan: CUTOFF, remove });
    expect(r).toEqual({ expired: [replaced], removed: [replaced], failed: [] });
    expect(removed).toEqual([replaced]);
    expect(await keysInDb()).toEqual([current]);
    const [bank] = await db.select().from(customerBanks).where(eq(customerBanks.id, rowId));
    expect(bank.status).toBe("passed");
  });

  test("S3 lỗi ở một ảnh: giữ dòng của ảnh đó để lượt sau xoá lại, ảnh khác vẫn xoá", async () => {
    const bad = await addPhoto(OLD, OLD);
    const good = await addPhoto(OLD, OLD);
    const first = await removeExpiredPhotos({
      olderThan: CUTOFF,
      remove: async (key) => {
        if (key === bad) throw new Error("S3 lỗi");
      },
    });
    expect(first.removed).toEqual([good]);
    expect(first.failed).toEqual([bad]);
    expect(await keysInDb()).toContain(bad);

    const second = await removeExpiredPhotos({ olderThan: CUTOFF, remove: async () => undefined });
    expect(second.removed).toEqual([bad]);
    expect(await keysInDb()).not.toContain(bad);
  });
});
