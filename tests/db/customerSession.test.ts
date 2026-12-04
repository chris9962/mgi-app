import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import {
  auditLog,
  customerLoginLinks,
  customerSessions,
  customers,
} from "../../src/server/db/schema";
import { hashToken } from "../../src/server/auth/session";
import {
  createCustomer,
  customerFromRequest,
  newCustomerToken,
  touchCustomer,
} from "../../src/server/customers";
import {
  STUDENT_COOKIE,
  copyLegacyCustomerTokens,
  redeemLoginLink,
  startCustomerSession,
} from "../../src/server/customerSessions";
import { createLoginLink, revokeCustomerSession } from "../../src/server/customerLogin";
import { getCustomerDetail } from "../../src/server/customerDetail";
import { CustomerForm } from "../../src/lib/customerForm";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let other: Program;
let staffA: SessionUser;
let staffB: SessionUser;

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("sess", ["A"]);
  other = await setupProgram("sess2", ["B"]);
  staffA = await makeActor("sess_staff_a", "staff", [], [p.bank.A]);
  staffB = await makeActor("sess_staff_b", "staff", [], [other.bank.B]);
});
afterAll(cleanTestUsers);

const SITE = "http://bank.localhost/api/customers/me";
const bearer = (token: string) =>
  new Request(SITE, { headers: { Authorization: `Bearer ${token}` } });
const cookie = (token: string) =>
  new Request(SITE, { headers: { cookie: `a=b; ${STUDENT_COOKIE}=${token}` } });

const form = (schoolId: string, fullName: string, parentPhone: string) =>
  CustomerForm.parse({
    schoolId,
    fullName,
    className: "11A3",
    parentPhone,
    consent: true,
    existingBankIds: [],
  });

const withBank = (fullName: string, parentPhone: string) =>
  insertCustomer(p, {
    fullName,
    parentPhone,
    status: "banks_selected",
    banks: [{ key: "A", status: "selected" }],
  });

const sessionsOf = (customerId: string) =>
  db.select().from(customerSessions).where(eq(customerSessions.customerId, customerId));

const auditOf = (customerId: string, action: string) =>
  db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.targetId, customerId), eq(auditLog.action, action)));

const codeOf = (url: string) => url.split("/r/")[1];

describe("phiên đăng nhập khi tạo hồ sơ", () => {
  test("tạo hồ sơ mở một phiên đăng nhập, token đọc được qua Bearer và qua cookie", async () => {
    const r = await createCustomer(form(p.schoolId, "Phiên Một", "0911000101"), null);
    if (!r.ok) throw new Error(r.message);
    expect((await customerFromRequest(bearer(r.token)))?.id).toBe(r.id);
    expect((await customerFromRequest(cookie(r.token)))?.id).toBe(r.id);
    const rows = await sessionsOf(r.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(hashToken(r.token));
    expect(rows[0].createdBy).toBeNull();
    const [c] = await db
      .select({ tokenHash: customers.tokenHash })
      .from(customers)
      .where(eq(customers.id, r.id));
    expect(c.tokenHash).toBeNull();
  });

  test("có Bearer thì chỉ đọc Bearer, không đọc cookie", async () => {
    const r = await createCustomer(form(p.schoolId, "Phiên Hai", "0911000102"), null);
    if (!r.ok) throw new Error(r.message);
    const both = new Request(SITE, {
      headers: {
        Authorization: `Bearer ${"A".repeat(43)}`,
        cookie: `${STUDENT_COOKIE}=${r.token}`,
      },
    });
    expect(await customerFromRequest(both)).toBeNull();
  });

  test("mở web ghi lúc mở web lần cuối vào hồ sơ và vào phiên đăng nhập", async () => {
    const r = await createCustomer(form(p.schoolId, "Phiên Ba", "0911000103"), null);
    if (!r.ok) throw new Error(r.message);
    const found = await customerFromRequest(bearer(r.token));
    if (!found) throw new Error("không đọc được hồ sơ");
    await touchCustomer(found.id, found.sessionId);
    const [s] = await sessionsOf(r.id);
    expect(s.lastSeenAt).not.toBeNull();
    const [c] = await db
      .select({ lastSeenAt: customers.lastSeenAt })
      .from(customers)
      .where(eq(customers.id, r.id));
    expect(c.lastSeenAt).not.toBeNull();
  });
});

describe("hồ sơ trùng", () => {
  test("cùng họ tên bỏ dấu và cùng SĐT phụ huynh ở trường khác thì không tạo hồ sơ", async () => {
    const first = await createCustomer(form(p.schoolId, "Trần Minh Trùng", "0911000201"), null);
    expect(first.ok).toBe(true);
    const r = await createCustomer(form(other.schoolId, "tran minh trung", "0911000201"), null);
    expect(r).toMatchObject({ ok: false, status: 409, duplicate: true });
    const rows = await db
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.parentPhone, "0911000201"));
    expect(rows).toHaveLength(1);
  });

  test("khác SĐT phụ huynh hoặc khác họ tên thì vẫn tạo hồ sơ", async () => {
    expect((await createCustomer(form(p.schoolId, "Lê Văn Khác", "0911000301"), null)).ok).toBe(
      true,
    );
    expect((await createCustomer(form(p.schoolId, "Lê Văn Khác", "0911000302"), null)).ok).toBe(
      true,
    );
    expect((await createCustomer(form(p.schoolId, "Lê Văn Khá", "0911000301"), null)).ok).toBe(
      true,
    );
  });
});

