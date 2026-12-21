import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { and, asc, eq, inArray } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db, pool } from "../../src/server/db/client";
import {
  auditLog,
  customers,
  settings,
  zaloMessages,
  zaloTokens,
} from "../../src/server/db/schema";
import { getCustomerDetail } from "../../src/server/customerDetail";
import { zaloPhone, type TemplateMessage } from "../../src/server/zalo/api";
import {
  clearZaloStop,
  deleteZalo,
  inSendingHours,
  listZalo,
  queuedZaloIds,
  queueVoucherZalo,
  recordZaloStop,
  resendZalo,
  runZaloQueue,
  sendOneZalo,
  staleZaloCount,
  ZALO_STOP_KEY,
  zaloStop,
} from "../../src/server/zalo/queue";
import { resultOf, templateData, zaloSender, type ZaloSender } from "../../src/server/zalo/send";
import { accessToken, NO_TOKEN, storeToken } from "../../src/server/zalo/token";
import { parseZaloFilters } from "../../src/lib/zaloFilters";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let staffA: SessionUser;
let staffB: SessionUser;

async function queued(
  fullName = "Zalods Trần Minh Anh",
  bank = "A",
  status: "queued" | "sent" | "failed" = "queued",
  attempts = 0,
  program = p,
) {
  const submittedAt = new Date();
  const c = await insertCustomer(program, {
    fullName,
    phone: "0987654321",
    status: "reviewed",
    submittedAt,
    banks: [{ key: bank, status: "passed" }],
  });
  const voucher = await insertVoucher(c.id, c.rows[bank]);
  const [row] = await db
    .insert(zaloMessages)
    .values({
      customerId: c.id,
      voucherId: voucher.id,
      kind: "voucher",
      toPhone: "0987654321",
      status,
      attempts,
      error: status === "failed" ? "SĐT không có tài khoản Zalo" : "",
    })
    .returning();
  return { ...row, code: voucher.code, submittedAt, issuedAt: voucher.issuedAt };
}

const messageRow = async (id: string) =>
  (await db.select().from(zaloMessages).where(eq(zaloMessages.id, id)))[0];
const sendsOf = (voucherId: string) =>
  db
    .select()
    .from(zaloMessages)
    .where(eq(zaloMessages.voucherId, voucherId))
    .orderBy(asc(zaloMessages.createdAt));
const ok: ZaloSender = async () => ({ ok: true, providerMessageId: "zalo-1" });
const fails =
  (scope: "recipient" | "channel" | "temporary"): ZaloSender =>
  async () => ({ ok: false, scope, error: "Zalo từ chối" });

// Giữ lý do dừng thật của DB local: test và worker chạy trong test đều ghi đè dòng này.
let savedStop: (typeof settings.$inferSelect)[] = [];

beforeAll(async () => {
  await cleanTestUsers();
  savedStop = await db.select().from(settings).where(eq(settings.key, ZALO_STOP_KEY));
  await clearZaloStop();
  p = await setupProgram("zalo", ["A", "B"]);
  staffA = await makeActor("zalo_staff_a", "staff", [], [p.bank.A]);
  staffB = await makeActor("zalo_staff_b", "staff", [], [p.bank.B]);
});
afterAll(async () => {
  await clearZaloStop();
  if (savedStop.length) await db.insert(settings).values(savedStop);
  await cleanTestUsers();
});

