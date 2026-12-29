import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { TEST_NAME, cleanTestUsers, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { auditLog, customers } from "../../src/server/db/schema";
import { createSchool } from "../../src/server/schools";
import { createCustomer } from "../../src/server/customers";
import { CONSENT_VERSION } from "../../src/lib/consent";
import { CustomerForm } from "../../src/lib/customerForm";
import { STUDY_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import { POST as createRoute } from "../../src/app/api/customers/route";
import { POST as reserveRoute } from "../../src/app/api/customers/me/banks/route";
import { POST as photosRoute } from "../../src/app/api/customers/me/photos/route";
import { GET as meRoute, PATCH as editRoute } from "../../src/app/api/customers/me/route";
import { POST as insuranceRoute } from "../../src/app/api/customers/me/insurance/route";
import { POST as consentRoute } from "../../src/app/api/customers/me/consent/route";
import { GET as addressesRoute } from "../../src/app/api/addresses/route";

const SITE = `http://${process.env.STUDENT_HOST ?? "bank.localhost"}:3100`;
let token: string;
let customerId: string;
let schoolId: string;

const req = (
  path: string,
  { origin = SITE, auth, body }: { origin?: string; auth?: string; body?: unknown } = {},
) =>
  new Request(`${SITE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(auth ? { Authorization: auth } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });

const photoReq = (body: FormData, auth?: string, headers: Record<string, string> = {}) =>
  new Request(`${SITE}/api/customers/me/photos`, {
    method: "POST",
    headers: { Origin: SITE, ...(auth ? { Authorization: auth } : {}), ...headers },
    body,
  });

beforeAll(async () => {
  await cleanTestUsers();
  const manager = await makeActor("route_manager", "manager");
  const s = await createSchool(
    manager,
    SchoolForm.parse({
      name: TEST_NAME + "THPT Route",
      provinceCode: "80",
      wardCode: "25585",
      contactName: "A",
      contactPhone: "0903111222",
      insuredGroup: "0407",
      bankDoneTextId: STUDY_FUND_TEXT_ID,
    }),
  );
  if (!s.ok) throw new Error(s.message);
  schoolId = s.id;
  const c = await createCustomer(
    CustomerForm.parse({
      schoolId,
      fullName: "Học Sinh Route",
      className: "10A1",
      phone: "0910000601",
      dob: "2000-01-01",
      consent: true,
    }),
    null,
  );
  if (!c.ok) throw new Error(c.message);
  token = c.token;
  customerId = c.id;
});
afterAll(cleanTestUsers);

describe("route ghi của học sinh", () => {
  test("thiếu Bearer hoặc Bearer sai thì 401", async () => {
    expect(
      (await reserveRoute(req("/api/customers/me/banks", { body: { bankIds: [schoolId] } })))
        .status,
    ).toBe(401);
    expect(
      (
        await reserveRoute(
          req("/api/customers/me/banks", {
            auth: "Bearer " + "x".repeat(43),
            body: { bankIds: [schoolId] },
          }),
        )
      ).status,
    ).toBe(401);
    expect((await photosRoute(photoReq(new FormData(), token))).status).toBe(401);
    expect((await meRoute(new Request(`${SITE}/api/customers/me`))).status).toBe(401);
  });

  test("token đúng nhưng Origin của trang khác thì 403", async () => {
    expect(
      (
        await reserveRoute(
          req("/api/customers/me/banks", {
            origin: "http://evil.example",
            auth: `Bearer ${token}`,
            body: { bankIds: [schoolId] },
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await reserveRoute(
          req("/api/customers/me/banks", {
            origin: "http://admin.localhost:3100",
            auth: `Bearer ${token}`,
            body: { bankIds: [schoolId] },
          }),
        )
      ).status,
    ).toBe(403);
  });

  test("tạo hồ sơ từ trang khác thì 403", async () => {
    const body = {
      schoolId,
      fullName: "A",
      className: "10A1",
      phone: "0910000602",
      dob: "2000-01-01",
      consent: true,
    };
    expect(
      (await createRoute(req("/api/customers", { origin: "http://evil.example", body }))).status,
    ).toBe(403);
  });

  test("token đúng, cùng trang thì qua được bước xác thực", async () => {
    const res = await meRoute(
      new Request(`${SITE}/api/customers/me`, { headers: { Authorization: `Bearer ${token}` } }),
    );
    expect(res.status).toBe(200);
  });

  test("hồ sơ mới ghi IP cuối của X-Forwarded-For (địa chỉ Nginx ghi), không ghi địa chỉ học sinh tự khai ở đầu", async () => {
    const body = {
      schoolId,
      fullName: "Học Sinh IP",
      className: "10A1",
      phone: "0910000603",
      dob: "2000-01-01",
      consent: true,
    };
    const request = req("/api/customers", { body });
    request.headers.set("X-Forwarded-For", "6.6.6.6, 203.0.113.9");
    expect((await createRoute(request)).status).toBeLessThan(300);
    const [row] = await db
      .select({ ip: customers.createdIp })
      .from(customers)
      .where(eq(customers.phone, "0910000603"));
    expect(row.ip).toBe("203.0.113.9");
  });
});

describe("route đồng ý lại điều khoản", () => {
  const me = async () =>
    (await (
      await meRoute(
        new Request(`${SITE}/api/customers/me`, { headers: { Authorization: `Bearer ${token}` } }),
      )
    ).json()) as { needsConsent: boolean };

  test("hồ sơ mới đã đồng ý bản điều khoản hiện tại thì không hỏi lại", async () => {
    expect((await me()).needsConsent).toBe(false);
  });

  test("điều khoản đổi: hỏi lại; đồng ý thì lưu bản mới, giờ đồng ý mới, ghi audit", async () => {
    const old = new Date("2026-12-06T03:00:00Z");
    await db
      .update(customers)
      .set({ consentVersion: "2026-12-06", consentAt: old })
      .where(eq(customers.id, customerId));
    expect((await me()).needsConsent).toBe(true);

    expect((await consentRoute(req("/api/customers/me/consent"))).status).toBe(401);
    expect(
      (
        await consentRoute(
          req("/api/customers/me/consent", {
            origin: "http://evil.example",
            auth: `Bearer ${token}`,
          }),
        )
      ).status,
    ).toBe(403);
    expect((await me()).needsConsent).toBe(true);

    const request = req("/api/customers/me/consent", { auth: `Bearer ${token}` });
    request.headers.set("X-Forwarded-For", "203.0.113.20");
    expect((await consentRoute(request)).status).toBe(204);
    const [row] = await db
      .select({ version: customers.consentVersion, at: customers.consentAt })
      .from(customers)
      .where(eq(customers.id, customerId));
    expect(row.version).toBe(CONSENT_VERSION);
    expect(row.at!.getTime()).toBeGreaterThan(old.getTime());
    expect((await me()).needsConsent).toBe(false);
    const audits = await db
      .select({ userId: auditLog.userId, detail: auditLog.detail, ip: auditLog.ip })
      .from(auditLog)
      .where(and(eq(auditLog.action, "accept_consent"), eq(auditLog.targetId, customerId)));
    expect(audits).toEqual([
      {
        userId: null,
        detail: { before: "2026-12-06", after: CONSENT_VERSION },
        ip: "203.0.113.20",
      },
    ]);
  });
});

describe("route sửa thông tin ở bước 1", () => {
  test("trùng họ tên và SĐT phụ huynh của hồ sơ khác thì 409 kèm duplicate và link Zalo, như lúc tạo hồ sơ", async () => {
    const values = { className: "10A1", dob: "2000-01-01" };
    const c = await createCustomer(
      CustomerForm.parse({
        ...values,
        schoolId,
        fullName: "Học Sinh Route",
        phone: "0910000609",
        consent: true,
      }),
      null,
    );
    if (!c.ok) throw new Error(c.message);
    const res = await editRoute(
      new Request(`${SITE}/api/customers/me`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Origin: SITE,
          Authorization: `Bearer ${c.token}`,
        },
        body: JSON.stringify({ ...values, fullName: "Học Sinh Route", phone: "0910000601" }),
      }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      message: "Thông tin đã có hồ sơ.",
      duplicate: true,
      zaloUrl: expect.any(String),
    });
  });
});

describe("route nộp ảnh nhận multipart", () => {
  const UUID = "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
  const form = (fields: Record<string, string | Blob>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    return f;
  };

  test("Content-Length quá 22 MB thì 413 trước khi đọc body", async () => {
    const res = await photosRoute(
      photoReq(form({ customerBankId: UUID, slotId: UUID }), `Bearer ${token}`, {
        "content-length": String(23 * 1024 * 1024),
      }),
    );
    expect(res.status).toBe(413);
    expect((await res.json()).message).toBe("Ảnh lớn hơn 20 MB.");
  });

  test("thiếu file hoặc khung ảnh sai thì 400 và chỉ đúng ô", async () => {
    const noFile = await photosRoute(
      photoReq(form({ customerBankId: UUID, slotId: UUID }), `Bearer ${token}`),
    );
    expect([noFile.status, (await noFile.json()).field]).toEqual([400, "file"]);
    const badSlot = await photosRoute(
      photoReq(
        form({ customerBankId: UUID, slotId: "x", file: new Blob([new Uint8Array([1])]) }),
        `Bearer ${token}`,
      ),
    );
    expect([badSlot.status, (await badSlot.json()).field]).toEqual([400, "slotId"]);
  });

  test("file 0 byte thì 400 báo file rỗng như mgst-app, không báo Chọn ảnh", async () => {
    const res = await photosRoute(
      photoReq(form({ customerBankId: UUID, slotId: UUID, file: new Blob([]) }), `Bearer ${token}`),
    );
    expect([res.status, await res.json()]).toEqual([400, { message: "File rỗng.", field: "file" }]);
  });

  test("body không phải multipart thì 400", async () => {
    const res = await photosRoute(
      new Request(`${SITE}/api/customers/me/photos`, {
        method: "POST",
        headers: {
          Origin: SITE,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
    );
    expect(res.status).toBe(400);
  });

  test("hồ sơ chưa chọn ngân hàng thì không có dòng ngân hàng để nộp ảnh: 404, không ghi S3", async () => {
    const res = await photosRoute(
      photoReq(
        form({
          customerBankId: UUID,
          slotId: UUID,
          file: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])]),
        }),
        `Bearer ${token}`,
      ),
    );
    expect(res.status).toBe(404);
  });
});

describe("route Nhận bảo hiểm và gợi ý địa chỉ của học sinh", () => {
  const order = {
    product: "student",
    startDate: "2099-01-01",
    fullName: "Học Sinh Route",
    className: "10A1",
    dob: "2000-05-15",
    gender: "female",
    idNumber: "079210001234",
    schoolName: "THPT Route",
  };

  test("thiếu token thì 401; trang khác thì 403; thiếu mã voucher thì 400 đúng ô", async () => {
    expect((await insuranceRoute(req("/api/customers/me/insurance", { body: order }))).status).toBe(
      401,
    );
    expect(
      (
        await insuranceRoute(
          req("/api/customers/me/insurance", {
            origin: "https://evil.example",
            auth: `Bearer ${token}`,
            body: order,
          }),
        )
      ).status,
    ).toBe(403);
    const res = await insuranceRoute(
      req("/api/customers/me/insurance", { auth: `Bearer ${token}`, body: order }),
    );
    expect([res.status, await res.json()]).toEqual([
      400,
      { message: "Nhập mã voucher", field: "voucherCode" },
    ]);
  });

  test("hồ sơ chưa có mã voucher thì 409", async () => {
    const res = await insuranceRoute(
      req("/api/customers/me/insurance", {
        auth: `Bearer ${token}`,
        body: { ...order, voucherCode: "ZZTEST-ABC" },
      }),
    );
    expect([res.status, (await res.json()).message]).toEqual([409, "Hồ sơ chưa có mã voucher."]);
  });

  test("gợi ý địa chỉ cần token của hồ sơ", async () => {
    const url = `${SITE}/api/addresses?q=${encodeURIComponent("tan phu dong nai")}`;
    expect((await addressesRoute(new Request(url))).status).toBe(401);
    const res = await addressesRoute(
      new Request(url, { headers: { Authorization: `Bearer ${token}` } }),
    );
    expect(await res.json()).toContain("Xã Tân Phú, Tỉnh Đồng Nai");
  });
});
