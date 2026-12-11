import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, isNull } from "drizzle-orm";
import {
  FAKE_WEBP,
  TEST_NAME,
  cleanTestUsers,
  firstGuideId,
  fakeStore,
  makeActor,
  TEST_QR_KEY,
} from "./helpers";
import { db } from "../../src/server/db/client";
import {
  bankGuides,
  bankPhotoSlots,
  customerBanks,
  customers,
  photoChecks,
  proofPhotos,
} from "../../src/server/db/schema";
import { createBank } from "../../src/server/banks";
import { createSchool } from "../../src/server/schools";
import { createCode, updateCode } from "../../src/server/referralCodes";
import {
  createCustomer,
  reserveBanks,
  studentState,
  submitForReview,
  type Customer,
} from "../../src/server/customers";
import { cancelBanks, uploadPhoto } from "../../src/server/customerPhotos";
import { getCustomerDetail } from "../../src/server/customerDetail";
import { replacePhoto, reviewCustomerBank } from "../../src/server/review";
import { BankForm } from "../../src/lib/bankForm";
import { CodeForm } from "../../src/lib/codeForm";
import { CustomerForm } from "../../src/lib/customerForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import { isImageKey } from "../../src/lib/imageKey";
import type { SessionUser } from "../../src/lib/types";

const MONTH = "2026-11";
let manager: SessionUser;
let staff: SessionUser;
let schoolId: string;
let phoneSeq = 300;
const bank: Record<string, string> = {};
const guide: Record<string, string> = {};
const code: Record<string, string> = {};
const slot: Record<string, string> = {};

async function student(): Promise<Customer> {
  phoneSeq += 1;
  const r = await createCustomer(
    CustomerForm.parse({
      schoolId,
      fullName: "Học Sinh Ảnh",
      className: "10A1",
      phone: `0910000${phoneSeq}`,
      dob: "2000-01-01",
      consent: true,
    }),
    null,
  );
  if (!r.ok) throw new Error(r.message);
  const [row] = await db.select().from(customers).where(eq(customers.id, r.id));
  const res = await reserveBanks(row, [bank.A, bank.B], MONTH);
  if (!res.ok) throw new Error(res.message);
  return (await db.select().from(customers).where(eq(customers.id, r.id)))[0];
}

const rowOf = async (c: Customer, bankKey: string) =>
  (
    await db
      .select()
      .from(customerBanks)
      .where(and(eq(customerBanks.customerId, c.id), eq(customerBanks.bankId, bank[bankKey])))
  )[0];

async function upload(
  c: Customer,
  bankKey: string,
  slotKey: string,
  fake: ReturnType<typeof fakeStore>,
  bytes = FAKE_WEBP,
) {
  const cb = await rowOf(c, bankKey);
  const result = await uploadPhoto(
    c,
    { customerBankId: cb.id, slotId: slot[slotKey] },
    bytes,
    fake.store,
  );
  const [row] = await db
    .select()
    .from(proofPhotos)
    .where(
      and(
        eq(proofPhotos.customerBankId, cb.id),
        eq(proofPhotos.slotId, slot[slotKey]),
        isNull(proofPhotos.replacedAt),
      ),
    );
  return { cb, stored: row?.s3Key, result };
}

const pendingChecks = (customerBankId: string) =>
  db
    .select()
    .from(photoChecks)
    .where(and(eq(photoChecks.customerBankId, customerBankId), eq(photoChecks.status, "pending")));

// Học sinh đủ ảnh cả 2 ngân hàng rồi bấm Gửi kiểm tra: 2 dòng Chờ kiểm tra.
async function submitted() {
  const c = await student();
  const fake = fakeStore();
  await upload(c, "A", "A1", fake);
  await upload(c, "A", "A2", fake);
  await upload(c, "B", "B1", fake);
  expect(await submitForReview(c)).toEqual({ ok: true });
  const [fresh] = await db.select().from(customers).where(eq(customers.id, c.id));
  return { c: fresh, fake };
}

const activeRows = (customerBankId: string) =>
  db
    .select()
    .from(proofPhotos)
    .where(and(eq(proofPhotos.customerBankId, customerBankId), isNull(proofPhotos.replacedAt)));