describe("đăng xuất học sinh", () => {
  test("nhân viên ngoài phạm vi nhận 404; nhân viên đúng ngân hàng đăng xuất được và ghi audit", async () => {
    const c = await withBank("Đăng Xuất Một", "0911000401");
    const { token } = await startCustomerSession(db, c.id, null);
    expect(await revokeCustomerSession(staffB, c.id, null)).toMatchObject({
      ok: false,
      status: 404,
    });
    expect((await customerFromRequest(bearer(token)))?.id).toBe(c.id);
    expect(await revokeCustomerSession(staffA, c.id, null)).toEqual({ ok: true });
    expect(await customerFromRequest(bearer(token))).toBeNull();
    const [s] = await sessionsOf(c.id);
    expect(s.revokedAt).not.toBeNull();
    expect(s.revokedBy).toBe(staffA.id);
    const audit = await auditOf(c.id, "revoke_customer_session");
    expect(audit).toHaveLength(1);
    expect(audit[0].userId).toBe(staffA.id);
    expect(await revokeCustomerSession(staffA, c.id, null)).toMatchObject({
      ok: false,
      status: 409,
    });
  });

  test("chi tiết hồ sơ hiện phiên đăng nhập đang có, đăng xuất rồi thì không còn", async () => {
    const c = await withBank("Đăng Xuất Hai", "0911000402");
    expect((await getCustomerDetail(p.manager, c.id))?.session).toBeNull();
    const { token } = await startCustomerSession(db, c.id, null);
    const found = await customerFromRequest(bearer(token));
    if (!found) throw new Error("không đọc được hồ sơ");
    await touchCustomer(found.id, found.sessionId);
    const detail = await getCustomerDetail(p.manager, c.id);
    expect(detail?.session?.createdAt).toBeInstanceOf(Date);
    expect(detail?.session?.lastSeenAt).toBeInstanceOf(Date);
    await revokeCustomerSession(p.manager, c.id, null);
    expect((await getCustomerDetail(p.manager, c.id))?.session).toBeNull();
  });
});

