import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { cleanTestUsers, fakeStore, makeActor } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import {
  auditLog,
  customerBanks,
  customers,
  giftClaims,
  photoChecks,
  proofPhotos,
  reviewEvents,
  vouchers,
  zaloMessages,
} from "../../src/server/db/schema";
import {
  reopenCustomerBank,
  replacePhoto,
  reviewCustomerBank,
  saveNote,
  type AdminPhotoStore,
} from "../../src/server/review";
import { voucherCode } from "../../src/server/voucher";
import { studentState } from "../../src/server/customers";
import { getCustomerDetail } from "../../src/server/customerDetail";
import { markBankGiftPaid } from "../../src/server/gift";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let staffA: SessionUser;
let staffA2: SessionUser;
let staffB: SessionUser;
let staffC: SessionUser;

type Status = "selected" | "pending" | "passed" | "failed";
async function student(
  a: Status = "pending",
  b: Status | null = "pending",
  more: { c?: Status; parentPhone?: string; dob?: string } = {},
) {
  return insertCustomer(p, {
    fullName: "Review Trần Minh Anh",
    className: "11A3",
    phone: "0987654321",
    dob: more.dob ?? "2015-03-04",
    parentPhone: more.parentPhone,
    status: a === "selected" ? "banks_selected" : "pending_review",
    submittedAt: a === "selected" ? null : new Date(),
    banks: [
      { key: "A", status: a },
      ...(b ? [{ key: "B", status: b }] : []),
      ...(more.c ? [{ key: "C", status: more.c }] : []),
    ],
  });
}

const mark = (
  actor: SessionUser,
  customerBankId: string,
  result: "passed" | "failed",
  expected: Status = "pending",
) => reviewCustomerBank(actor, { customerBankId, result, expected }, null);
const rowOf = async (id: string) =>
  (await db.select().from(customerBanks).where(eq(customerBanks.id, id)))[0];
const customerOf = async (id: string) =>
  (await db.select().from(customers).where(eq(customers.id, id)))[0];
const vouchersOf = (id: string) => db.select().from(vouchers).where(eq(vouchers.customerId, id));
const zaloOf = (id: string) =>
  db.select().from(zaloMessages).where(eq(zaloMessages.customerId, id));
const eventsOf = (ids: string[]) =>
  db.select().from(reviewEvents).where(inArray(reviewEvents.customerBankId, ids));

function memoryStore() {
  const objects = new Set<string>();
  const removed: string[] = [];
  const store: AdminPhotoStore = {
    put: async () => {
      const key = `proofs/2026-11-05/${randomUUID()}.webp`;
      objects.add(key);
      return { ok: true, key, size: 1234 };
    },
    remove: async (key) => {
      objects.delete(key);
      removed.push(key);
    },
  };
  return { objects, removed, store };
}

beforeAll(async () => {
  await cleanTestUsers();
  process.env.VOUCHER_SECRET ||= "khoa-test";
  p = await setupProgram("review", ["A", "B", "C"]);
  staffA = await makeActor("review_staff_a", "staff", [], [p.bank.A]);
  staffA2 = await makeActor("review_staff_a2", "staff", [], [p.bank.A]);
  staffB = await makeActor("review_staff_b", "staff", [], [p.bank.B]);
  staffC = await makeActor("review_staff_c", "staff", [], [p.bank.C]);
});
afterAll(cleanTestUsers);