beforeAll(async () => {
  await cleanTestUsers();
  manager = await makeActor("photo_manager", "manager");
  const s = await createSchool(
    manager,
    SchoolForm.parse({
      name: TEST_NAME + "THPT Ảnh",
      provinceCode: "80",
      wardCode: "25585",
      contactName: "A",
      contactPhone: "0903111222",
    }),
  );
  if (!s.ok) throw new Error(s.message);
  schoolId = s.id;
  for (const [i, k] of ["A", "B"].entries()) {
    const b = await createBank(
      manager,
      BankForm.parse({
        code: "ZZPH" + k,
        name: TEST_NAME + "Ảnh " + k,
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
        displayName: TEST_NAME + "Ảnh " + k,
        code: "PH-" + k,
        qrKey: TEST_QR_KEY,
        giftAmount: "30000",
        openUrl: "",
        monthlyQuota: "100",
        priority: "0",
        schoolIds: [schoolId],
      }),
    );
    if (!c.ok) throw new Error(c.message);
    code[k] = c.id;
  }
  const rows = await db
    .insert(bankPhotoSlots)
    .values([
      {
        bankId: bank.A,
        guideId: guide.A,
        name: "Ảnh màn hình chính",
        sortOrder: 0,
        checkName: true,
      },
      { bankId: bank.A, guideId: guide.A, name: "Ảnh chuyển khoản", sortOrder: 1 },
      {
        bankId: bank.A,
        guideId: guide.A,
        name: "Khung đã bỏ",
        sortOrder: 2,
        removedAt: new Date(),
      },
      { bankId: bank.B, guideId: guide.B, name: "Ảnh B", sortOrder: 0 },
    ])
    .returning({ id: bankPhotoSlots.id });
  [slot.A1, slot.A2, slot.Agone, slot.B1] = rows.map((r) => r.id);
  staff = await makeActor("photo_staff", "staff", [], [bank.A, bank.B]);
});
afterAll(cleanTestUsers);