describe("worker Zalo", () => {
  test("gửi tin queued: nhận đủ họ tên, lớp, mã, ngày nộp hồ sơ, ngày cấp mã; sang sent, ghi giờ gửi và mã tin", async () => {
    const m = await queued();
    expect(await queuedZaloIds(1000)).toContain(m.id);
    const sent: unknown[] = [];
    expect(
      await sendOneZalo(
        m.id,
        async (x) => (sent.push(x), { ok: true, providerMessageId: "zalo-1" }),
      ),
    ).toBe("sent");
    expect(sent).toEqual([
      {
        id: m.id,
        toPhone: "0987654321",
        fullName: "Zalods Trần Minh Anh",
        className: "11A3",
        code: m.code,
        joinedAt: m.submittedAt,
        issuedAt: m.issuedAt,
      },
    ]);
    const row = await messageRow(m.id);
    expect([row.status, row.attempts, row.providerMessageId, row.sentAt !== null]).toEqual([
      "sent",
      1,
      "zalo-1",
      true,
    ]);
    expect(await sendOneZalo(m.id, ok)).toBe("skipped");
  });

  test("lỗi tạm thời thì chờ thử lại, lần thứ 3 sang failed; lỗi ném ra tính là tạm thời", async () => {
    const m = await queued();
    expect(await sendOneZalo(m.id, fails("temporary"))).toBe("retry");
    expect(await sendOneZalo(m.id, () => Promise.reject(new Error("Hết thời gian chờ")))).toBe(
      "retry",
    );
    expect((await messageRow(m.id)).error).toBe("Hết thời gian chờ");
    expect(await sendOneZalo(m.id, fails("temporary"))).toBe("failed");
    expect([(await messageRow(m.id)).status, (await messageRow(m.id)).attempts]).toEqual([
      "failed",
      3,
    ]);
    expect(await sendOneZalo(m.id, ok)).toBe("skipped");
  });

  test("SĐT không có Zalo thì failed ngay lần đầu, không gửi SMS thay", async () => {
    const m = await queued();
    expect(await sendOneZalo(m.id, fails("recipient"))).toBe("failed");
    expect([(await messageRow(m.id)).status, (await messageRow(m.id)).attempts]).toEqual([
      "failed",
      1,
    ]);
  });

  test("Zalo chặn cả OA thì dừng vòng, không trừ lượt của tin nào", async () => {
    const other = await setupProgram("zalopause", ["P"]);
    const first = await queued("Zalopause Một", "P", "queued", 0, other);
    const second = await queued("Zalopause Hai", "P", "queued", 0, other);
    const t = await runZaloQueue(fails("channel"), [other.schoolId]);
    expect([t.paused, t.sent, t.failed, t.pausedBy]).toEqual([1, 0, 0, "Zalo từ chối"]);
    for (const m of [first, second]) {
      const row = await messageRow(m.id);
      expect([row.status, row.attempts]).toEqual(["queued", 0]);
    }
  });

  test("tin Zalo luôn từ chối xuống cuối hàng: vòng sau gửi các tin khác trước", async () => {
    const other = await setupProgram("zalolast", ["P"]);
    const stuck = await queued("Zalolast Một", "P", "queued", 0, other);
    const fine = await queued("Zalolast Hai", "P", "queued", 0, other);
    const send: ZaloSender = async (m) =>
      m.id === stuck.id ? { ok: false, scope: "channel", error: "Zalo từ chối" } : ok(m);
    await runZaloQueue(send, [other.schoolId]);
    expect((await messageRow(fine.id)).status).toBe("queued");
    await runZaloQueue(send, [other.schoolId]);
    expect([(await messageRow(fine.id)).status, (await messageRow(stuck.id)).status]).toEqual([
      "sent",
      "queued",
    ]);
  });

  test("mạng hỏng thì dừng vòng: mỗi vòng chỉ một tin mất một lượt; nhận lệnh dừng thì không gửi tin sau", async () => {
    const other = await setupProgram("zalonet", ["P"]);
    const first = await queued("Zalonet Một", "P", "queued", 0, other);
    const second = await queued("Zalonet Hai", "P", "queued", 0, other);
    await runZaloQueue(() => Promise.reject(new Error("mất mạng")), [other.schoolId]);
    expect([(await messageRow(first.id)).attempts, (await messageRow(second.id)).attempts]).toEqual(
      [1, 0],
    );
    let calls = 0;
    await runZaloQueue(
      async (m) => ((calls += 1), ok(m)),
      [other.schoolId],
      () => calls > 0,
    );
    expect(calls).toBe(1);
  });

  test("lỗi tạm thời: lần thử thứ hai cách lần đầu 2 phút, lần thứ ba cách lần hai 10 phút", async () => {
    const m = await queued();
    const due = async (attempts: number, minutesAgo: number) => {
      await db
        .update(zaloMessages)
        .set({ attempts, triedAt: new Date(Date.now() - minutesAgo * 60_000) })
        .where(eq(zaloMessages.id, m.id));
      return (await queuedZaloIds(1000)).includes(m.id);
    };
    expect([await due(1, 1), await due(1, 3), await due(2, 9), await due(2, 11)]).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  test("hai worker cùng lấy một tin: chỉ một bên gửi", async () => {
    const m = await queued();
    let calls = 0;
    const slow: ZaloSender = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 150));
      return { ok: true, providerMessageId: null };
    };
    const results = await Promise.all([sendOneZalo(m.id, slow), sendOneZalo(m.id, slow)]);
    expect(calls).toBe(1);
    expect(results.sort()).toEqual(["sent", "skipped"]);
  });

  test("chỉ gửi từ 06:00 tới trước 22:00 giờ Việt Nam", () => {
    const vn = (hour: string) => inSendingHours(new Date(`2026-11-25T${hour}:00+07:00`));
    expect([vn("05:59"), vn("06:00"), vn("21:59"), vn("22:00"), vn("00:30")]).toEqual([
      false,
      true,
      true,
      false,
      false,
    ]);
  });
});