describe("đánh dấu", () => {
  test("Đạt đầu tiên: khoá kết quả, ghi lịch sử; chưa cấp voucher, chưa xếp tin Zalo", async () => {
    const c = await student();
    expect(await mark(staffA, c.rows.A, "passed")).toEqual({ ok: true });
    const row = await rowOf(c.rows.A);
    expect([row.status, row.reviewedBy]).toEqual(["passed", staffA.id]);
    expect((await eventsOf([c.rows.A])).map((e) => [e.result, e.previousResult, e.userId])).toEqual(
      [["passed", null, staffA.id]],
    );
    const cust = await customerOf(c.id);
    expect([cust.status, cust.firstPassedAt !== null]).toEqual(["pending_review", true]);
    expect(await vouchersOf(c.id)).toEqual([]);
    expect(await zaloOf(c.id)).toEqual([]);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "review_customer_bank"), eq(auditLog.targetId, c.rows.A)));
    expect(a.userId).toBe(staffA.id);
  });

  test("Đạt thứ 2: cấp 1 mã cho chính ngân hàng đó, xếp 1 tin Zalo của mã tới SĐT phụ huynh; hết ngân hàng chờ thì Đã kiểm tra", async () => {
    const c = await student("pending", "pending", { parentPhone: "0912345678" });
    expect(await mark(staffA, c.rows.A, "passed")).toEqual({ ok: true });
    expect(await mark(staffB, c.rows.B, "passed")).toEqual({ ok: true });
    expect((await customerOf(c.id)).status).toBe("reviewed");
    const [v, ...rest] = await vouchersOf(c.id);
    expect(rest).toEqual([]);
    expect(v.customerBankId).toBe(c.rows.B);
    expect(v.code).toMatch(/^R-RTMA-[23456789A-HJKMNP-Z]{6}$/);
    expect(
      (await zaloOf(c.id)).map((m) => [m.kind, m.status, m.toPhone, m.attempts, m.voucherId]),
    ).toEqual([["voucher", "queued", "0912345678", 0, v.id]]);
    const [audit] = await db
      .select({ detail: auditLog.detail })
      .from(auditLog)
      .where(and(eq(auditLog.action, "review_customer_bank"), eq(auditLog.targetId, c.rows.B)));
    expect(audit.detail).toMatchObject({ voucher: v.code });
  });

  test("3 ngân hàng Đạt: 2 mã khác nhau, mỗi mã 1 tin; không có SĐT phụ huynh (đủ 18 tuổi) thì gửi SĐT của học sinh", async () => {
    const c = await student("pending", "pending", { c: "pending" });
    expect(await mark(staffA, c.rows.A, "passed")).toEqual({ ok: true });
    expect(await mark(staffC, c.rows.C, "passed")).toEqual({ ok: true });
    expect(await mark(staffB, c.rows.B, "passed")).toEqual({ ok: true });
    const issued = await vouchersOf(c.id);
    expect(issued.map((v) => v.customerBankId).sort()).toEqual([c.rows.B, c.rows.C].sort());
    expect(new Set(issued.map((v) => v.code)).size).toBe(2);
    const messages = await zaloOf(c.id);
    expect(messages.map((m) => m.toPhone)).toEqual(["0987654321", "0987654321"]);
    expect(messages.map((m) => m.voucherId).sort()).toEqual(issued.map((v) => v.id).sort());
  });

  test("khai lúc dưới 18 tuổi, lúc gửi mã đã đủ 18 tuổi: tin tới SĐT của học sinh, hồ sơ vẫn giữ SĐT phụ huynh", async () => {
    const c = await student("pending", "pending", { parentPhone: "0912345678", dob: "2000-01-01" });
    expect(await mark(staffA, c.rows.A, "passed")).toEqual({ ok: true });
    expect(await mark(staffB, c.rows.B, "passed")).toEqual({ ok: true });
    expect((await zaloOf(c.id)).map((m) => m.toPhone)).toEqual(["0987654321"]);
    expect((await customerOf(c.id)).parentPhone).toBe("0912345678");
  });

  test("Không đạt không cấp voucher; đổi sang Đạt khi đã có ngân hàng Đạt khác thì cấp như lượt Đạt thứ 2", async () => {
    const c = await student();
    expect(await mark(staffA, c.rows.A, "passed")).toEqual({ ok: true });
    expect(await mark(staffB, c.rows.B, "failed")).toEqual({ ok: true });
    expect((await customerOf(c.id)).status).toBe("reviewed");
    expect(await vouchersOf(c.id)).toEqual([]);
    expect(await mark(staffB, c.rows.B, "passed", "failed")).toEqual({ ok: true });
    expect((await eventsOf([c.rows.B])).map((e) => [e.result, e.previousResult])).toEqual([
      ["failed", null],
      ["passed", "failed"],
    ]);
    expect((await vouchersOf(c.id)).map((v) => v.customerBankId)).toEqual([c.rows.B]);
    expect((await zaloOf(c.id)).length).toBe(1);
    expect((await customerOf(c.id)).status).toBe("reviewed");
  });

  test("dòng Đạt bị khoá: không đổi sang Không đạt, không đánh dấu lại", async () => {
    const c = await student();
    await mark(staffA, c.rows.A, "passed");
    expect(await mark(staffA, c.rows.A, "failed", "passed")).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await mark(staffA, c.rows.A, "passed", "passed")).toMatchObject({
      ok: false,
      status: 409,
    });
    expect((await rowOf(c.rows.A)).status).toBe("passed");
  });

  test("trạng thái đã khác lúc người kiểm mở trang thì báo đã có người đánh dấu", async () => {
    const c = await student();
    await mark(staffA, c.rows.A, "failed");
    const r = await mark(staffA2, c.rows.A, "passed", "pending");
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(!r.ok && r.message).toContain("đã có người đánh dấu");
    expect((await rowOf(c.rows.A)).status).toBe("failed");
  });

  test("ngân hàng ngoài phạm vi trả 404; dòng chưa gửi kiểm tra không đánh dấu được", async () => {
    const c = await student();
    expect(await mark(staffB, c.rows.A, "passed")).toMatchObject({ ok: false, status: 404 });
    const draft = await student("selected", null);
    expect(await mark(staffA, draft.rows.A, "passed", "selected")).toMatchObject({
      ok: false,
      status: 409,
    });
  });

  test("thiếu VOUCHER_SECRET thì từ chối Đạt thứ 2, không ghi gì; Đạt đầu và Không đạt vẫn ghi được", async () => {
    const c = await student("pending", "pending", { c: "pending" });
    const secret = process.env.VOUCHER_SECRET;
    delete process.env.VOUCHER_SECRET;
    try {
      expect(await mark(staffA, c.rows.A, "passed")).toEqual({ ok: true });
      expect(await mark(staffB, c.rows.B, "passed")).toMatchObject({ ok: false, status: 500 });
      expect((await rowOf(c.rows.B)).status).toBe("pending");
      expect((await eventsOf([c.rows.B])).length).toBe(0);
      expect(await vouchersOf(c.id)).toEqual([]);
      expect(await mark(staffC, c.rows.C, "failed")).toEqual({ ok: true });
    } finally {
      process.env.VOUCHER_SECRET = secret;
    }
  });
});