describe("nộp ảnh", () => {
  test("ảnh nộp xong ghi một dòng với khoá và dung lượng của object đã ghi lên S3", async () => {
    const c = await student();
    const fake = fakeStore();
    const { cb, result } = await upload(
      c,
      "A",
      "A1",
      fake,
      new Uint8Array([...FAKE_WEBP, ...new Array(500).fill(1)]),
    );
    expect(result).toEqual({ ok: true });
    const rows = await db.select().from(proofPhotos).where(eq(proofPhotos.customerBankId, cb.id));
    expect(rows.map((r) => [r.slotId, r.sizeBytes, r.uploadedBy])).toEqual([[slot.A1, 1500, null]]);
    expect(isImageKey(rows[0].s3Key, "proofs")).toBe(true);
    expect([...fake.objects.keys()]).toEqual([rows[0].s3Key]);
  });

  test("khung của ngân hàng khác, khung đã bỏ, dòng của học sinh khác bị từ chối trước khi ghi S3", async () => {
    const [c, other] = [await student(), await student()];
    const fake = fakeStore();
    const cbA = (await rowOf(c, "A")).id;
    for (const [who, slotId] of [
      [c, slot.B1],
      [c, slot.Agone],
      [other, slot.A1],
    ] as const) {
      expect(
        await uploadPhoto(who, { customerBankId: cbA, slotId }, FAKE_WEBP, fake.store),
      ).toMatchObject({ ok: false, status: 404 });
    }
    expect(fake.puts()).toBe(0);
    expect(await activeRows(cbA)).toEqual([]);
  });

  test("ngân hàng Đạt hoặc Không đạt bị từ chối trước khi ghi S3, ảnh cũ giữ nguyên", async () => {
    const { c, fake } = await submitted();
    for (const [key, status] of [
      ["A", "passed"],
      ["B", "failed"],
    ] as const)
      await db
        .update(customerBanks)
        .set({ status })
        .where(eq(customerBanks.id, (await rowOf(c, key)).id));
    const before = fake.puts();
    for (const [key, slotKey] of [
      ["A", "A1"],
      ["B", "B1"],
    ] as const)
      expect((await upload(c, key, slotKey, fake)).result).toMatchObject({
        ok: false,
        status: 409,
      });
    expect(fake.puts()).toBe(before);
    expect(fake.removed).toEqual([]);
  });

  test("file không phải ảnh bị từ chối, không ghi dòng", async () => {
    const c = await student();
    const fake = fakeStore();
    const { cb, result } = await upload(c, "A", "A1", fake, new TextEncoder().encode("<html>"));
    expect(result).toMatchObject({ ok: false, status: 400, field: "file" });
    expect(await activeRows(cb.id)).toEqual([]);
    expect(fake.objects.size).toBe(0);
  });

  test("hồ sơ bị gửi kiểm tra trong lúc ảnh đang ghi S3: ảnh mới thay ảnh cũ, xếp lượt kiểm ảnh mới", async () => {
    const c = await student();
    const fake = fakeStore();
    await upload(c, "A", "A2", fake);
    await upload(c, "B", "B1", fake);
    const old = await upload(c, "A", "A1", fake);
    const cb = await rowOf(c, "A");
    let queued = "";
    const store = {
      ...fake.store,
      put: async (bytes: Uint8Array) => {
        const r = await fake.store.put(bytes);
        expect(await submitForReview(c)).toEqual({ ok: true });
        [{ id: queued }] = await pendingChecks(cb.id);
        return r;
      },
    };
    expect(
      await uploadPhoto(c, { customerBankId: cb.id, slotId: slot.A1 }, FAKE_WEBP, store),
    ).toEqual({ ok: true });
    expect((await rowOf(c, "A")).status).toBe("pending");
    expect(fake.removed).toEqual([old.stored!]);
    const now = await pendingChecks(cb.id);
    expect(now.length).toBe(1);
    expect(now[0].id).not.toBe(queued);
  });

  test("ghi DB lỗi sau khi đã ghi S3 thì xoá object vừa ghi", async () => {
    const c = await student();
    const fake = fakeStore();
    const cb = await rowOf(c, "A");
    // Dung lượng vượt kiểu integer của cột size_bytes: câu insert lỗi thật ở Postgres.
    const store = {
      ...fake.store,
      put: async (bytes: Uint8Array) =>
        ({ ...(await fake.store.put(bytes)), size: 2 ** 31 }) as {
          ok: true;
          key: string;
          size: number;
        },
    };
    await expect(
      uploadPhoto(c, { customerBankId: cb.id, slotId: slot.A1 }, FAKE_WEBP, store),
    ).rejects.toThrow();
    expect(fake.puts()).toBe(1);
    expect(fake.objects.size).toBe(0);
    expect(await activeRows(cb.id)).toEqual([]);
  });

  test("chụp lại khung đó thì xoá dòng cũ và object cũ sau khi commit, giữ một ảnh cho khung", async () => {
    const c = await student();
    const fake = fakeStore();
    const first = await upload(c, "A", "A1", fake);
    const second = await upload(c, "A", "A1", fake, new Uint8Array([...FAKE_WEBP, 1, 2, 3]));
    expect(second.result.ok).toBe(true);
    const rows = await db
      .select()
      .from(proofPhotos)
      .where(eq(proofPhotos.customerBankId, first.cb.id));
    expect(rows.map((r) => [r.s3Key, r.sizeBytes])).toEqual([[second.stored, 1003]]);
    expect(fake.removed).toEqual([first.stored!]);
    expect([...fake.objects.keys()]).toEqual([second.stored]);
  });

  test("hai lần gửi cùng khung chạy song song thật: còn đúng một dòng, object của dòng đó còn, object kia bị xoá", async () => {
    const c = await student();
    const fake = fakeStore();
    const cb = await rowOf(c, "A");
    // Hai request cùng ghi xong S3 rồi mới vào transaction, nên cả hai cùng tranh khoá dòng hồ sơ.
    let arrived = 0;
    let open = () => {};
    const both = new Promise<void>((resolve) => (open = resolve));
    const store = {
      ...fake.store,
      put: async (bytes: Uint8Array) => {
        const r = await fake.store.put(bytes);
        if (++arrived === 2) open();
        await both;
        return r;
      },
    };
    const results = await Promise.all(
      [1, 2].map((n) =>
        uploadPhoto(
          c,
          { customerBankId: cb.id, slotId: slot.A1 },
          new Uint8Array([...FAKE_WEBP, n]),
          store,
        ),
      ),
    );
    expect(results).toEqual([{ ok: true }, { ok: true }]);
    const rows = await activeRows(cb.id);
    expect(rows.length).toBe(1);
    expect([...fake.objects.keys()]).toEqual([rows[0].s3Key]);
    expect(fake.removed.length).toBe(1);
  });

  test("hồ sơ hiện các khung chưa bỏ theo thứ tự, khung đã có ảnh kèm link xem", async () => {
    const c = await student();
    const fake = fakeStore();
    const { stored } = await upload(
      c,
      "A",
      "A2",
      fake,
      new Uint8Array([...FAKE_WEBP, ...new Array(240_000).fill(1)]),
    );
    const state = await studentState(c, MONTH, fake.store);
    expect(state.banks.map((b) => [b.slot, b.bankId, b.referralCode])).toEqual([
      [1, bank.A, "PH-A"],
      [2, bank.B, "PH-B"],
    ]);
    expect(state.banks[0].slots.map((s) => [s.id, s.photo?.sizeBytes ?? null])).toEqual([
      [slot.A1, null],
      [slot.A2, 241_000],
    ]);
    expect(state.banks[0].slots[1].photo?.url).toContain(stored!);
  });
});

