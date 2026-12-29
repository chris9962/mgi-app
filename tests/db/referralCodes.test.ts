import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  TEST_NAME,
  cleanTestUsers,
  firstGuideId,
  makeActor,
  TEST_OPEN_URL,
  TEST_QR_KEY,
} from "./helpers";
import { eq } from "drizzle-orm";
import { db } from "../../src/server/db/client";
import {
  banks,
  bankGuides,
  customerBanks,
  customers,
  proofPhotos,
  referralCodeMonths,
} from "../../src/server/db/schema";
import { loadSessionUser } from "../../src/server/auth/session";
import { createBank, getGuides, saveGuides } from "../../src/server/banks";
import { createSchool } from "../../src/server/schools";
import { createCode, listCodes, setCodeActive, updateCode } from "../../src/server/referralCodes";
import { BankForm, GuideForm } from "../../src/lib/bankForm";
import { CodeForm } from "../../src/lib/codeForm";
import { STUDY_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import { currentYearMonth } from "../../src/lib/month";
import type { SessionUser } from "../../src/lib/types";

const MONTH = currentYearMonth();
let manager: SessionUser;
let staff: SessionUser;
let bankA: string;
let bankB: string;
let schoolId: string;
const guideOf: Record<string, string> = {};

const codeInput = (bankId: string, name: string, extra: Record<string, unknown> = {}) => ({
  bankId,
  guideId: guideOf[bankId],
  displayName: TEST_NAME + name,
  code: "ND-" + name,
  qrKey: TEST_QR_KEY,
  openUrl: TEST_OPEN_URL,
  monthlyQuota: "200",
  priority: "1",
  schoolIds: [schoolId],
  ...extra,
});
const codeForm = (bankId: string, name: string, extra: Record<string, unknown> = {}) =>
  CodeForm.parse(codeInput(bankId, name, extra));

beforeAll(async () => {
  await cleanTestUsers();
  manager = await makeActor("code_manager", "manager");
  staff = await makeActor("code_staff", "staff");
  const a = await createBank(
    manager,
    BankForm.parse({
      code: "ZZCA",
      name: TEST_NAME + "Bank A",
      shortName: "ZZ gọn",
      sortOrder: "1",
      managerIds: [staff.id],
    }),
  );
  const b = await createBank(
    manager,
    BankForm.parse({
      code: "ZZCB",
      name: TEST_NAME + "Bank B",
      shortName: "ZZ gọn",
      sortOrder: "2",
      managerIds: [],
    }),
  );
  const s = await createSchool(
    manager,
    SchoolForm.parse({
      name: TEST_NAME + "THPT Mã",
      provinceCode: "80",
      wardCode: "25585",
      contactName: "A",
      contactPhone: "0903111222",
      insuredGroup: "0407",
      bankDoneTextId: STUDY_FUND_TEXT_ID,
    }),
  );
  if (!a.ok || !b.ok || !s.ok) throw new Error("dựng dữ liệu lỗi");
  [bankA, bankB, schoolId] = [a.id, b.id, s.id];
  guideOf[bankA] = await firstGuideId(bankA);
  guideOf[bankB] = await firstGuideId(bankB);
  staff = (await loadSessionUser(staff.id))!;
});
afterAll(cleanTestUsers);

const find = async (actor: SessionUser, name: string, month = MONTH) =>
  (await listCodes(actor, { month, q: TEST_NAME + name, bankId: "", hideStopped: false, page: 1 }))
    .rows[0];

describe("kho mã giới thiệu", () => {
  test("mã mới: số lượt tháng lấy monthly_quota, chưa dùng lượt nào, còn chỗ", async () => {
    const r = await createCode(manager, codeForm(bankA, "A1"));
    if (!r.ok) throw new Error(r.message);
    const row = await find(manager, "A1");
    expect(row).toMatchObject({
      quota: 200,
      used: 0,
      passed: 0,
      holding: 0,
      failed: 0,
      status: "open",
    });
    expect(row.schools.map((x) => x.id)).toEqual([schoolId]);
  });

  test("tên hiển thị trùng trong cùng ngân hàng bị từ chối", async () => {
    expect(await createCode(manager, codeForm(bankA, "A1"))).toMatchObject({
      ok: false,
      field: "displayName",
    });
  });

  test("thiếu ảnh QR thì form báo lỗi dù có mã text", () => {
    expect(
      CodeForm.safeParse({
        bankId: bankA,
        guideId: guideOf[bankA],
        displayName: "x",
        code: "ND",
        qrKey: null,
        openUrl: TEST_OPEN_URL,
        monthlyQuota: "1",
        priority: "0",
        schoolIds: [],
      }).success,
    ).toBe(false);
  });

  test("người chuyển quà: mã mới là Ngân hàng tự chuyển, form từ chối Công ty chuyển", async () => {
    const r = await createCode(manager, codeForm(bankA, "Payer"));
    if (!r.ok) throw new Error(r.message);
    expect((await find(manager, "Payer")).giftPayer).toBe("bank");
    const company = CodeForm.safeParse(codeInput(bankA, "Payer", { giftPayer: "company" }));
    expect(company.error?.issues.map((i) => i.path[0])).toEqual(["giftPayer"]);
  });

  test("mã của ngân hàng và của ví đều phải có link trong QR", async () => {
    const missing = {
      ok: false,
      message: "Nhập link mở tài khoản trong QR",
      status: 400,
      field: "openUrl",
    } as const;
    const empty = codeForm(bankA, "Link", { openUrl: "" });
    expect(await createCode(manager, empty)).toEqual(missing);
    const r = await createCode(manager, codeForm(bankA, "Link"));
    if (!r.ok) throw new Error(r.message);
    expect(await updateCode(manager, r.id, empty)).toEqual(missing);
    expect((await find(manager, "Link")).openUrl).toBe(TEST_OPEN_URL);
    await db.update(banks).set({ kind: "wallet" }).where(eq(banks.id, bankA));
    try {
      expect(await updateCode(manager, r.id, empty)).toEqual(missing);
      expect(await createCode(manager, codeForm(bankA, "Link ví", { openUrl: "" }))).toEqual(
        missing,
      );
    } finally {
      await db.update(banks).set({ kind: "bank" }).where(eq(banks.id, bankA));
    }
  });

  test("sửa số lượt đổi tháng đang chạy, tháng đã qua giữ nguyên", async () => {
    const r = await createCode(manager, codeForm(bankA, "A2"));
    if (!r.ok) throw new Error(r.message);
    await db.insert(referralCodeMonths).values([
      { referralCodeId: r.id, yearMonth: "2026-01", quota: 50 },
      { referralCodeId: r.id, yearMonth: MONTH, quota: 200 },
    ]);
    expect(
      (await updateCode(manager, r.id, codeForm(bankA, "A2", { monthlyQuota: "300" }))).ok,
    ).toBe(true);
    expect((await find(manager, "A2", MONTH)).quota).toBe(300);
    expect((await find(manager, "A2", "2026-01")).quota).toBe(50);
  });

  test("đếm hoàn thành, đang giữ, không đạt theo trạng thái; dùng hết lượt thì hết chỗ", async () => {
    const r = await createCode(manager, codeForm(bankA, "A3", { monthlyQuota: "4" }));
    if (!r.ok) throw new Error(r.message);
    const statuses = ["passed", "pending", "selected", "failed"] as const;
    for (const [i, status] of statuses.entries()) {
      const [c] = await db
        .insert(customers)
        .values({
          schoolId,
          fullName: "HS",
          nameSearch: "hs",
          className: "11A1",
          phone: `09100000${10 + i}`,
          tokenHash: `zz-code-${r.id}-${i}`,
        })
        .returning({ id: customers.id });
      await db.insert(customerBanks).values({
        customerId: c.id,
        bankId: bankA,
        slot: 1,
        referralCodeId: r.id,
        referralCode: "ND-A3",
        guideId: guideOf[bankA],
        yearMonth: MONTH,
        status,
      });
    }
    expect(await find(manager, "A3")).toMatchObject({
      quota: 4,
      used: 4,
      passed: 1,
      holding: 2,
      failed: 1,
      status: "full",
    });
    expect((await find(manager, "A3", "2026-01")).used).toBe(0);
  });

  test("ngừng mã thì trạng thái Đã ngừng, ẩn khi lọc ẩn mã đã ngừng", async () => {
    const r = await createCode(manager, codeForm(bankA, "A4"));
    if (!r.ok) throw new Error(r.message);
    expect((await setCodeActive(manager, r.id, false)).ok).toBe(true);
    expect((await find(manager, "A4")).status).toBe("stopped");
    const hidden = await listCodes(manager, {
      month: MONTH,
      q: TEST_NAME + "A4",
      bankId: "",
      hideStopped: true,
      page: 1,
    });
    expect(hidden.total).toBe(0);
  });

  test("nhân viên chỉ thấy và tạo mã của ngân hàng mình quản", async () => {
    const b = await createCode(manager, codeForm(bankB, "B1"));
    if (!b.ok) throw new Error(b.message);
    const seen = await listCodes(staff, {
      month: MONTH,
      q: TEST_NAME,
      bankId: "",
      hideStopped: false,
      page: 1,
    });
    expect(seen.rows.every((x) => x.bankId === bankA)).toBe(true);
    expect(seen.rows.length).toBeGreaterThan(0);
    expect((await createCode(staff, codeForm(bankB, "B2"))).ok).toBe(false);
    expect((await updateCode(staff, b.id, codeForm(bankB, "B1"))).ok).toBe(false);
  });
});

describe("hướng dẫn của mã", () => {
  const slot = { name: "Ảnh", sampleKey: null, checkName: false, checkCode: false };
  // Thêm hướng dẫn "Nhập mã trong app" cho ngân hàng A, trả id của nó.
  async function secondGuide(): Promise<string> {
    const { guides } = (await getGuides(bankA))!;
    const found = guides.find((g) => g.name === "Nhập mã trong app");
    if (found) return found.id;
    const r = await saveGuides(
      manager,
      bankA,
      GuideForm.parse({
        guides: [
          ...guides.map((g) => ({
            id: g.id,
            name: g.name,
            slots: g.slots.length ? g.slots : [slot],
            seenSlotIds: g.slots.map((s) => s.id),
          })),
          { name: "Nhập mã trong app", slots: [slot], seenSlotIds: [] },
        ],
        seenGuideIds: guides.map((g) => g.id),
      }),
    );
    if (!r.ok) throw new Error(r.message);
    return (await getGuides(bankA))!.guides.find((g) => g.name === "Nhập mã trong app")!.id;
  }

  test("mã chọn hướng dẫn của ngân hàng khác, hướng dẫn không có hoặc đã xoá thì báo ở ô Hướng dẫn", async () => {
    const bad = {
      ok: false as const,
      status: 400 as const,
      field: "guideId",
      message: "Không tìm thấy hướng dẫn.",
    };
    expect(await createCode(manager, codeForm(bankA, "G1", { guideId: guideOf[bankB] }))).toEqual(
      bad,
    );
    expect(
      await createCode(
        manager,
        codeForm(bankA, "G1", { guideId: "00000000-0000-4000-8000-00000000c0de" }),
      ),
    ).toEqual(bad);
    const [gone] = await db
      .insert(bankGuides)
      .values({ bankId: bankA, name: "Đã xoá", removedAt: new Date() })
      .returning({ id: bankGuides.id });
    expect(await createCode(manager, codeForm(bankA, "G1", { guideId: gone.id }))).toEqual(bad);
    const r = await createCode(manager, codeForm(bankA, "G1"));
    if (!r.ok) throw new Error(r.message);
    expect(await updateCode(manager, r.id, codeForm(bankA, "G1", { guideId: gone.id }))).toEqual(
      bad,
    );
    expect((await find(manager, "G1")).guideId).toBe(guideOf[bankA]);
  });

  test("đổi hướng dẫn của mã: dòng chưa nộp ảnh theo hướng dẫn mới; dòng đã có ảnh, dòng đã gửi giữ hướng dẫn cũ", async () => {
    const next = await secondGuide();
    const r = await createCode(manager, codeForm(bankA, "G2"));
    if (!r.ok) throw new Error(r.message);
    const rows: string[] = [];
    for (const [i, status] of (["selected", "selected", "pending"] as const).entries()) {
      const [c] = await db
        .insert(customers)
        .values({
          schoolId,
          fullName: "HS",
          nameSearch: "hs",
          className: "11A1",
          phone: `09100001${10 + i}`,
          tokenHash: `zz-guide-${r.id}-${i}`,
        })
        .returning({ id: customers.id });
      const [cb] = await db
        .insert(customerBanks)
        .values({
          customerId: c.id,
          bankId: bankA,
          slot: 1,
          referralCodeId: r.id,
          referralCode: "ND-G2",
          guideId: guideOf[bankA],
          yearMonth: MONTH,
          status,
        })
        .returning({ id: customerBanks.id });
      rows.push(cb.id);
    }
    const [oldSlot] = (await getGuides(bankA))!.guides.find((g) => g.id === guideOf[bankA])!.slots;
    await db.insert(proofPhotos).values({
      customerBankId: rows[1],
      slotId: oldSlot.id,
      s3Key: `proofs/2026-12-08/${r.id}.webp`,
    });
    expect((await updateCode(manager, r.id, codeForm(bankA, "G2", { guideId: next }))).ok).toBe(
      true,
    );
    expect((await find(manager, "G2")).guideId).toBe(next);
    const guideNow = async (id: string) =>
      (
        await db
          .select({ guideId: customerBanks.guideId })
          .from(customerBanks)
          .where(eq(customerBanks.id, id))
      )[0].guideId;
    expect([await guideNow(rows[0]), await guideNow(rows[1]), await guideNow(rows[2])]).toEqual([
      next,
      guideOf[bankA],
      guideOf[bankA],
    ]);
  });

  test("hướng dẫn còn mã chọn thì không xoá được; hết mã thì xoá được", async () => {
    const next = await secondGuide();
    const r = await createCode(manager, codeForm(bankA, "G3", { guideId: next }));
    if (!r.ok) throw new Error(r.message);
    const save = async () => {
      const { guides } = (await getGuides(bankA))!;
      const keep = guides.filter((g) => g.id !== next);
      return saveGuides(
        manager,
        bankA,
        GuideForm.parse({
          guides: keep.map((g) => ({
            id: g.id,
            name: g.name,
            slots: g.slots,
            seenSlotIds: g.slots.map((s) => s.id),
          })),
          seenGuideIds: guides.map((g) => g.id),
        }),
      );
    };
    expect(await save()).toEqual({
      ok: false,
      status: 409,
      field: "guides",
      message: "Hướng dẫn còn mã giới thiệu đang chọn.",
    });
    const counted = (await getGuides(bankA))!.guides.find((g) => g.id === next)!.codeCount;
    expect(counted).toBeGreaterThan(0);
    for (const name of ["G2", "G3"]) {
      const code = await find(manager, name);
      expect(
        (await updateCode(manager, code.id, codeForm(bankA, name, { guideId: guideOf[bankA] }))).ok,
      ).toBe(true);
    }
    expect(await save()).toEqual({ ok: true });
    const [row] = await db.select().from(bankGuides).where(eq(bankGuides.id, next));
    expect(row.removedAt).not.toBeNull();
    expect((await getGuides(bankA))!.guides.map((g) => g.id)).toEqual([guideOf[bankA]]);
  });
});

describe("Mã DAO SALE của VPBank", () => {
  let vpa: string;
  beforeAll(async () => {
    const [seeded] = await db.select({ id: banks.id }).from(banks).where(eq(banks.code, "VPA"));
    if (seeded) vpa = seeded.id;
    else {
      const r = await createBank(
        manager,
        BankForm.parse({
          code: "VPA",
          name: TEST_NAME + "VPBank",
          shortName: "ZZ gọn",
          sortOrder: "1",
          managerIds: [],
        }),
      );
      if (!r.ok) throw new Error(r.message);
      vpa = r.id;
    }
    guideOf[vpa] = await firstGuideId(vpa);
  });

  test("lưu, sửa, bỏ trống; kho mã trả về số đang lưu", async () => {
    const r = await createCode(manager, codeForm(vpa, "DAO", { code: "MINHAP", daoSale: "12345" }));
    if (!r.ok) throw new Error(r.message);
    expect(await find(manager, "DAO")).toMatchObject({ code: "MINHAP", daoSale: "12345" });
    await updateCode(manager, r.id, codeForm(vpa, "DAO", { code: "MINHAP", daoSale: "12346" }));
    expect((await find(manager, "DAO")).daoSale).toBe("12346");
    await updateCode(manager, r.id, codeForm(vpa, "DAO", { code: "MINHAP", daoSale: "" }));
    expect((await find(manager, "DAO")).daoSale).toBeNull();
  });

  test("ô tìm của kho mã nhận Mã DAO SALE", async () => {
    const r = await createCode(manager, codeForm(vpa, "DAOTIM", { daoSale: "9977551" }));
    if (!r.ok) throw new Error(r.message);
    const { rows } = await listCodes(manager, {
      month: MONTH,
      q: "9977551",
      bankId: "",
      hideStopped: false,
      page: 1,
    });
    expect(rows.map((x) => x.id)).toEqual([r.id]);
  });

  test("ngân hàng khác gửi kèm Mã DAO SALE thì không lưu", async () => {
    const r = await createCode(manager, codeForm(bankA, "KHONGDAO", { daoSale: "12345" }));
    if (!r.ok) throw new Error(r.message);
    expect((await find(manager, "KHONGDAO")).daoSale).toBeNull();
    await updateCode(manager, r.id, codeForm(bankA, "KHONGDAO", { daoSale: "12345" }));
    expect((await find(manager, "KHONGDAO")).daoSale).toBeNull();
  });
});