describe("lý do không đạt", () => {
  const failWith = (actor: SessionUser, customerBankId: string, reason: string) =>
    reviewCustomerBank(
      actor,
      { customerBankId, result: "failed", expected: "pending", reason },
      null,
    );
  const banksOf = async (customerId: string) =>
    (await studentState(await customerOf(customerId), undefined, fakeStore().store)).banks;

  test("Không đạt lưu lý do và ghi vào audit_log; học sinh chỉ thấy lý do của dòng Không đạt", async () => {
    const c = await student();
    expect(await failWith(staffA, c.rows.A, "Sai mã giới thiệu; Thiếu ảnh giao dịch")).toEqual({
      ok: true,
    });
    expect(await mark(staffB, c.rows.B, "passed")).toEqual({ ok: true });
    expect((await rowOf(c.rows.A)).failReason).toBe("Sai mã giới thiệu; Thiếu ảnh giao dịch");
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "review_customer_bank"), eq(auditLog.targetId, c.rows.A)));
    expect(a.detail).toMatchObject({
      to: "failed",
      reason: "Sai mã giới thiệu; Thiếu ảnh giao dịch",
    });
    expect((await banksOf(c.id)).map((b) => [b.id, b.status, b.failReason])).toEqual([
      [c.rows.A, "failed", "Sai mã giới thiệu; Thiếu ảnh giao dịch"],
      [c.rows.B, "passed", ""],
    ]);
  });

  test("đổi Không đạt sang Đạt thì xoá lý do, audit_log của lượt Không đạt vẫn giữ lý do", async () => {
    const c = await student("pending", null);
    await failWith(staffA, c.rows.A, "Ảnh mờ");
    expect(
      await reviewCustomerBank(
        staffA,
        { customerBankId: c.rows.A, result: "passed", expected: "failed", reason: "Ảnh mờ" },
        null,
      ),
    ).toEqual({ ok: true });
    expect((await rowOf(c.rows.A)).failReason).toBe("");
    const details = (
      await db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, "review_customer_bank"), eq(auditLog.targetId, c.rows.A)))
    ).map((r) => r.detail as { to: string; reason: string | null });
    expect(details.map((d) => [d.to, d.reason]).sort()).toEqual([
      ["failed", "Ảnh mờ"],
      ["passed", null],
    ]);
    expect((await banksOf(c.id)).map((b) => b.failReason)).toEqual([""]);
  });

  test("dòng không ở trạng thái Không đạt mà cột còn lý do cũ: học sinh nhận lý do rỗng", async () => {
    const c = await student("passed", "pending");
    await db
      .update(customerBanks)
      .set({ failReason: "Lý do cũ" })
      .where(inArray(customerBanks.id, [c.rows.A, c.rows.B]));
    expect((await banksOf(c.id)).map((b) => [b.status, b.failReason])).toEqual([
      ["passed", ""],
      ["pending", ""],
    ]);
  });

  test("dòng Không đạt trước migration 0028 không có lý do: học sinh nhận lý do rỗng", async () => {
    const c = await student("failed", null);
    expect((await banksOf(c.id)).map((b) => [b.status, b.failReason])).toEqual([["failed", ""]]);
  });
});