describe("đổi ảnh khi ngân hàng Chờ kiểm tra", () => {
  test("ảnh mới thay ảnh cũ: xoá dòng cũ, xoá object cũ sau commit; ngân hàng vẫn Chờ kiểm tra, giữ giờ gửi", async () => {
    const { c, fake } = await submitted();
    const before = await rowOf(c, "A");
    const old = (await activeRows(before.id)).find((r) => r.slotId === slot.A1)!;
    const { result, stored } = await upload(c, "A", "A1", fake, new Uint8Array([...FAKE_WEBP, 7]));
    expect(result).toEqual({ ok: true });
    const rows = await db
      .select()
      .from(proofPhotos)
      .where(and(eq(proofPhotos.customerBankId, before.id), eq(proofPhotos.slotId, slot.A1)));
    expect(rows.map((r) => [r.s3Key, r.sizeBytes, r.uploadedBy, r.replacedAt])).toEqual([
      [stored, 1001, null, null],
    ]);
    expect(fake.removed).toEqual([old.s3Key]);
    expect(fake.objects.has(old.s3Key)).toBe(false);
    const after = await rowOf(c, "A");
    expect([after.status, after.submittedAt]).toEqual(["pending", before.submittedAt]);
  });

  test("khung có kiểm tên hoặc mã thì xếp lượt kiểm ảnh mới; khung không kiểm thì giữ lượt cũ", async () => {
    const { c, fake } = await submitted();
    const a = await rowOf(c, "A");
    const b = await rowOf(c, "B");
    const [queued] = await pendingChecks(a.id);
    expect(await pendingChecks(b.id)).toEqual([]);
    await upload(c, "A", "A2", fake);
    expect((await pendingChecks(a.id)).map((ch) => ch.id)).toEqual([queued.id]);
    await upload(c, "B", "B1", fake);
    expect(await pendingChecks(b.id)).toEqual([]);
    await upload(c, "A", "A1", fake);
    const now = await pendingChecks(a.id);
    expect(now.length).toBe(1);
    expect(now[0].id).not.toBe(queued.id);
  });

  test("ngân hàng chuyển Đạt trong lúc ảnh đang ghi S3: từ chối, xoá object vừa ghi, ảnh cũ còn", async () => {
    const { c, fake } = await submitted();
    const cb = await rowOf(c, "A");
    const kept = new Set(fake.objects.keys());
    const store = {
      ...fake.store,
      put: async (bytes: Uint8Array) => {
        const r = await fake.store.put(bytes);
        await db.update(customerBanks).set({ status: "passed" }).where(eq(customerBanks.id, cb.id));
        return r;
      },
    };
    expect(
      await uploadPhoto(c, { customerBankId: cb.id, slotId: slot.A1 }, FAKE_WEBP, store),
    ).toMatchObject({ ok: false, status: 409 });
    expect(new Set(fake.objects.keys())).toEqual(kept);
    expect((await activeRows(cb.id)).length).toBe(2);
  });

  test("web nhận khung và ảnh của ngân hàng Chờ kiểm tra, không nhận mã và các bước; ngân hàng Đạt không có khung", async () => {
    const { c, fake } = await submitted();
    await db
      .update(customerBanks)
      .set({ status: "passed" })
      .where(eq(customerBanks.id, (await rowOf(c, "B")).id));
    const [a, b] = (await studentState(c, MONTH, fake.store)).banks;
    expect([a.status, a.slots.map((s) => [s.id, Boolean(s.photo?.url)])]).toEqual([
      "pending",
      [
        [slot.A1, true],
        [slot.A2, true],
      ],
    ]);
    expect([a.referralCode, a.qrUrl, a.steps]).toEqual(["", null, null]);
    expect([b.status, b.slots]).toEqual(["passed", []]);
  });

  test("nhân viên bấm Đạt với bộ ảnh đã xem trước khi học sinh đổi ảnh: máy chủ từ chối", async () => {
    const { c, fake } = await submitted();
    const cb = await rowOf(c, "A");
    const seen = (await activeRows(cb.id)).map((r) => r.id);
    await upload(c, "A", "A1", fake, new Uint8Array([...FAKE_WEBP, 9]));
    expect(
      await reviewCustomerBank(
        staff,
        { customerBankId: cb.id, result: "passed", expected: "pending", photos: seen },
        null,
      ),
    ).toMatchObject({
      ok: false,
      status: 409,
      message: "Ảnh vừa được thay. Tải lại trang để xem ảnh mới.",
    });
    expect((await rowOf(c, "A")).status).toBe("pending");
  });

  test("trang quản lý ghi giờ học sinh đổi ảnh cho ảnh gửi sau giờ gửi kiểm tra; ảnh gửi trước và ảnh nhân viên thay thì không", async () => {
    const { c, fake } = await submitted();
    const cb = await rowOf(c, "A");
    await upload(c, "A", "A1", fake, new Uint8Array([...FAKE_WEBP, 5]));
    const [changed] = (await activeRows(cb.id)).filter((r) => r.slotId === slot.A1);
    expect(
      await replacePhoto(
        staff,
        { customerBankId: (await rowOf(c, "B")).id, slotId: slot.B1 },
        FAKE_WEBP,
        null,
        fake.store,
      ),
    ).toEqual({ ok: true });
    const detail = await getCustomerDetail(staff, c.id);
    const at = (bankId: string, slotId: string) =>
      detail!.banks.find((b) => b.bankId === bankId)!.slots.find((s) => s.id === slotId)!.photo!
        .studentChangedAt;
    expect(at(bank.A, slot.A1)).toEqual(changed.createdAt);
    expect(at(bank.A, slot.A2)).toBeNull();
    expect(at(bank.B, slot.B1)).toBeNull();
  });
});