describe("lệnh gọi Zalo", () => {
  const YEAR = { count: 1, unit: "year" } as const;
  const message = {
    id: "m1",
    toPhone: "0987654321",
    fullName: "Trần Minh Anh",
    className: "11A3",
    code: "ZZ-1",
    joinedAt: new Date("2026-11-25T03:00:00Z"),
    // 00:30 ngày 2026-12-01 giờ Việt Nam: ngày trên tin phải theo giờ Việt Nam, không theo UTC.
    issuedAt: new Date("2026-11-30T17:30:00Z"),
  };

  test("SĐT đổi sang dạng 84, tham số mẫu tin đúng 6 tên, ngày dạng dd/mm/yyyy, hạn dùng theo Cài đặt", () => {
    expect(zaloPhone("0987654321")).toBe("84987654321");
    expect(templateData(message, YEAR)).toEqual({
      student_name: "Trần Minh Anh",
      class_name: "11A3",
      join_date: "25/11/2026",
      voucher_code: "ZZ-1",
      start_date: "01/12/2026",
      end_date: "01/12/2027",
    });
    expect(templateData(message, { count: 6, unit: "month" }).end_date).toBe("01/06/2027");
  });

  test("ô Đơn vị trống thì class_name là Không có", () => {
    expect(templateData({ ...message, className: "" }, YEAR).class_name).toBe("Không có");
  });

  test("họ tên dài hơn 30 ký tự thì cắt ở chỗ hết từ", () => {
    const name = (fullName: string) => templateData({ ...message, fullName }, YEAR).student_name;
    expect(name("Tôn Nữ Hoàng Phương Thảo Nguyên")).toBe("Tôn Nữ Hoàng Phương Thảo");
    expect(name(`${"A".repeat(30)} B`)).toBe("A".repeat(30));
    expect(name("A".repeat(31))).toBe("A".repeat(30));
    expect(name("A".repeat(30))).toBe("A".repeat(30));
  });

  test("-1471, -1472: người nhận đã đủ số tin Hậu mãi, tin sang Lỗi ngay", () => {
    const of = (code: number) => resultOf({ code, message: "x", messageId: null });
    expect(of(-1471)).toEqual({
      ok: false,
      scope: "recipient",
      error: "Người nhận đã nhận đủ số tin Hậu mãi trong tháng",
    });
    expect(of(-1472)).toEqual({
      ok: false,
      scope: "recipient",
      error: "Người nhận đã nhận đủ số tin Hậu mãi trong ngày",
    });
  });

  test("mã lỗi Zalo phân ra lỗi người nhận, lỗi OA, lỗi tạm thời", () => {
    const of = (code: number) => resultOf({ code, message: "x", messageId: null });
    expect(of(0)).toEqual({ ok: true, providerMessageId: null });
    expect(of(-118)).toEqual({
      ok: false,
      scope: "recipient",
      error: "SĐT không có tài khoản Zalo",
    });
    expect(of(-115)).toMatchObject({ ok: false, scope: "channel" });
    expect(of(-9999)).toMatchObject({ ok: false, scope: "temporary" });
  });

  test("Zalo báo token sai thì làm mới một lần rồi gửi lại", async () => {
    const tokens: (string | undefined)[] = [];
    const used: string[] = [];
    const send = zaloSender("204817", YEAR, {
      token: async (stale) => (tokens.push(stale), stale ? "moi" : "cu"),
      post: async (token, m: TemplateMessage) => {
        used.push(`${token}|${m.templateId}|${m.trackingId}`);
        return token === "cu"
          ? { code: -124, message: "token", messageId: null }
          : { code: 0, message: "", messageId: "z1" };
      },
    });
    expect(await send(message)).toEqual({ ok: true, providerMessageId: "z1" });
    expect(tokens).toEqual([undefined, "cu"]);
    expect(used).toEqual(["cu|204817|m1", "moi|204817|m1"]);
  });

  test("không lấy được token thì tính là lỗi của OA", async () => {
    const send = zaloSender("1", YEAR, {
      token: () => Promise.reject(new Error("Không làm mới được token Zalo: x")),
      post: async () => ({ code: 0, message: "", messageId: null }),
    });
    expect(await send(message)).toEqual({
      ok: false,
      scope: "channel",
      error: "Không làm mới được token Zalo: x",
    });
  });
});