describe("trùng mã voucher", () => {
  test("mã sinh ra đã có người dùng thì sinh lại theo lượt kế tiếp, vẫn cấp được voucher và tin Zalo", async () => {
    const c = await student();
    const input = {
      customerId: c.id,
      provinceCode: "80",
      wardCode: "25585",
      schoolName: p.schoolName,
      fullName: "Review Trần Minh Anh",
      className: "11A3",
    };
    const taken = voucherCode(input, process.env.VOUCHER_SECRET!);
    const other = await student();
    await db.insert(vouchers).values({ customerId: other.id, code: taken });
    expect(await mark(staffA, c.rows.A, "passed")).toEqual({ ok: true });
    expect(await mark(staffB, c.rows.B, "passed")).toEqual({ ok: true });
    const [v] = await vouchersOf(c.id);
    expect(v.code).toBe(voucherCode(input, process.env.VOUCHER_SECRET!, 1));
    expect((await zaloOf(c.id)).length).toBe(1);
    expect((await rowOf(c.rows.B)).status).toBe("passed");
  });
});

describe("đánh dấu cùng lúc", () => {
  test("hai người cùng đánh dấu một dòng: người sau nhận lỗi, chỉ một lịch sử, một voucher, một tin Zalo", async () => {
    const c = await student();
    expect(await mark(staffB, c.rows.B, "passed")).toEqual({ ok: true });
    const results = await Promise.all([
      mark(staffA, c.rows.A, "passed"),
      mark(staffA2, c.rows.A, "passed"),
    ]);
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ ok: false, status: 409 });
    expect((await eventsOf([c.rows.A])).length).toBe(1);
    expect((await vouchersOf(c.id)).length).toBe(1);
    expect((await zaloOf(c.id)).length).toBe(1);
  });

  test("hai người cùng bấm Đạt hai ngân hàng của một học sinh: cả hai ghi được, chỉ ngân hàng Đạt sau có voucher và tin Zalo", async () => {
    for (let i = 0; i < 5; i++) {
      const c = await student();
      const results = await Promise.all([
        mark(staffA, c.rows.A, "passed"),
        mark(staffB, c.rows.B, "passed"),
      ]);
      expect(results).toEqual([{ ok: true }, { ok: true }]);
      expect((await vouchersOf(c.id)).length).toBe(1);
      expect((await zaloOf(c.id)).length).toBe(1);
      expect((await customerOf(c.id)).status).toBe("reviewed");
    }
  });
});

