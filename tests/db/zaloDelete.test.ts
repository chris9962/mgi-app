import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import { auditLog, zaloMessages } from "../../src/server/db/schema";
import { deleteZalo, queueVoucherZalo, sendOneZalo } from "../../src/server/zalo/queue";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let staffA: SessionUser;
let staffB: SessionUser;

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("zalodel", ["A", "B"]);
  staffA = await makeActor("zalodel_staff_a", "staff", [], [p.bank.A]);
  staffB = await makeActor("zalodel_staff_b", "staff", [], [p.bank.B]);
});
afterAll(cleanTestUsers);

async function message(status: "queued" | "sent" | "failed" = "queued") {
  const c = await insertCustomer(p, {
    fullName: "Zalodel Trần Minh Anh",
    phone: "0987654321",
    status: "reviewed",
    banks: [{ key: "A", status: "passed" }],
  });
  const voucher = await insertVoucher(c.id, c.rows.A);
  const [row] = await db
    .insert(zaloMessages)
    .values({
      customerId: c.id,
      voucherId: voucher.id,
      kind: "voucher",
      toPhone: "0987654321",
      status,
    })
    .returning();
  return row;
}

const exists = async (id: string) =>
  (await db.select().from(zaloMessages).where(eq(zaloMessages.id, id))).length === 1;

describe("Xoá tin Zalo Đang gửi", () => {
  test("xoá tin, ghi audit; hồ sơ gửi lại được mã qua Zalo", async () => {
    const m = await message();
    expect(await deleteZalo(staffA, m.id, null)).toEqual({ ok: true });
    expect(await exists(m.id)).toBe(false);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "delete_zalo"), eq(auditLog.targetId, m.id)));
    expect(a.detail).toEqual({ customerId: m.customerId, toPhone: "0987654321" });
    expect(await queueVoucherZalo(staffA, m.customerId, m.voucherId!, null)).toEqual({ ok: true });
  });

  test("ngoài phạm vi trả 404; tin Lỗi và tin Đã gửi trả 409, tin còn nguyên", async () => {
    const m = await message();
    expect(await deleteZalo(staffB, m.id, null)).toMatchObject({ status: 404 });
    const failed = await message("failed");
    expect(await deleteZalo(staffA, failed.id, null)).toMatchObject({
      status: 409,
      message: "Tin không còn ở trạng thái Đang gửi.",
    });
    const sent = await message("sent");
    expect(await deleteZalo(staffA, sent.id, null)).toMatchObject({
      status: 409,
      message: "Tin đã gửi.",
    });
    expect([await exists(m.id), await exists(failed.id), await exists(sent.id)]).toEqual([
      true,
      true,
      true,
    ]);
  });

  test("bấm Xoá lúc worker đang gửi tin: chờ worker gửi xong rồi báo Tin đã gửi, không xoá", async () => {
    const m = await message();
    let locked!: () => void;
    const lockedNow = new Promise<void>((r) => (locked = r));
    let release!: () => void;
    const released = new Promise<void>((r) => (release = r));
    const worker = sendOneZalo(m.id, async () => {
      locked();
      await released;
      return { ok: true, providerMessageId: "zalo-1" };
    });
    await lockedNow;
    const deleting = deleteZalo(staffA, m.id, null);
    release();
    expect(await worker).toBe("sent");
    expect(await deleting).toMatchObject({ status: 409, message: "Tin đã gửi." });
    expect(await exists(m.id)).toBe(true);
  });
});