describe("token của Zalo OA", () => {
  const config = { appId: "a", appSecret: "b" };
  const now = new Date("2026-11-25T03:00:00Z");
  const pair = (n: string, minutes: number) => ({
    accessToken: `at-${n}`,
    refreshToken: `rt-${n}`,
    expiresAt: new Date(now.getTime() + minutes * 60_000),
  });

  // Bảng chỉ có một dòng: giữ token thật của DB local, trả lại sau khi test.
  let saved: (typeof zaloTokens.$inferSelect)[] = [];
  beforeAll(async () => {
    saved = await db.select().from(zaloTokens);
    await db.delete(zaloTokens);
  });
  afterAll(async () => {
    await db.delete(zaloTokens);
    if (saved.length) await db.insert(zaloTokens).values(saved);
  });

  test("chưa nạp token thì báo rõ; còn hạn thì dùng token đang có", async () => {
    await expect(accessToken(config, { now })).rejects.toThrow(NO_TOKEN);
    await storeToken(pair("1", 60));
    const refresh = async () => {
      throw new Error("không được làm mới");
    };
    expect(await accessToken(config, { now, refresh })).toBe("at-1");
  });

  test("sắp hết hạn thì làm mới bằng refresh token đang lưu; hai worker cùng lúc chỉ làm mới một lần", async () => {
    await storeToken(pair("2", 5));
    const used: string[] = [];
    const refresh = async (_: unknown, token: string) => {
      used.push(token);
      await new Promise((r) => setTimeout(r, 100));
      return pair("3", 60);
    };
    expect(
      await Promise.all([
        accessToken(config, { now, refresh }),
        accessToken(config, { now, refresh }),
      ]),
    ).toEqual(["at-3", "at-3"]);
    expect(used).toEqual(["rt-2"]);
  });

  test("token bị Zalo từ chối thì làm mới dù còn hạn; worker khác đã đổi rồi thì dùng token mới", async () => {
    await storeToken(pair("4", 60));
    let calls = 0;
    const refresh = async () => ((calls += 1), pair("5", 60));
    expect(await accessToken(config, { now, refresh, stale: "at-4" })).toBe("at-5");
    expect(await accessToken(config, { now, refresh, stale: "at-4" })).toBe("at-5");
    expect(calls).toBe(1);
  });

  test("làm mới hỏng thì giữ nguyên token cũ trong DB", async () => {
    await storeToken(pair("6", 5));
    await expect(
      accessToken(config, { now, refresh: () => Promise.reject(new Error("Zalo lỗi")) }),
    ).rejects.toThrow("Zalo lỗi");
    expect((await db.select().from(zaloTokens))[0].refreshToken).toBe("rt-6");
  });

  test("bảng token chỉ nhận một dòng", async () => {
    await expect(
      pool.query(
        "insert into zalo_tokens (id, access_token, refresh_token, expires_at) values (2, 'a', 'b', now())",
      ),
    ).rejects.toThrow();
  });
});