describe("trả về Chờ kiểm tra", () => {
  const reopen = (actor: SessionUser, id: string) => reopenCustomerBank(actor, id, "1.2.3.4");
  const canReopen = async (customerId: string, id: string) =>
    (await getCustomerDetail(staffA, customerId))!.banks.find((b) => b.id === id)!.canReopen;
  const claim = (customerId: string, bankId: string, paidAt: Date | null) =>
    db.insert(giftClaims).values({
      customerId,
      bankId,
      accountNumber: "0123456789",
      accountName: "TRAN MINH ANH",
      paidAt,
    });

  test("ngân hàng Đạt chưa có voucher: về Chờ kiểm tra, xoá người và giờ đánh dấu, nhật ký giữ giá trị cũ", async () => {
    const c = await student("pending", null);
    await mark(staffA, c.rows.A, "passed");
    const before = await rowOf(c.rows.A);
    expect((await customerOf(c.id)).status).toBe("reviewed");
    expect(await canReopen(c.id, c.rows.A)).toBe(true);

    expect(await reopen(staffA2, c.rows.A)).toEqual({ ok: true });

    const row = await rowOf(c.rows.A);
    expect([row.status, row.reviewedAt, row.reviewedBy]).toEqual(["pending", null, null]);
    expect((await customerOf(c.id)).status).toBe("pending_review");
    expect(await canReopen(c.id, c.rows.A)).toBe(false);
    const state = await studentState(await customerOf(c.id), undefined, fakeStore().store);
    expect(state.banks.map((b) => b.status)).toEqual(["pending"]);
    const [a, ...rest] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "reopen_customer_bank"), eq(auditLog.targetId, c.rows.A)));
    expect(rest).toEqual([]);
    expect([a.userId, a.ip]).toEqual([staffA2.id, "1.2.3.4"]);
    expect(a.detail).toEqual({
      from: "passed",
      to: "pending",
      reviewedAt: before.reviewedAt!.toISOString(),
      reviewedBy: staffA.id,
    });
    expect((await eventsOf([c.rows.A])).length).toBe(1);
  });

  test("trả về rồi đánh Không đạt được", async () => {
    const c = await student("pending", null);
    await mark(staffA, c.rows.A, "passed");
    expect(await reopen(staffA, c.rows.A)).toEqual({ ok: true });
    expect(await mark(staffA, c.rows.A, "failed")).toEqual({ ok: true });
    expect((await rowOf(c.rows.A)).status).toBe("failed");
  });

  test("ngân hàng ngoài phạm vi trả 404, không đổi gì", async () => {
    const c = await student("passed", "pending");
    expect(await reopen(staffB, c.rows.A)).toMatchObject({ ok: false, status: 404 });
    expect(await reopen(staffA, randomUUID())).toMatchObject({ ok: false, status: 404 });
    expect((await rowOf(c.rows.A)).status).toBe("passed");
  });

  test("Đang tạo, Chờ kiểm tra, Không đạt không trả về được", async () => {
    for (const status of ["selected", "pending", "failed"] as const) {
      const c = await student(status, null);
      expect(await canReopen(c.id, c.rows.A)).toBe(false);
      expect(await reopen(staffA, c.rows.A)).toMatchObject({ ok: false, status: 409 });
      expect((await rowOf(c.rows.A)).status).toBe(status);
    }
  });

  test("ngân hàng đã có voucher không trả về được; ngân hàng khác của hồ sơ vẫn trả về được", async () => {
    const c = await student("passed", "passed");
    await insertVoucher(c.id, c.rows.A);
    expect(await canReopen(c.id, c.rows.A)).toBe(false);
    expect(await reopen(staffA, c.rows.A)).toMatchObject({ ok: false, status: 409 });
    expect((await rowOf(c.rows.A)).status).toBe("passed");
    expect(await reopen(staffB, c.rows.B)).toEqual({ ok: true });
  });

  test("ngân hàng tự chuyển quà: đã đánh dấu chuyển thì không trả về được", async () => {
    const c = await student("passed", null);
    await db
      .update(customerBanks)
      .set({ giftPaidAt: new Date() })
      .where(eq(customerBanks.id, c.rows.A));
    expect(await canReopen(c.id, c.rows.A)).toBe(false);
    expect(await reopen(staffA, c.rows.A)).toMatchObject({ ok: false, status: 409 });
    expect((await rowOf(c.rows.A)).status).toBe("passed");
  });

  test("công ty chuyển quà: chỉ chặn khi quà của chính ngân hàng đó đã chuyển", async () => {
    const c = await student("passed", "passed");
    await claim(c.id, p.bank.A, null);
    await claim(c.id, p.bank.B, new Date());
    expect(await canReopen(c.id, c.rows.A)).toBe(true);
    expect(await reopen(staffB, c.rows.B)).toMatchObject({ ok: false, status: 409 });
    expect(await reopen(staffA, c.rows.A)).toEqual({ ok: true });
  });

  test("đánh Đạt lại ngân hàng đầu: không cấp thêm voucher, không thêm tin Zalo; ngân hàng Đạt thứ 3 vẫn được cấp", async () => {
    const c = await student("pending", "pending", { c: "pending" });
    await mark(staffA, c.rows.A, "passed");
    await mark(staffB, c.rows.B, "passed");
    expect(await reopen(staffA, c.rows.A)).toEqual({ ok: true });
    expect(await mark(staffA, c.rows.A, "passed")).toEqual({ ok: true });
    expect((await vouchersOf(c.id)).map((v) => v.customerBankId)).toEqual([c.rows.B]);
    expect((await zaloOf(c.id)).length).toBe(1);
    expect(await mark(staffC, c.rows.C, "passed")).toEqual({ ok: true });
    expect((await vouchersOf(c.id)).map((v) => v.customerBankId).sort()).toEqual(
      [c.rows.B, c.rows.C].sort(),
    );
    expect((await zaloOf(c.id)).length).toBe(2);
  });

  test("voucher cấp trước 2026-12-10 không gắn ngân hàng: ngân hàng Đạt thứ 2 vẫn được cấp như cũ", async () => {
    const c = await student("passed", "pending");
    await insertVoucher(c.id);
    expect(await mark(staffB, c.rows.B, "passed")).toEqual({ ok: true });
    expect((await vouchersOf(c.id)).length).toBe(2);
  });

  test("hai người cùng trả về: một người được, một nhật ký", async () => {
    const c = await student("passed", null);
    const results = await Promise.all([reopen(staffA, c.rows.A), reopen(staffA2, c.rows.A)]);
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ ok: false, status: 409 });
    const logs = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "reopen_customer_bank"), eq(auditLog.targetId, c.rows.A)));
    expect(logs.length).toBe(1);
  });

  test("trả về cùng lúc với đánh dấu chuyển quà: chỉ một thao tác được", async () => {
    const voucherStaff = await makeActor("review_voucher", "staff", ["vouchers"]);
    for (let i = 0; i < 5; i++) {
      const c = await student("passed", null);
      const [back, paid] = await Promise.all([
        reopen(staffA, c.rows.A),
        markBankGiftPaid(voucherStaff, c.id, c.rows.A, null),
      ]);
      expect([back.ok, paid.ok].filter(Boolean).length).toBe(1);
      const row = await rowOf(c.rows.A);
      expect([row.status, row.giftPaidAt !== null]).toEqual(
        back.ok ? ["pending", false] : ["passed", true],
      );
    }
  });
});

