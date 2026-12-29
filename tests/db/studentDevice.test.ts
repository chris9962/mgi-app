import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { TEST_NAME, cleanTestUsers, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { auditLog, customerSessions } from "../../src/server/db/schema";
import { hashToken } from "../../src/server/auth/session";
import { createSchool } from "../../src/server/schools";
import { createCustomer } from "../../src/server/customers";
import {
  STUDENT_COOKIE,
  STUDENT_LIST_COOKIE,
  deviceCookieHeader,
  deviceTokensFromCookies,
  dropTokenHeaders,
  signInHeaders,
} from "../../src/server/customerSessions";
import { MAX_PROFILES } from "../../src/lib/studentDevice";
import { CustomerForm } from "../../src/lib/customerForm";
import { STUDY_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import { GET as deviceRoute } from "../../src/app/api/customers/device/route";
import { DELETE as forgetRoute } from "../../src/app/api/customers/me/session/route";
import { GET as meRoute } from "../../src/app/api/customers/me/route";
import { POST as createRoute } from "../../src/app/api/customers/route";

const SITE = `http://${process.env.STUDENT_HOST ?? "bank.localhost"}:3100`;
let schoolId: string;
const students: { id: string; token: string }[] = [];

const cookies = (list: string[], single?: string) =>
  [`${STUDENT_LIST_COOKIE}=${list.join(".")}`, single ? `${STUDENT_COOKIE}=${single}` : ""]
    .filter(Boolean)
    .join("; ");

const setCookie = (headers: Headers, name: string) =>
  headers
    .getSetCookie()
    .find((c) => c.startsWith(`${name}=`))
    ?.split(";")[0]
    .slice(name.length + 1);

const request = (path: string, headers: Record<string, string>, method = "GET") =>
  new Request(`${SITE}${path}`, { method, headers: { Origin: SITE, ...headers } });

const revoke = (token: string) =>
  db
    .update(customerSessions)
    .set({ revokedAt: new Date() })
    .where(eq(customerSessions.tokenHash, hashToken(token)));

beforeAll(async () => {
  await cleanTestUsers();
  const manager = await makeActor("device_manager", "manager");
  const s = await createSchool(
    manager,
    SchoolForm.parse({
      name: TEST_NAME + "THPT Nhiều Hồ Sơ",
      provinceCode: "80",
      wardCode: "25585",
      contactName: "A",
      contactPhone: "0903111223",
      insuredGroup: "0407",
      bankDoneTextId: STUDY_FUND_TEXT_ID,
    }),
  );
  if (!s.ok) throw new Error(s.message);
  schoolId = s.id;
  for (const [i, name] of ["Trần Minh Anh", "Lê Gia Huy", "Phạm Thu Hà", "Võ Ngọc Lan"].entries()) {
    const c = await createCustomer(
      CustomerForm.parse({
        schoolId,
        fullName: name,
        className: "12A2",
        phone: `091000081${i}`,
        dob: "2000-01-01",
        consent: true,
      }),
      null,
    );
    if (!c.ok) throw new Error(c.message);
    students.push({ id: c.id, token: c.token });
  }
});
afterAll(cleanTestUsers);

describe("cookie danh sách token", () => {
  const t = (c: string) => c.repeat(43);

  test("đọc cả cookie danh sách và cookie một token của bản web cũ, bỏ token trùng và sai dạng", () => {
    const r = new Request(SITE, {
      headers: { Cookie: `${cookies([t("a"), "ngan", t("b")], t("b"))}` },
    });
    expect(deviceTokensFromCookies(r)).toEqual([t("a"), t("b")]);
    const old = new Request(SITE, { headers: { Cookie: `${STUDENT_COOKIE}=${t("c")}` } });
    expect(deviceTokensFromCookies(old)).toEqual([t("c")]);
  });

  test(`giữ tối đa ${MAX_PROFILES} token; danh sách rỗng thì xoá cookie`, () => {
    const many = Array.from({ length: MAX_PROFILES + 5 }, (_, i) => String(i).padStart(43, "x"));
    const value = deviceCookieHeader(many)
      .split(";")[0]
      .slice(STUDENT_LIST_COOKIE.length + 1);
    expect(value.split(".")).toHaveLength(MAX_PROFILES);
    expect(value.length).toBeLessThan(4000);
    expect(deviceCookieHeader([])).toContain("Max-Age=0");
  });

  test("tạo hồ sơ, mở link đăng nhập: token mới đứng đầu, token khác trên máy giữ nguyên", () => {
    const r = new Request(SITE, { headers: { Cookie: cookies([t("a"), t("b")], t("b")) } });
    const h = signInHeaders(r, t("n"));
    expect(setCookie(h, STUDENT_COOKIE)).toBe(t("n"));
    expect(setCookie(h, STUDENT_LIST_COOKIE)).toBe([t("n"), t("a"), t("b")].join("."));
  });

  test("bỏ token qua header: chỉ bỏ token đó khỏi danh sách, cookie một token của hồ sơ khác giữ nguyên", () => {
    const r = new Request(SITE, {
      headers: { Cookie: cookies([t("a"), t("b")], t("b")), Authorization: `Bearer ${t("a")}` },
    });
    const h = dropTokenHeaders(r);
    expect(setCookie(h, STUDENT_LIST_COOKIE)).toBe(t("b"));
    expect(setCookie(h, STUDENT_COOKIE)).toBeUndefined();
  });

  test("request xác thực bằng cookie một token: xoá cookie đó và bỏ khỏi danh sách", () => {
    const r = new Request(SITE, { headers: { Cookie: cookies([t("a"), t("b")], t("b")) } });
    const h = dropTokenHeaders(r);
    expect(setCookie(h, STUDENT_LIST_COOKIE)).toBe(t("a"));
    expect(setCookie(h, STUDENT_COOKIE)).toBe("");
  });
});

describe("danh sách hồ sơ trên máy", () => {
  test("gộp token web gửi với cookie, giữ thứ tự web gửi, bỏ hồ sơ đã đăng xuất, ghi lại cookie", async () => {
    const [a, b, c, d] = students;
    await revoke(d.token);
    const res = await deviceRoute(
      request("/api/customers/device", {
        "X-Student-Tokens": [b.token, a.token, "ngan"].join("."),
        Cookie: cookies([d.token, c.token, a.token]),
      }),
    );
    expect(res.status).toBe(200);
    const { profiles } = await res.json();
    expect(profiles.map((p: { id: string }) => p.id)).toEqual([b.id, a.id, c.id]);
    expect(profiles[1]).toEqual({
      id: a.id,
      token: a.token,
      fullName: "Trần Minh Anh",
      className: "12A2",
      school: { id: schoolId, name: TEST_NAME + "THPT Nhiều Hồ Sơ" },
      stage: "choose",
    });
    expect(setCookie(res.headers, STUDENT_LIST_COOKIE)).toBe([b.token, a.token, c.token].join("."));
  });

  test("máy không còn token nào thì danh sách rỗng và xoá cookie", async () => {
    const res = await deviceRoute(request("/api/customers/device", {}));
    expect((await res.json()).profiles).toEqual([]);
    expect(res.headers.getSetCookie()[0]).toContain("Max-Age=0");
  });
});

describe("hồ sơ tab đang hiện", () => {
  test("id hồ sơ gửi kèm lệch hồ sơ của token thì 409, khớp thì đọc được", async () => {
    const [a, b] = students;
    const auth = { Authorization: `Bearer ${a.token}` };
    expect(
      (await meRoute(request("/api/customers/me", { ...auth, "X-Customer-Id": b.id }))).status,
    ).toBe(409);
    expect(
      (await meRoute(request("/api/customers/me", { ...auth, "X-Customer-Id": a.id }))).status,
    ).toBe(200);
  });

  test("hồ sơ đã đăng xuất: 401 chỉ bỏ token đó khỏi cookie danh sách", async () => {
    const [a, , , d] = students;
    const res = await meRoute(
      request("/api/customers/me", {
        Authorization: `Bearer ${d.token}`,
        Cookie: cookies([d.token, a.token], a.token),
      }),
    );
    expect(res.status).toBe(401);
    expect(setCookie(res.headers, STUDENT_LIST_COOKIE)).toBe(a.token);
    expect(setCookie(res.headers, STUDENT_COOKIE)).toBeUndefined();
  });
});

describe("Xoá khỏi máy", () => {
  test("Origin của trang khác thì 403, phiên đăng nhập giữ nguyên", async () => {
    const [, , c] = students;
    const res = await forgetRoute(
      new Request(`${SITE}/api/customers/me/session`, {
        method: "DELETE",
        headers: { Origin: "http://evil.example", Authorization: `Bearer ${c.token}` },
      }),
    );
    expect(res.status).toBe(403);
    expect(
      (await meRoute(request("/api/customers/me", { Authorization: `Bearer ${c.token}` }))).status,
    ).toBe(200);
  });

  test("đăng xuất phiên của hồ sơ đó, bỏ token khỏi cookie, ghi audit; hồ sơ khác trên máy vẫn mở được", async () => {
    const [a, , c] = students;
    const res = await forgetRoute(
      request(
        "/api/customers/me/session",
        { Authorization: `Bearer ${c.token}`, Cookie: cookies([c.token, a.token], c.token) },
        "DELETE",
      ),
    );
    expect(res.status).toBe(204);
    expect(setCookie(res.headers, STUDENT_LIST_COOKIE)).toBe(a.token);
    expect(setCookie(res.headers, STUDENT_COOKIE)).toBe("");
    const [session] = await db
      .select()
      .from(customerSessions)
      .where(eq(customerSessions.tokenHash, hashToken(c.token)));
    expect(session.revokedAt).not.toBeNull();
    expect(session.revokedBy).toBeNull();
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "remove_customer_from_device"), eq(auditLog.targetId, c.id)));
    expect(audit).toHaveLength(1);
    expect(audit[0].userId).toBeNull();
    expect(
      (await meRoute(request("/api/customers/me", { Authorization: `Bearer ${c.token}` }))).status,
    ).toBe(401);
    expect(
      (await meRoute(request("/api/customers/me", { Authorization: `Bearer ${a.token}` }))).status,
    ).toBe(200);
  });
});

describe("tạo hồ sơ trên máy đã có hồ sơ", () => {
  test("token hồ sơ mới thêm vào đầu cookie danh sách, hồ sơ cũ giữ nguyên", async () => {
    const [a, b] = students;
    const res = await createRoute(
      new Request(`${SITE}/api/customers`, {
        method: "POST",
        headers: {
          Origin: SITE,
          "Content-Type": "application/json",
          Cookie: cookies([b.token, a.token], b.token),
        },
        body: JSON.stringify({
          schoolId,
          fullName: "Đỗ Bảo Châu",
          className: "11A1",
          phone: "0910000815",
          dob: "2000-01-01",
          consent: true,
        }),
      }),
    );
    expect(res.status).toBe(201);
    const { token } = await res.json();
    expect(setCookie(res.headers, STUDENT_COOKIE)).toBe(token);
    expect(setCookie(res.headers, STUDENT_LIST_COOKIE)).toBe([token, b.token, a.token].join("."));
  });
});