describe("Gửi lại và Gửi mã voucher: mỗi lần gửi một dòng tin", () => {
  test("Gửi lại thêm lần gửi mới tới SĐT nhập; dòng Lỗi giữ nguyên SĐT, lỗi, số lần gửi; audit ghi SĐT và trạng thái trước, sau", async () => {
    const m = await queued("Zalods Lê Hoàng Nam", "A", "failed", 3);
    expect(await resendZalo(staffA, m.id, "0912 000 111", null)).toEqual({ ok: true });
    const [old, next] = await sendsOf(m.voucherId!);
    expect([old.id, old.status, old.attempts, old.error, old.toPhone]).toEqual([
      m.id,
      "failed",
      3,
      "SĐT không có tài khoản Zalo",
      "0987654321",
    ]);
    expect([next.customerId, next.status, next.attempts, next.error, next.toPhone]).toEqual([
      m.customerId,
      "queued",
      0,
      "",
      "0912000111",
    ]);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "resend_zalo"), eq(auditLog.targetId, next.id)));
    expect(a.detail).toEqual({
      customerId: m.customerId,
      voucherId: m.voucherId,
      toPhone: "0912000111",
      before: { id: m.id, status: "failed", toPhone: "0987654321" },
    });
  });

  test("Gửi lại: ngoài phạm vi trả 404, SĐT sai trả 400, tin chưa lỗi trả 409, dòng Lỗi đã có lần gửi sau trả 409", async () => {
    const m = await queued("Zalods Lê Hoàng Nam", "A", "failed", 3);
    expect(await resendZalo(staffB, m.id, "0987654321", null)).toMatchObject({ status: 404 });
    expect(await resendZalo(staffA, m.id, "12345", null)).toMatchObject({
      status: 400,
      field: "toPhone",
    });
    const sent = await queued("Zalods Lê Hoàng Nam", "A", "sent", 1);
    expect(await resendZalo(staffA, sent.id, "0987654321", null)).toMatchObject({ status: 409 });
    expect(await resendZalo(staffA, m.id, "0912000111", null)).toEqual({ ok: true });
    expect(await resendZalo(staffA, m.id, "0912000222", null)).toMatchObject({ status: 409 });
    const [, next] = await sendsOf(m.voucherId!);
    expect(await sendOneZalo(next.id, ok)).toBe("sent");
    expect(await resendZalo(staffA, m.id, "0912000222", null)).toMatchObject({ status: 409 });
    expect(await sendsOf(m.voucherId!)).toHaveLength(2);
  });

  test("hai tab cùng bấm Gửi lại một dòng Lỗi: một bên gửi, bên kia trả 409", async () => {
    const m = await queued("Zalods Hai Tab", "A", "failed", 3);
    const results = await Promise.all([
      resendZalo(staffA, m.id, "0912000111", null),
      resendZalo(staffA, m.id, "0912000222", null),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 409 });
    expect((await sendsOf(m.voucherId!)).map((r) => r.status)).toEqual(["failed", "queued"]);
  });

  test("Gửi mã voucher: mã có tin Đã gửi hoặc Lỗi thì thêm lần gửi mới tới SĐT nhận đọc lúc bấm; lần gửi cũ giữ nguyên; audit ghi lần gửi trước", async () => {
    const c = await insertCustomer(p, {
      fullName: "Zaloresend Phạm Thu Hà",
      phone: "0987111222",
      dob: "2015-03-04",
      parentPhone: "0912111222",
      status: "reviewed",
      banks: [{ key: "A", status: "passed" }],
    });
    const v = await insertVoucher(c.id, c.rows.A);
    expect(await queueVoucherZalo(staffA, c.id, v.id, null)).toEqual({ ok: true });
    const [first] = await sendsOf(v.id);
    expect(await sendOneZalo(first.id, ok)).toBe("sent");
    await db.update(customers).set({ parentPhone: "0912333444" }).where(eq(customers.id, c.id));
    expect(await queueVoucherZalo(staffA, c.id, v.id, null)).toEqual({ ok: true });
    const [, second] = await sendsOf(v.id);
    expect(await sendOneZalo(second.id, fails("recipient"))).toBe("failed");
    expect(await queueVoucherZalo(staffA, c.id, v.id, null)).toEqual({ ok: true });
    const rows = await sendsOf(v.id);
    expect(rows.map((r) => [r.status, r.toPhone, r.attempts, r.sentAt !== null])).toEqual([
      ["sent", "0912111222", 1, true],
      ["failed", "0912333444", 1, false],
      ["queued", "0912333444", 0, false],
    ]);
    const audits = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "send_zalo"),
          inArray(
            auditLog.targetId,
            rows.map((r) => r.id),
          ),
        ),
      );
    const base = { customerId: c.id, voucherId: v.id };
    expect(rows.map((r) => audits.find((a) => a.targetId === r.id)?.detail)).toEqual([
      { ...base, toPhone: "0912111222", before: null },
      {
        ...base,
        toPhone: "0912333444",
        before: { id: rows[0].id, status: "sent", toPhone: "0912111222" },
      },
      {
        ...base,
        toPhone: "0912333444",
        before: { id: rows[1].id, status: "failed", toPhone: "0912333444" },
      },
    ]);
  });

  test("mã có tin Đang gửi: Gửi mã voucher trả 409, không thêm dòng; Xoá tin Đang gửi chỉ xoá dòng đó, sau đó gửi lại được", async () => {
    const m = await queued("Zalodel Võ Minh", "A", "failed", 3);
    expect(await resendZalo(staffA, m.id, "0912000111", null)).toEqual({ ok: true });
    expect(await queueVoucherZalo(staffA, m.customerId, m.voucherId!, null)).toEqual({
      ok: false,
      message: "Mã này có tin Đang gửi.",
      status: 409,
    });
    const [, next] = await sendsOf(m.voucherId!);
    expect(await deleteZalo(staffA, next.id, null)).toEqual({ ok: true });
    expect((await sendsOf(m.voucherId!)).map((r) => [r.id, r.status])).toEqual([[m.id, "failed"]]);
    expect(await queueVoucherZalo(staffA, m.customerId, m.voucherId!, null)).toEqual({ ok: true });
    expect((await sendsOf(m.voucherId!)).map((r) => r.status)).toEqual(["failed", "queued"]);
  });

  test("hai tab cùng bấm Gửi mã voucher cho mã Đã gửi: một bên gửi, bên kia trả 409", async () => {
    const m = await queued("Zalosame Lý Hoa", "A", "sent", 1);
    const results = await Promise.all([
      queueVoucherZalo(staffA, m.customerId, m.voucherId!, null),
      queueVoucherZalo(staffA, m.customerId, m.voucherId!, null),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 409 });
    expect((await sendsOf(m.voucherId!)).map((r) => r.status)).toEqual(["sent", "queued"]);
  });

  test("database cho một mã nhiều lần gửi Đã gửi, Lỗi nhưng chỉ một tin Đang gửi", async () => {
    const m = await queued("Zalodb Một Mã", "A", "sent", 1);
    const row = {
      customerId: m.customerId,
      voucherId: m.voucherId,
      kind: "voucher",
      toPhone: "0987654321",
    };
    await db.insert(zaloMessages).values({ ...row, status: "failed", attempts: 3 });
    await db.insert(zaloMessages).values({ ...row, status: "sent", attempts: 1 });
    await db.insert(zaloMessages).values({ ...row, status: "queued" });
    await expect(
      db
        .insert(zaloMessages)
        .values({ ...row, status: "queued" })
        .execute(),
    ).rejects.toMatchObject({ cause: { constraint: "zalo_messages_voucher_queued" } });
    expect(await sendsOf(m.voucherId!)).toHaveLength(4);
  });

  test("hồ sơ: mỗi mã trả các lần gửi, lần mới nhất trước", async () => {
    const m = await queued("Zalodetail Ngô Lan", "A", "failed", 3);
    expect(await resendZalo(staffA, m.id, "0912000111", null)).toEqual({ ok: true });
    const d = (await getCustomerDetail(p.manager, m.customerId))!;
    expect(
      d.vouchers.map((v) => v.zaloSends.map((x) => [x.status, x.toPhone, x.attempts, x.error])),
    ).toEqual([
      [
        ["queued", "0912000111", 0, ""],
        ["failed", "0987654321", 3, "SĐT không có tài khoản Zalo"],
      ],
    ]);
  });

  test("Gửi mã voucher: xếp một tin cho mã chưa có tin, tới SĐT nhận theo luật 11; bấm lần hai khi tin còn Đang gửi, mã của hồ sơ khác, ngoài phạm vi đều bị từ chối", async () => {
    const c = await insertCustomer(p, {
      fullName: "Zaloold Phạm Thu Hà",
      phone: "0987111222",
      dob: "2015-03-04",
      parentPhone: "0912111222",
      status: "reviewed",
      banks: [{ key: "A", status: "passed" }],
    });
    const other = await insertCustomer(p, {
      fullName: "Zaloold Khác",
      status: "reviewed",
      banks: [{ key: "A", status: "passed" }],
    });
    const otherVoucher = await insertVoucher(other.id);
    expect(await queueVoucherZalo(staffA, c.id, otherVoucher.id, null)).toMatchObject({
      status: 404,
    });
    const first = await insertVoucher(c.id, c.rows.A);
    const second = await insertVoucher(c.id);
    expect(await queueVoucherZalo(staffB, c.id, first.id, null)).toMatchObject({ status: 404 });
    expect(await queueVoucherZalo(staffA, c.id, first.id, null)).toEqual({ ok: true });
    expect(await queueVoucherZalo(staffA, c.id, first.id, null)).toMatchObject({ status: 409 });
    expect(await queueVoucherZalo(staffA, c.id, second.id, null)).toEqual({ ok: true });
    const rows = await db.select().from(zaloMessages).where(eq(zaloMessages.customerId, c.id));
    expect(rows.map((r) => [r.voucherId, r.status, r.toPhone]).sort()).toEqual(
      [
        [first.id, "queued", "0912111222"],
        [second.id, "queued", "0912111222"],
      ].sort(),
    );
  });
});