describe("các bước hướng dẫn trên web học sinh", () => {
  const CLIP = "guides/2026-12-08/0b9f3f7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b.mp4";
  const URL = "https://x.onelink.me/A1/b2";
  const STEPS = {
    download: {
      title: "Tải app",
      description: "<p>Cài app.</p>",
      linkKind: "one",
      url: URL,
      appStoreUrl: "",
      googlePlayUrl: "",
    },
    code: { title: "Quét QR code", description: "", showCode: false },
    clip: { title: "Đăng ký", description: "", clipKey: CLIP, clipName: "dang-ky.mp4" },
  };

  test("bước 3 có 3 bước của hướng dẫn mà mã chọn, clip kèm link xem; hướng dẫn chưa nhập bước thì null; hộp thông tin ngân hàng ở bước 2 không có bước", async () => {
    await db.update(bankGuides).set({ steps: STEPS }).where(eq(bankGuides.id, guide.A));
    // Cột steps cho phép null: e2e seed tạo hướng dẫn không có bước.
    await db.update(bankGuides).set({ steps: null }).where(eq(bankGuides.id, guide.B));
    try {
      const c = await student();
      const state = await studentState(c, MONTH, fakeStore().store);
      const a = state.banks.find((b) => b.bankId === bank.A)!;
      expect(a.steps).toEqual({
        download: {
          title: "Tải app",
          description: "<p>Cài app.</p>",
          links: { kind: "one" as const, url: URL },
        },
        code: { title: "Quét QR code", description: "", showCode: false },
        clip: { title: "Đăng ký", description: "", clipUrl: `https://s3.test/${CLIP}?get` },
      });
      expect(state.banks.find((b) => b.bankId === bank.B)!.steps).toBeNull();
      phoneSeq += 1;
      const fresh = await createCustomer(
        CustomerForm.parse({
          schoolId,
          fullName: "Học Sinh Bước",
          className: "10A1",
          phone: `0910000${phoneSeq}`,
          dob: "2000-01-01",
          consent: true,
        }),
        null,
      );
      if (!fresh.ok) throw new Error(fresh.message);
      const [freshRow] = await db.select().from(customers).where(eq(customers.id, fresh.id));
      const info = (await studentState(freshRow, MONTH, fakeStore().store)).eligibleBanks;
      expect(info.find((b) => b.id === bank.A)).not.toHaveProperty("steps");
    } finally {
      await db.update(bankGuides).set({ steps: null }).where(eq(bankGuides.id, guide.A));
    }
  });

  test("hướng dẫn chưa có link tải app thì không có nút Tải app", async () => {
    const noLink = { ...STEPS, download: { ...STEPS.download, url: "" } };
    await db.update(bankGuides).set({ steps: noLink }).where(eq(bankGuides.id, guide.A));
    try {
      const state = await studentState(await student(), MONTH, fakeStore().store);
      expect(state.banks.find((b) => b.bankId === bank.A)!.steps!.download.links).toBeNull();
    } finally {
      await db.update(bankGuides).set({ steps: null }).where(eq(bankGuides.id, guide.A));
    }
  });

  test("mã đổi hướng dẫn: lần đọc sau thấy bước của hướng dẫn mới; dòng chưa có ảnh nộp theo khung mới, dòng đã có ảnh giữ khung cũ", async () => {
    const [g2] = await db
      .insert(bankGuides)
      .values({
        bankId: bank.A,
        name: TEST_NAME + "Không nhập mã",
        steps: {
          ...STEPS,
          code: { title: "Quét QR mở tài khoản", description: "", showCode: false },
        },
      })
      .returning({ id: bankGuides.id });
    const [s2] = await db
      .insert(bankPhotoSlots)
      .values({ bankId: bank.A, guideId: g2.id, name: "Ảnh huỷ liên kết thiết bị" })
      .returning({ id: bankPhotoSlots.id });
    slot.G2 = s2.id;
    const fake = fakeStore();
    const started = await student();
    expect((await upload(started, "A", "A1", fake)).result.ok).toBe(true);
    const fresh = await student();
    const moveTo = (guideId: string) =>
      updateCode(
        manager,
        code.A,
        CodeForm.parse({
          bankId: bank.A,
          guideId,
          displayName: TEST_NAME + "Ảnh A",
          code: "PH-A",
          qrKey: TEST_QR_KEY,
          giftAmount: "30000",
          openUrl: "",
          monthlyQuota: "100",
          priority: "0",
          schoolIds: [schoolId],
        }),
      );
    const bankAOf = async (c: Customer) =>
      (await studentState(c, MONTH, fake.store)).banks.find((b) => b.bankId === bank.A)!;
    try {
      expect((await moveTo(g2.id)).ok).toBe(true);
      const a = await bankAOf(fresh);
      expect(a.steps?.code.title).toBe("Quét QR mở tài khoản");
      expect(a.slots.map((s) => s.id)).toEqual([s2.id]);
      expect((await upload(fresh, "A", "A1", fake)).result.ok).toBe(false);
      expect((await upload(fresh, "A", "G2", fake)).result.ok).toBe(true);
      const kept = await bankAOf(started);
      expect(kept.steps?.code.title).toBe("Quét QR mở tài khoản");
      expect(kept.slots.map((s) => s.id)).toEqual([slot.A1, slot.A2]);
    } finally {
      expect((await moveTo(guide.A)).ok).toBe(true);
    }
  });
});

