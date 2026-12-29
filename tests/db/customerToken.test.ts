import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { TEST_NAME, cleanTestUsers, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { customers } from "../../src/server/db/schema";
import { createSchool, publicSchool, setSchoolActive } from "../../src/server/schools";
import { customerFromRequest, newCustomerToken, touchCustomer } from "../../src/server/customers";
import { startCustomerSession } from "../../src/server/customerSessions";
import { hashToken } from "../../src/server/auth/session";
import { STUDY_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import { getSettings } from "../../src/server/settings";
import { GET as getPublicSchool } from "../../src/app/api/schools/[id]/route";

let schoolId: string;
let manager: Awaited<ReturnType<typeof makeActor>>;

beforeAll(async () => {
  await cleanTestUsers();
  manager = await makeActor("token_manager", "manager");
  const s = await createSchool(
    manager,
    SchoolForm.parse({
      name: TEST_NAME + "THPT Token",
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
});
afterAll(cleanTestUsers);

const bearer = (token: string | null) =>
  new Request("http://bank.localhost/api/customers/me", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

describe("token của học sinh", () => {
  test("token 32 byte, DB chỉ giữ băm", () => {
    const { token, tokenHash } = newCustomerToken();
    expect(Buffer.from(token, "base64url").length).toBe(32);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).not.toContain(token);
    expect(newCustomerToken().token).not.toBe(token);
  });

  test("đọc học sinh theo Bearer token, token sai hoặc thiếu thì không ra ai", async () => {
    const [row] = await db
      .insert(customers)
      .values({
        schoolId,
        fullName: "HS",
        nameSearch: "hs",
        className: "11A1",
        phone: "0910000001",
      })
      .returning({ id: customers.id });
    const { token } = await startCustomerSession(db, row.id, null);
    expect((await customerFromRequest(bearer(token)))?.id).toBe(row.id);
    expect(await customerFromRequest(bearer(token + "x"))).toBeNull();
    expect(await customerFromRequest(bearer(null))).toBeNull();
    expect(
      await customerFromRequest(
        new Request("http://x", { headers: { Authorization: hashToken(token) } }),
      ),
    ).toBeNull();
  });

  test("mở web ghi last_seen_at", async () => {
    const [row] = await db
      .insert(customers)
      .values({
        schoolId,
        fullName: "HS",
        nameSearch: "hs",
        className: "11A1",
        phone: "0910000002",
      })
      .returning({ id: customers.id });
    const { token } = await startCustomerSession(db, row.id, null);
    const found = await customerFromRequest(bearer(token));
    const before = Date.now();
    await touchCustomer(row.id, found!.sessionId);
    const [after] = await db
      .select({ lastSeenAt: customers.lastSeenAt })
      .from(customers)
      .where(eq(customers.id, row.id));
    expect(after.lastSeenAt!.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });
});

describe("trường cho web học sinh", () => {
  test("trả tên và trạng thái mở, trường đã đóng vẫn trả để web báo đóng", async () => {
    expect(await publicSchool(schoolId)).toMatchObject({
      id: schoolId,
      name: TEST_NAME + "THPT Token",
      active: true,
    });
    await setSchoolActive(manager, schoolId, false);
    expect(await publicSchool(schoolId)).toMatchObject({ active: false });
    await setSchoolActive(manager, schoolId, true);
  });

  test("id không có thì null", async () => {
    expect(await publicSchool("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  test("bước 1 có link Zalo trong Cài đặt để nút Zalo mở thẳng", async () => {
    const res = await getPublicSchool(
      new Request(`http://bank.localhost/api/schools/${schoolId}`),
      {
        params: Promise.resolve({ id: schoolId }),
      },
    );
    expect(await res.json()).toMatchObject({
      id: schoolId,
      zaloUrl: (await getSettings()).zaloUrl,
    });
  });
});