describe("Worker Zalo dừng gửi", () => {
  test("ghi lý do dừng; cùng lý do thì giữ giờ bắt đầu; gửi lại được thì xoá", async () => {
    expect(await zaloStop()).toBeNull();
    await recordZaloStop("Thiếu mã mẫu");
    const first = await zaloStop();
    expect(first?.reason).toBe("Thiếu mã mẫu");
    await new Promise((r) => setTimeout(r, 20));
    await recordZaloStop("Thiếu mã mẫu");
    expect(await zaloStop()).toEqual(first);
    await recordZaloStop("Token hết hạn");
    const second = await zaloStop();
    expect([second?.reason, second!.since > first!.since]).toEqual(["Token hết hạn", true]);
    await clearZaloStop();
    expect(await zaloStop()).toBeNull();
  });

  test("đếm tin Đang gửi quá 1 giờ trong phạm vi người xem", async () => {
    const oldA = await queued("Zalostale Một", "A");
    const oldB = await queued("Zalostale Hai", "B");
    await queued("Zalostale Ba", "A");
    await db
      .update(zaloMessages)
      .set({ createdAt: new Date(Date.now() - 2 * 3600_000) })
      .where(inArray(zaloMessages.id, [oldA.id, oldB.id]));
    expect([await staleZaloCount(staffA), await staleZaloCount(staffB)]).toEqual([1, 1]);
  });
});