describe("Quay lại chọn ngân hàng", () => {
  test("xoá dòng đã chọn và ảnh, xoá object trên S3, học sinh về new, trả lượt cho mã", async () => {
    const c = await student();
    const fake = fakeStore();
    const a = await upload(c, "A", "A1", fake);
    const b = await upload(c, "B", "B1", fake);
    expect(await cancelBanks(c, fake.store)).toEqual({ ok: true });
    expect(await db.select().from(customerBanks).where(eq(customerBanks.customerId, c.id))).toEqual(
      [],
    );
    expect(
      await db
        .select()
        .from(proofPhotos)
        .where(isNull(proofPhotos.replacedAt))
        .then((rows) => rows.filter((r) => [a.stored, b.stored].includes(r.s3Key))),
    ).toEqual([]);
    expect(fake.removed).toEqual(expect.arrayContaining([a.stored!, b.stored!]));
    expect(fake.objects.size).toBe(0);
    const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
    expect(row.status).toBe("new");
    expect((await studentState(row, MONTH, fake.store)).eligibleBanks.map((x) => x.id)).toEqual([
      bank.A,
      bank.B,
    ]);
    expect((await reserveBanks(row, [bank.B, bank.A], MONTH)).ok).toBe(true);
  });

  test("hồ sơ chưa chọn ngân hàng thì không quay lại được", async () => {
    const c = await student();
    await cancelBanks(c, fakeStore().store);
    const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
    expect(await cancelBanks(row, fakeStore().store)).toMatchObject({ ok: false, status: 409 });
  });
});