describe("link đăng nhập", () => {
  test("tạo link: hạn 7 ngày, link cũ chưa dùng hết hiệu lực, nhân viên ngoài phạm vi nhận 404", async () => {
    const c = await withBank("Link Một", "0911000501");
    const before = Date.now();
    const a = await createLoginLink(staffA, c.id, null);
    if (!a.ok) throw new Error(a.message);
    expect(a.url).toMatch(/\/r\/[A-Za-z0-9_-]{20}$/);
    expect(a.parentPhone).toBe("0911000501");
    const week = 7 * 24 * 60 * 60 * 1000;
    expect(a.expiresAt.getTime() - before).toBeGreaterThanOrEqual(week - 1000);
    expect(a.expiresAt.getTime() - before).toBeLessThan(week + 60_000);
    const [link] = await db
      .select()
      .from(customerLoginLinks)
      .where(eq(customerLoginLinks.tokenHash, hashToken(codeOf(a.url))));
    expect(link.createdBy).toBe(staffA.id);
    expect(await auditOf(c.id, "create_customer_login_link")).toHaveLength(1);

    const b = await createLoginLink(staffA, c.id, null);
    if (!b.ok) throw new Error(b.message);
    expect(await redeemLoginLink(codeOf(a.url), null)).toMatchObject({ ok: false, status: 410 });
    expect((await redeemLoginLink(codeOf(b.url), null)).ok).toBe(true);
    expect(await createLoginLink(staffB, c.id, null)).toMatchObject({ ok: false, status: 404 });
  });

  test("mở link: phiên đăng nhập mới thay phiên cũ, link chỉ dùng một lần", async () => {
    const c = await withBank("Link Hai", "0911000502");
    const old = await startCustomerSession(db, c.id, null);
    const link = await createLoginLink(staffA, c.id, null);
    if (!link.ok) throw new Error(link.message);
    const r = await redeemLoginLink(codeOf(link.url), null);
    if (!r.ok) throw new Error(r.message);
    expect(r).toMatchObject({ customerId: c.id, schoolId: p.schoolId });
    expect((await customerFromRequest(bearer(r.token)))?.id).toBe(c.id);
    expect(await customerFromRequest(bearer(old.token))).toBeNull();
    const active = (await sessionsOf(c.id)).filter((s) => !s.revokedAt);
    expect(active).toHaveLength(1);
    expect(active[0].createdBy).toBe(staffA.id);
    const audit = await auditOf(c.id, "redeem_customer_login_link");
    expect(audit).toHaveLength(1);
    expect(audit[0].userId).toBeNull();
    expect(await redeemLoginLink(codeOf(link.url), null)).toMatchObject({
      ok: false,
      status: 410,
    });
  });

  test("link quá hạn, mã lạ hay sai dạng thì 410", async () => {
    const c = await withBank("Link Ba", "0911000503");
    const link = await createLoginLink(staffA, c.id, null);
    if (!link.ok) throw new Error(link.message);
    await db
      .update(customerLoginLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(customerLoginLinks.tokenHash, hashToken(codeOf(link.url))));
    expect(await redeemLoginLink(codeOf(link.url), null)).toMatchObject({
      ok: false,
      status: 410,
    });
    expect(await redeemLoginLink("A".repeat(20), null)).toMatchObject({ ok: false, status: 410 });
    expect(await redeemLoginLink("ngắn", null)).toMatchObject({ ok: false, status: 410 });
  });
});

describe("chép token cũ sang bảng phiên đăng nhập", () => {
  test("hồ sơ có token cũ và chưa có phiên thì được chép; chạy lại hay đã đăng xuất thì không chép thêm", async () => {
    const { token, tokenHash } = newCustomerToken();
    const [row] = await db
      .insert(customers)
      .values({
        schoolId: p.schoolId,
        fullName: "Token Cũ",
        nameSearch: "token cu",
        className: "11A3",
        parentPhone: "0911000601",
        tokenHash,
        lastSeenAt: new Date("2026-12-01T03:00:00Z"),
      })
      .returning({ id: customers.id });
    expect(await customerFromRequest(bearer(token))).toBeNull();
    expect(await copyLegacyCustomerTokens()).toBeGreaterThanOrEqual(1);
    expect((await customerFromRequest(bearer(token)))?.id).toBe(row.id);
    const [s] = await sessionsOf(row.id);
    expect(s.lastSeenAt?.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    await copyLegacyCustomerTokens();
    expect(await sessionsOf(row.id)).toHaveLength(1);
    await db
      .update(customerSessions)
      .set({ revokedAt: new Date() })
      .where(eq(customerSessions.customerId, row.id));
    await copyLegacyCustomerTokens();
    expect(await sessionsOf(row.id)).toHaveLength(1);
    expect(await customerFromRequest(bearer(token))).toBeNull();
  });
});