describe("Trang Tin Zalo", () => {
  test("mặc định mọi trạng thái trong phạm vi người xem; lọc Lỗi chỉ còn tin lỗi", async () => {
    await queued("Zalolist Phạm Thu Hà", "A", "failed", 3);
    await queued("Zalolist Võ Kim Ngân", "B", "failed", 3);
    await queued("Zalolist Nguyễn Gia Bảo", "A", "sent", 1);
    const names = async (actor: SessionUser, sp: Record<string, string>) =>
      (await listZalo(actor, parseZaloFilters(sp), 1)).rows.map((r) => r.fullName).sort();
    expect(await names(staffA, { q: "zalolist" })).toEqual([
      "Zalolist Nguyễn Gia Bảo",
      "Zalolist Phạm Thu Hà",
    ]);
    expect(await names(p.manager, { q: "zalolist" })).toHaveLength(3);
    expect(await names(p.manager, { q: "zalolist", status: "failed" })).toEqual([
      "Zalolist Phạm Thu Hà",
      "Zalolist Võ Kim Ngân",
    ]);
    expect(await names(p.manager, { q: "zalolist vo kim" })).toEqual(["Zalolist Võ Kim Ngân"]);
  });
  test("chỉ hiện lần gửi mới nhất của mỗi mã; mã đã gửi lại không còn ở bộ lọc Lỗi; xoá lần gửi mới thì dòng Lỗi hiện lại", async () => {
    const list = async (sp: Record<string, string>) => {
      const r = await listZalo(p.manager, parseZaloFilters({ q: "zalolatest", ...sp }), 1);
      return [r.total, r.rows.map((x) => [x.fullName, x.status, x.toPhone])];
    };
    const sent = await queued("Zalolatest Đỗ Hà", "A", "failed", 3);
    const dropped = await queued("Zalolatest Mai Chi", "A", "failed", 3);
    expect(await resendZalo(staffA, sent.id, "0912000111", null)).toEqual({ ok: true });
    expect(await resendZalo(staffA, dropped.id, "0912000222", null)).toEqual({ ok: true });
    const [, next] = await sendsOf(sent.voucherId!);
    expect(await sendOneZalo(next.id, ok)).toBe("sent");
    expect(await list({ status: "failed" })).toEqual([0, []]);
    const [, retry] = await sendsOf(dropped.voucherId!);
    expect(await deleteZalo(staffA, retry.id, null)).toEqual({ ok: true });
    expect(await list({})).toEqual([
      2,
      [
        ["Zalolatest Đỗ Hà", "sent", "0912000111"],
        ["Zalolatest Mai Chi", "failed", "0987654321"],
      ],
    ]);
    expect(await list({ status: "failed" })).toEqual([
      1,
      [["Zalolatest Mai Chi", "failed", "0987654321"]],
    ]);
  });
});