describe("ghi chú nội bộ", () => {
  test("người quản ngân hàng ghi chú được, ngoài phạm vi trả 404", async () => {
    const c = await student();
    expect(await saveNote(staffA, c.rows.A, "Đã gọi phụ huynh, hẹn mở lại", null)).toEqual({
      ok: true,
    });
    expect((await rowOf(c.rows.A)).note).toBe("Đã gọi phụ huynh, hẹn mở lại");
    expect(await saveNote(staffB, c.rows.A, "x", null)).toMatchObject({ ok: false, status: 404 });
  });
});

describe("thay ảnh", () => {
  async function withPhoto(a: Status = "pending") {
    const c = await student(a);
    const [old] = await db
      .insert(proofPhotos)
      .values({
        customerBankId: c.rows.A,
        slotId: p.slot.A,
        s3Key: `proofs/2026-11-05/${randomUUID()}.webp`,
        sizeBytes: 900,
      })
      .returning();
    return { c, old };
  }

  test("ảnh cũ ghi replaced_at, ảnh mới có uploaded_by, xếp lại lượt kiểm ảnh, ghi audit", async () => {
    const { c, old } = await withPhoto();
    await db.insert(photoChecks).values({ customerBankId: c.rows.A, status: "pending" });
    const m = memoryStore();
    expect(
      await replacePhoto(
        staffA,
        { customerBankId: c.rows.A, slotId: p.slot.A },
        new Uint8Array([1]),
        null,
        m.store,
      ),
    ).toEqual({ ok: true });
    const photos = await db
      .select()
      .from(proofPhotos)
      .where(eq(proofPhotos.customerBankId, c.rows.A));
    expect(photos.find((ph) => ph.id === old.id)!.replacedAt).not.toBeNull();
    const current = photos.filter((ph) => ph.replacedAt === null);
    expect(current.map((ph) => [ph.uploadedBy, m.objects.has(ph.s3Key)])).toEqual([
      [staffA.id, true],
    ]);
    const checks = await db
      .select()
      .from(photoChecks)
      .where(and(eq(photoChecks.customerBankId, c.rows.A), eq(photoChecks.status, "pending")));
    expect(checks.length).toBe(1);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "replace_photo"), eq(auditLog.targetId, c.rows.A)));
    expect(a.userId).toBe(staffA.id);
  });

  test("dòng Không đạt thay ảnh được; dòng Đạt không thay được và object vừa tải bị xoá", async () => {
    const failed = await withPhoto("failed");
    expect(
      await replacePhoto(
        staffA,
        { customerBankId: failed.c.rows.A, slotId: p.slot.A },
        new Uint8Array([1]),
        null,
        memoryStore().store,
      ),
    ).toEqual({ ok: true });
    const passed = await withPhoto("passed");
    const m = memoryStore();
    expect(
      await replacePhoto(
        staffA,
        { customerBankId: passed.c.rows.A, slotId: p.slot.A },
        new Uint8Array([1]),
        null,
        m.store,
      ),
    ).toMatchObject({ ok: false, status: 409 });
    expect(m.objects.size).toBe(0);
    const current = await db
      .select()
      .from(proofPhotos)
      .where(eq(proofPhotos.customerBankId, passed.c.rows.A));
    expect(current.map((ph) => ph.id)).toEqual([passed.old.id]);
  });

  test("ngân hàng ngoài phạm vi, khung của ngân hàng khác trả 404", async () => {
    const { c } = await withPhoto();
    expect(
      await replacePhoto(
        staffB,
        { customerBankId: c.rows.A, slotId: p.slot.A },
        new Uint8Array([1]),
        null,
        memoryStore().store,
      ),
    ).toMatchObject({ ok: false, status: 404 });
    expect(
      await replacePhoto(
        staffA,
        { customerBankId: c.rows.A, slotId: p.slot.B },
        new Uint8Array([1]),
        null,
        memoryStore().store,
      ),
    ).toMatchObject({ ok: false, status: 404 });
  });
});
