import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { Client } from "pg";
import {
  FAKE_WEBP,
  TEST_NAME,
  cleanTestUsers,
  firstGuideId,
  fakeStore,
  makeActor,
  TEST_OPEN_URL,
  TEST_QR_KEY,
} from "./helpers";
import { db } from "../../src/server/db/client";
import {
  auditLog,
  bankPhotoSlots,
  customerBanks,
  customers,
  photoChecks,
  referralCodes,
  vouchers,
} from "../../src/server/db/schema";
import { createBank, getGuides, saveGuides } from "../../src/server/banks";
import { createSchool } from "../../src/server/schools";
import { createCode } from "../../src/server/referralCodes";
import {
  createCustomer,
  reserveBanks,
  studentState,
  type Customer,
} from "../../src/server/customers";
import { cancelBanks, uploadPhoto } from "../../src/server/customerPhotos";
import { BankForm, GuideForm } from "../../src/lib/bankForm";
import { CodeForm } from "../../src/lib/codeForm";
import { CustomerForm } from "../../src/lib/customerForm";
import { STUDY_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import type { SessionUser } from "../../src/lib/types";

const MONTH = "2026-11";
let manager: SessionUser;
let schoolId: string;
let phoneSeq = 400;
const bank: Record<string, string> = {};
const guide: Record<string, string> = {};
const slot: Record<string, string> = {};

async function student(bankIds = [bank.A, bank.B]): Promise<Customer> {
  phoneSeq += 1;
  const r = await createCustomer(
    CustomerForm.parse({
      schoolId,
      fullName: "Học Sinh Gửi",
      className: "11A3",
      phone: `0987000${phoneSeq}`,
      dob: "2000-01-01",
      consent: true,
    }),
    null,
  );
  if (!r.ok) throw new Error(r.message);
  const fresh = async () => (await db.select().from(customers).where(eq(customers.id, r.id)))[0];
  const res = await reserveBanks(await fresh(), bankIds, MONTH);
  if (!res.ok) throw new Error(res.message);
  return fresh();
}

const rowOf = async (c: Customer, bankKey: string) =>
  (
    await db
      .select()
      .from(customerBanks)
      .where(and(eq(customerBanks.customerId, c.id), eq(customerBanks.bankId, bank[bankKey])))
  )[0];

async function put(c: Customer, bankKey: string, slotKey: string, fake = fakeStore()) {
  const cb = await rowOf(c, bankKey);
  const r = await uploadPhoto(
    c,
    { customerBankId: cb.id, slotId: slot[slotKey] },
    FAKE_WEBP,
    fake.store,
  );
  if (!r.ok) throw new Error(r.message);
}

beforeAll(async () => {
  await cleanTestUsers();
  manager = await makeActor("submit_manager", "manager");
  const s = await createSchool(
    manager,
    SchoolForm.parse({
      name: TEST_NAME + "THPT Gửi",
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
  for (const [i, k] of ["A", "B"].entries()) {
    const b = await createBank(
      manager,
      BankForm.parse({
        code: "ZZSU" + k,
        name: TEST_NAME + "Gửi " + k,
        shortName: "ZZ gọn",
        sortOrder: String(i),
        managerIds: [],
      }),
    );
    if (!b.ok) throw new Error(b.message);
    bank[k] = b.id;
    const c = await createCode(
      manager,
      CodeForm.parse({
        bankId: b.id,
        guideId: (guide[k] = await firstGuideId(b.id)),
        displayName: TEST_NAME + "Gửi " + k,
        code: "SU-" + k,
        qrKey: TEST_QR_KEY,
        openUrl: TEST_OPEN_URL,
        monthlyQuota: "100",
        priority: "0",
        schoolIds: [schoolId],
      }),
    );
    if (!c.ok) throw new Error(c.message);
  }
  const rows = await db
    .insert(bankPhotoSlots)
    .values([
      { bankId: bank.A, guideId: guide.A, name: "A kiểm tên", sortOrder: 0, checkName: true },
      { bankId: bank.A, guideId: guide.A, name: "A không kiểm", sortOrder: 1 },
      { bankId: bank.A, guideId: guide.A, name: "A đã bỏ", sortOrder: 2, removedAt: new Date() },
      { bankId: bank.B, guideId: guide.B, name: "B không kiểm", sortOrder: 0 },
    ])
    .returning({ id: bankPhotoSlots.id });
  [slot.A1, slot.A2, slot.Agone, slot.B1] = rows.map((r) => r.id);
});
afterAll(cleanTestUsers);

const statusOf = async (c: Customer) =>
  (await db.select({ s: customers.status }).from(customers).where(eq(customers.id, c.id)))[0].s;

describe("Ảnh cuối lưu xong là gửi kiểm tra (chốt 2026-12-11)", () => {
  test("ngân hàng còn khung chưa có ảnh: vẫn đang làm, hồ sơ chưa gửi", async () => {
    const c = await student();
    await put(c, "A", "A1");
    expect([(await rowOf(c, "A")).status, (await rowOf(c, "B")).status]).toEqual([
      "selected",
      "selected",
    ]);
    expect(await statusOf(c)).toBe("banks_selected");
    expect((await db.select().from(customers).where(eq(customers.id, c.id)))[0].submittedAt).toBe(
      null,
    );
  });

  test("ảnh cuối của ngân hàng lưu xong: ngân hàng sang pending có giờ gửi, hồ sơ sang pending_review, xếp lượt kiểm ảnh cho ngân hàng có khung bật kiểm; khung đã bỏ không tính; ngân hàng kia vẫn đang làm", async () => {
    const c = await student();
    await put(c, "A", "A1");
    await put(c, "A", "A2");
    const a = await rowOf(c, "A");
    expect([a.status, (await rowOf(c, "B")).status]).toEqual(["pending", "selected"]);
    expect(a.submittedAt).toBeInstanceOf(Date);
    expect(await statusOf(c)).toBe("pending_review");
    const [first] = await db.select().from(customers).where(eq(customers.id, c.id));
    expect(first.submittedAt).toBeInstanceOf(Date);
    // Ngân hàng B còn đang làm: hướng dẫn và mã giới thiệu vẫn hiện, chưa có ngân hàng mở thêm.
    const state = await studentState(first, MONTH, fakeStore().store);
    expect(state.banks.map((x) => [x.status, x.slots.length, x.referralCode !== ""])).toEqual([
      ["pending", 2, false],
      ["selected", 1, true],
    ]);
    expect(state.eligibleBanks).toEqual([]);
    expect(state.bankTotal).toBe(2);
    await put(first, "B", "B1");
    const rows = await db
      .select()
      .from(customerBanks)
      .where(eq(customerBanks.customerId, c.id))
      .orderBy(customerBanks.slot);
    expect(rows.map((r) => r.status)).toEqual(["pending", "pending"]);
    // Giờ gửi của hồ sơ là lần đầu có ngân hàng đủ ảnh.
    expect(
      (await db.select().from(customers).where(eq(customers.id, c.id)))[0].submittedAt,
    ).toEqual(first.submittedAt);
    const checks = await db
      .select()
      .from(photoChecks)
      .where(
        inArray(
          photoChecks.customerBankId,
          rows.map((r) => r.id),
        ),
      );
    expect(checks.map((x) => [x.customerBankId, x.status])).toEqual([[a.id, "pending"]]);
    expect(await cancelBanks(first, fakeStore().store)).toMatchObject({ ok: false, status: 409 });
  });

  test("sau khi đủ ảnh vẫn đổi được ảnh của ngân hàng Chờ kiểm tra: ngân hàng giữ pending và giờ gửi, ảnh mới được kiểm lại", async () => {
    const c = await student();
    await put(c, "A", "A1");
    await put(c, "A", "A2");
    const before = await rowOf(c, "A");
    const [locked] = await db.select().from(customers).where(eq(customers.id, c.id));
    await db.delete(photoChecks).where(eq(photoChecks.customerBankId, before.id));
    await put(locked, "A", "A1");
    const after = await rowOf(c, "A");
    expect([after.status, after.submittedAt]).toEqual(["pending", before.submittedAt]);
    expect(
      (await db.select().from(photoChecks).where(eq(photoChecks.customerBankId, before.id))).length,
    ).toBe(1);
  });

  test("không mở thêm: bỏ ngân hàng chưa gửi, giữ ngân hàng đã gửi, trả lượt; gửi hết rồi thì giữ chỗ thêm được ngân hàng còn lại", async () => {
    const c = await student();
    await put(c, "A", "A1");
    await put(c, "A", "A2");
    await put(c, "B", "B1");
    await db
      .update(customerBanks)
      .set({ status: "selected", submittedAt: null })
      .where(eq(customerBanks.id, (await rowOf(c, "B")).id));
    const fake = fakeStore();
    expect(await cancelBanks(c, fake.store)).toEqual({ ok: true });
    const rows = await db.select().from(customerBanks).where(eq(customerBanks.customerId, c.id));
    expect(rows.map((r) => [r.bankId, r.status])).toEqual([[bank.A, "pending"]]);
    expect(await statusOf(c)).toBe("pending_review");
    const [after] = await db.select().from(customers).where(eq(customers.id, c.id));
    // Đã gửi hết ngân hàng đã chọn: ngân hàng B còn lượt hiện lại để mở thêm, A thì không.
    const state = await studentState(after, MONTH, fake.store);
    expect(state.eligibleBanks.map((x) => x.id)).toEqual([bank.B]);
    expect(state.bankTotal).toBe(2);
    expect(await reserveBanks(after, [bank.A], MONTH)).toMatchObject({ ok: false, status: 409 });
    expect(await reserveBanks(after, [bank.B], MONTH)).toEqual({ ok: true });
    const again = await db
      .select()
      .from(customerBanks)
      .where(eq(customerBanks.customerId, c.id))
      .orderBy(customerBanks.slot);
    // Giữ chỗ sau khi đã gửi là mở thêm từ màn Kết quả: dòng mới mang dấu added, dòng chọn ở bước 2 ban đầu thì không.
    expect(again.map((r) => [r.bankId, r.slot, r.status, r.added])).toEqual([
      [bank.A, 1, "pending", false],
      [bank.B, 2, "selected", true],
    ]);
    expect(await statusOf(c)).toBe("pending_review");
    const [latest] = await db.select().from(customers).where(eq(customers.id, c.id));
    expect(
      (await studentState(latest, MONTH, fake.store)).banks.map((b) => [b.bankId, b.added]),
    ).toEqual([
      [bank.A, false],
      [bank.B, true],
    ]);
  });
});

describe("Màn kết quả", () => {
  test("chờ kiểm tra: trạng thái từng ngân hàng, thời điểm gửi, SĐT phụ huynh của hồ sơ, chưa có voucher", async () => {
    const c = await student();
    await put(c, "A", "A1");
    await put(c, "A", "A2");
    await put(c, "B", "B1");
    const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
    const state = await studentState(row, MONTH, fakeStore().store);
    expect(state.banks.map((b) => [b.slot, b.status, b.steps, b.slots.length])).toEqual([
      [1, "pending", null, 2],
      [2, "pending", null, 1],
    ]);
    // Giờ gửi muộn nhất của các ngân hàng đang chờ: B đủ ảnh sau A.
    expect(state.pendingSince).toBe((await rowOf(c, "B")).submittedAt!.toISOString());
    expect(state.phone).toBe(row.phone);
    expect(state.vouchers).toEqual([]);
  });

  test("có voucher: trả mã, câu nhắn tới Zalo OA; kiểm xong hết thì không còn giờ gửi đang chờ", async () => {
    const c = await student();
    await put(c, "A", "A1");
    await put(c, "A", "A2");
    await put(c, "B", "B1");
    const reviewedAt = new Date("2026-11-04T07:05:00Z");
    await db
      .update(customerBanks)
      .set({ status: "passed", reviewedAt })
      .where(eq(customerBanks.id, (await rowOf(c, "A")).id));
    await db
      .update(customerBanks)
      .set({ status: "failed", reviewedAt: new Date("2026-11-04T06:00:00Z") })
      .where(eq(customerBanks.id, (await rowOf(c, "B")).id));
    await db
      .update(customers)
      .set({ status: "reviewed", firstPassedAt: reviewedAt })
      .where(eq(customers.id, c.id));
    await db.insert(vouchers).values({
      code: `ZZTEST-${c.id.slice(0, 8)}`,
      customerId: c.id,
      customerBankId: (await rowOf(c, "A")).id,
      issuedAt: reviewedAt,
    });
    const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
    const state = await studentState(row, MONTH, fakeStore().store);
    expect(state.banks.map((b) => b.status)).toEqual(["passed", "failed"]);
    expect(state.vouchers).toEqual([
      expect.objectContaining({
        bankId: (await rowOf(c, "A")).bankId,
        state: "issued",
        zalo: { phone: expect.any(String) },
        certificate: null,
      }),
    ]);
    expect(JSON.stringify(state)).not.toContain(`ZZTEST-${c.id.slice(0, 8)}`);
    expect(state.pendingSince).toBeNull();
  });
});

// Đặt cuối file: ngân hàng C tạo ở đây hiện trong danh sách mở thêm của các hồ sơ tạo sau.
describe("Nhân viên bỏ khung ảnh học sinh còn thiếu (chốt 2026-12-11)", () => {
  test("lưu hướng dẫn: ngân hàng đã đủ ảnh theo bộ khung mới sang Chờ kiểm tra và xếp lượt kiểm ảnh, ghi vào audit; ngân hàng còn thiếu ảnh vẫn đang làm", async () => {
    const b = await createBank(
      manager,
      BankForm.parse({
        code: "ZZSUC",
        name: TEST_NAME + "Gửi C",
        shortName: "ZZ gọn",
        sortOrder: "2",
        managerIds: [],
      }),
    );
    if (!b.ok) throw new Error(b.message);
    bank.C = b.id;
    guide.C = await firstGuideId(b.id);
    const code = await createCode(
      manager,
      CodeForm.parse({
        bankId: b.id,
        guideId: guide.C,
        displayName: TEST_NAME + "Gửi C",
        code: "SU-C",
        qrKey: TEST_QR_KEY,
        openUrl: TEST_OPEN_URL,
        monthlyQuota: "100",
        priority: "0",
        schoolIds: [schoolId],
      }),
    );
    if (!code.ok) throw new Error(code.message);
    const rows = await db
      .insert(bankPhotoSlots)
      .values([
        { bankId: b.id, guideId: guide.C, name: "C kiểm tên", sortOrder: 0, checkName: true },
        { bankId: b.id, guideId: guide.C, name: "C sẽ bỏ", sortOrder: 1 },
      ])
      .returning({ id: bankPhotoSlots.id });
    [slot.C1, slot.C2] = rows.map((r) => r.id);
    const done = await student([bank.C]);
    const empty = await student([bank.C]);
    await put(done, "C", "C1");
    expect([(await rowOf(done, "C")).status, await statusOf(done)]).toEqual([
      "selected",
      "banks_selected",
    ]);

    const r = await saveGuides(
      manager,
      bank.C,
      GuideForm.parse({
        seenGuideIds: (await getGuides(bank.C))!.guides.map((g) => g.id),
        guides: [
          {
            id: guide.C,
            name: "Không nhập mã",
            seenSlotIds: [slot.C1, slot.C2],
            slots: [
              {
                id: slot.C1,
                name: "C kiểm tên",
                sampleKey: null,
                checkName: true,
                checkCode: false,
              },
            ],
          },
        ],
      }),
    );
    expect(r).toEqual({ ok: true });
    const doneRow = await rowOf(done, "C");
    expect(doneRow.status).toBe("pending");
    expect(doneRow.submittedAt).toBeInstanceOf(Date);
    expect(await statusOf(done)).toBe("pending_review");
    const [doneCustomer] = await db.select().from(customers).where(eq(customers.id, done.id));
    expect(doneCustomer.submittedAt).toBeInstanceOf(Date);
    expect(
      (await db.select().from(photoChecks).where(eq(photoChecks.customerBankId, doneRow.id)))
        .length,
    ).toBe(1);
    expect([(await rowOf(empty, "C")).status, await statusOf(empty)]).toEqual([
      "selected",
      "banks_selected",
    ]);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "save_bank_guides"), eq(auditLog.targetId, bank.C)));
    expect((audit.detail as { submitted: string[] }).submitted).toEqual([doneRow.id]);
  });

  test("lần lưu đang chờ khoá hồ sơ không chặn học sinh khác chọn ngân hàng đó", async () => {
    const [extra] = await db
      .insert(bankPhotoSlots)
      .values({ bankId: bank.C, guideId: guide.C, name: "C sẽ bỏ lần 2", sortOrder: 1 })
      .returning({ id: bankPhotoSlots.id });
    const z = await student([bank.C]);
    const y = await createCustomer(
      CustomerForm.parse({
        schoolId,
        fullName: "Học Sinh Chọn Sau",
        className: "",
        phone: "0987000999",
        dob: "2000-01-01",
        consent: true,
      }),
      null,
    );
    if (!y.ok) throw new Error(y.message);
    const [code] = await db.select().from(referralCodes).where(eq(referralCodes.bankId, bank.C));
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    const chooser = new Client({ connectionString: process.env.DATABASE_URL });
    await Promise.all([holder.connect(), chooser.connect()]);
    try {
      await holder.query("begin");
      await holder.query("select id from customers where id = $1 for update", [z.id]);
      const g = (await getGuides(bank.C))!.guides[0];
      const saving = saveGuides(
        manager,
        bank.C,
        GuideForm.parse({
          seenGuideIds: [g.id],
          guides: [
            {
              id: g.id,
              name: g.name,
              seenSlotIds: g.slots.map((x) => x.id),
              slots: g.slots.filter((x) => x.id !== extra.id),
            },
          ],
        }),
      );
      for (let i = 0; i < 50; i++) {
        const { rows } = await chooser.query(
          "select count(*)::int n from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()",
        );
        if (rows[0].n > 0) break;
        await Bun.sleep(100);
      }
      // Chọn ngân hàng thêm dòng có khoá ngoại tới hướng dẫn: lần lưu đang giữ hướng dẫn mà chặn bước này thì ba thao tác có thể khoá vòng nhau.
      await chooser.query("begin");
      await chooser.query("set local lock_timeout = '2s'");
      await chooser.query(
        "insert into customer_banks (customer_id, bank_id, slot, referral_code_id, referral_code, guide_id, year_month) values ($1, $2, 1, $3, $4, $5, $6)",
        [y.id, bank.C, code.id, code.code, guide.C, MONTH],
      );
      await chooser.query("rollback");
      await holder.query("commit");
      expect(await saving).toEqual({ ok: true });
    } finally {
      await holder.query("rollback").catch(() => {});
      await chooser.query("rollback").catch(() => {});
      await Promise.all([holder.end(), chooser.end()]);
    }
  }, 20000);
});