describe("worker Zalo chỉ gửi tin của trường được chỉ", () => {
  // Bỏ khoá Zalo trong môi trường: test không được gửi tin thật dù .env.local có khoá.
  const worker = (...args: string[]) =>
    spawn("bun", ["scripts/zalo-worker.ts", ...args], {
      env: { ...process.env, ZALO_APP_ID: "", ZALO_APP_SECRET: "" },
      stdio: ["ignore", "pipe", "pipe"],
    });
  const exited = (child: ReturnType<typeof worker>) =>
    new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));

  test("runZaloQueue có danh sách trường thì tin trường khác vẫn chờ", async () => {
    const other = await setupProgram("zaloother", ["C"]);
    const mine = await queued("Zaloscope Mai Anh");
    const theirs = await queued("Zaloscope Khác Trường", "C", "queued", 0, other);
    await runZaloQueue(ok, [p.schoolId]);
    expect((await messageRow(mine.id)).status).toBe("sent");
    expect([(await messageRow(theirs.id)).status, (await messageRow(theirs.id)).attempts]).toEqual([
      "queued",
      0,
    ]);
  });

  test("thiếu ứng dụng Zalo thì worker thoát mã 0, tin vẫn chờ, không trừ lượt, ghi lý do dừng", async () => {
    const mine = await queued("Zaloworker Lan Anh");
    expect(await exited(worker("--mot-vong", `--truong=${p.schoolId}`))).toBe(0);
    expect([(await messageRow(mine.id)).status, (await messageRow(mine.id)).attempts]).toEqual([
      "queued",
      0,
    ]);
    // Ngoài 06:00 tới 22:00 worker không chạy vòng gửi nên không ghi lý do.
    expect((await zaloStop())?.reason).toBe(
      inSendingHours(new Date()) ? "Thiếu ZALO_APP_ID hoặc ZALO_APP_SECRET." : undefined,
    );
  }, 30_000);

  test("cờ --truong sai thì thoát lỗi", async () => {
    expect(await exited(worker("--mot-vong", "--truong=abc"))).not.toBe(0);
  }, 30_000);
});
