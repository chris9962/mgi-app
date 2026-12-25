import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { TEST_CLIP_KEY, TEST_NAME, cleanTestUsers, firstGuideId, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { bankGuides, bankPhotoSlots, banks } from "../../src/server/db/schema";
import { loadSessionUser } from "../../src/server/auth/session";
import {
  backfillCodeDisplay,
  createBank,
  getGuides,
  listBanks,
  managerOptions,
  saveGuides,
  setBankActive,
  updateBank,
} from "../../src/server/banks";
import { BankForm, GuideForm } from "../../src/lib/bankForm";
import { newBankGuide } from "../../src/lib/guideSteps";
import type { SessionUser } from "../../src/lib/types";

const form = (code: string, name: string, managerIds: string[] = []) =>
  BankForm.parse({ code, name: TEST_NAME + name, shortName: "ZZ gọn", sortOrder: "1", managerIds });

let manager: SessionUser;
let holder: SessionUser;
let plain: SessionUser;
let staff: SessionUser;

beforeAll(async () => {
  await cleanTestUsers();
  manager = await makeActor("bank_manager", "manager");
  holder = await makeActor("bank_holder", "staff", ["manage_banks"]);
  plain = await makeActor("bank_plain", "staff");
  staff = await makeActor("bank_staff", "staff");
});
afterAll(cleanTestUsers);

describe("ngân hàng", () => {
  test("chỉ người có quyền Quản lý ngân hàng tạo được ngân hàng", async () => {
    expect((await createBank(manager, form("ZZTA", "A"))).ok).toBe(true);
    expect((await createBank(holder, form("ZZTB", "B"))).ok).toBe(true);
    expect((await createBank(plain, form("ZZTC", "C"))).ok).toBe(false);
  });

  test("mã ngân hàng trùng bị từ chối ở ô mã", async () => {
    expect(await createBank(manager, form("ZZTA", "A2"))).toMatchObject({
      ok: false,
      field: "code",
    });
  });

  test("nhân viên được giao sửa được ngân hàng mình, không giao lại người quản, không sửa ngân hàng khác", async () => {
    const mine = await createBank(manager, form("ZZTD", "D", [staff.id]));
    const other = await createBank(manager, form("ZZTE", "E"));
    if (!mine.ok || !other.ok) throw new Error("tạo ngân hàng lỗi");
    const me = (await loadSessionUser(staff.id))!;
    expect(me.managedBankIds).toContain(mine.id);
    expect((await updateBank(me, mine.id, form("ZZTD", "D đã sửa", []))).ok).toBe(true);
    expect((await loadSessionUser(staff.id))!.managedBankIds).toContain(mine.id);
    expect((await updateBank(me, other.id, form("ZZTE", "E sửa"))).ok).toBe(false);
    expect((await setBankActive(me, other.id, false)).ok).toBe(false);
    const visible = (await listBanks(me)).map((b) => b.id);
    expect(visible).toEqual([mine.id]);
    expect((await listBanks(me))[0].managers.map((m) => m.id)).toEqual([staff.id]);
  });

  test("logo ngân hàng: tạo kèm logo, sửa đổi logo, không gửi logo thì giữ, gửi null thì bỏ; danh sách trả khoá logo", async () => {
    const LOGO_1 = "logos/2026-11-09/3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f.webp";
    const LOGO_2 = "logos/2026-11-09/6c7d8e9f-1a2b-4c3d-8e4f-5a6b7c8d9e0f.webp";
    const withLogo = (logoKey: string | null) =>
      BankForm.parse({
        code: "ZZTL",
        name: TEST_NAME + "L",
        shortName: "ZZ gọn",
        sortOrder: "1",
        managerIds: [],
        logoKey,
      });
    const bank = await createBank(manager, withLogo(LOGO_1));
    if (!bank.ok) throw new Error(bank.message);
    const logoOf = async () => (await listBanks(manager)).find((b) => b.id === bank.id)?.logoKey;
    expect(await logoOf()).toBe(LOGO_1);
    expect((await updateBank(manager, bank.id, withLogo(LOGO_2))).ok).toBe(true);
    expect(await logoOf()).toBe(LOGO_2);
    expect((await updateBank(manager, bank.id, form("ZZTL", "L"))).ok).toBe(true);
    expect(await logoOf()).toBe(LOGO_2);
    expect((await updateBank(manager, bank.id, withLogo(null))).ok).toBe(true);
    expect(await logoOf()).toBeNull();
  });

  test("tên gọn: lưu khi tạo, sửa được; danh sách trả về", async () => {
    const r = await createBank(manager, { ...form("ZZSHORT", "Tên đầy đủ"), shortName: "Gọn 1" });
    if (!r.ok) throw new Error(r.message);
    const shortOf = async () => (await listBanks(manager)).find((b) => b.id === r.id)?.shortName;
    expect(await shortOf()).toBe("Gọn 1");
    expect(
      await updateBank(manager, r.id, { ...form("ZZSHORT", "Tên đầy đủ"), shortName: "Gọn 2" }),
    ).toEqual({ ok: true });
    expect(await shortOf()).toBe("Gọn 2");
  });
  test("loại ngân hàng: mặc định Ngân hàng, sửa thành Ví điện tử, không gửi thì giữ; danh sách trả về", async () => {
    const r = await createBank(manager, form("ZZKIND", "Ví"));
    if (!r.ok) throw new Error(r.message);
    const kindOf = async () => (await listBanks(manager)).find((b) => b.id === r.id)?.kind;
    expect(await kindOf()).toBe("bank");
    expect(await updateBank(manager, r.id, { ...form("ZZKIND", "Ví"), kind: "wallet" })).toEqual({
      ok: true,
    });
    expect(await kindOf()).toBe("wallet");
    expect(await updateBank(manager, r.id, form("ZZKIND", "Ví"))).toEqual({ ok: true });
    expect(await kindOf()).toBe("wallet");
    expect(BankForm.safeParse({ ...form("ZZKIND", "Ví"), kind: "card" }).success).toBe(false);
  });

  test("số tiền quà và số xu tặng: mặc định 30.000 và 80.000, lưu số đã nhập, không gửi thì giữ", async () => {
    const r = await createBank(manager, form("ZZGIFT", "Quà"));
    if (!r.ok) throw new Error(r.message);
    const giftOf = async () => {
      const b = (await listBanks(manager)).find((x) => x.id === r.id)!;
      return [b.giftAmount, b.giftCoins];
    };
    expect(await giftOf()).toEqual([30_000, 80_000]);
    const set = async (extra: object) =>
      (
        await updateBank(
          manager,
          r.id,
          BankForm.parse({
            code: "ZZGIFT",
            name: TEST_NAME + "Quà",
            shortName: "ZZ gọn",
            sortOrder: "1",
            managerIds: [],
            ...extra,
          }),
        )
      ).ok;
    expect(await set({ giftAmount: "120.000" })).toBe(true);
    expect(await giftOf()).toEqual([120_000, 80_000]);
    expect(await set({ giftCoins: "5000" })).toBe(true);
    expect(await giftOf()).toEqual([120_000, 5_000]);
    expect(await set({})).toBe(true);
    expect(await giftOf()).toEqual([120_000, 5_000]);
  });

  test("số tổng đài và thông tin tổng quan: lưu, không gửi thì giữ, gửi trống thì bỏ; danh sách trả về", async () => {
    const withInfo = (extra: object) =>
      BankForm.parse({
        code: "ZZTK",
        name: TEST_NAME + "K",
        shortName: "ZZ gọn",
        sortOrder: "1",
        managerIds: [],
        ...extra,
      });
    const bank = await createBank(
      manager,
      withInfo({
        hotline: "1900 1234",
        overview: "Tổng quan",
        website: "https://a.vn",
        appName: "App A",
        foundedYear: "1994",
        headquarters: "Hà Nội",
      }),
    );
    if (!bank.ok) throw new Error(bank.message);
    const infoOf = async () => {
      const b = (await listBanks(manager)).find((x) => x.id === bank.id)!;
      return [b.hotline, b.overview, b.website, b.appName, b.foundedYear, b.headquarters];
    };
    const full = ["1900 1234", "Tổng quan", "https://a.vn", "App A", 1994, "Hà Nội"];
    expect(await infoOf()).toEqual(full);
    expect((await updateBank(manager, bank.id, withInfo({}))).ok).toBe(true);
    expect(await infoOf()).toEqual(full);
    expect(
      (
        await updateBank(
          manager,
          bank.id,
          withInfo({
            hotline: "",
            overview: "",
            website: "",
            appName: "",
            foundedYear: "",
            headquarters: "",
          }),
        )
      ).ok,
    ).toBe(true);
    expect(await infoOf()).toEqual([null, null, null, null, null, null]);
  });

  const slot = (name: string, id?: string) => ({
    ...(id ? { id } : {}),
    name,
    sampleKey: null,
    checkName: false,
    checkCode: false,
  });
  type Draft = {
    id?: string;
    name: string;
    slots: object[];
    seenSlotIds: string[];
    steps?: object;
    video?: object;
    codeDisplay?: string;
  };
  const save = async (bankId: string, guides: Draft[]) =>
    saveGuides(
      manager,
      bankId,
      GuideForm.parse({
        guides,
        seenGuideIds: (await getGuides(bankId))!.guides.map((g) => g.id),
      }),
    );
  const newBank = async (code: string, name: string) => {
    const bank = await createBank(manager, form(code, name));
    if (!bank.ok) throw new Error(bank.message);
    return { id: bank.id, guideId: await firstGuideId(bank.id) };
  };

  test("ngân hàng mới có sẵn hướng dẫn Không nhập mã: không hiện mã giới thiệu, chưa có link, clip, ảnh cần nộp", async () => {
    const bank = await newBank("ZZTGN", "Mới");
    expect((await getGuides(bank.id))!.guides).toEqual([
      {
        id: bank.guideId,
        name: "Không nhập mã",
        steps: {
          download: {
            title: "Tải ứng dụng",
            description: "",
            linkKind: "one",
            url: "",
            appStoreUrl: "",
            googlePlayUrl: "",
          },
          code: {
            title: "Mở app bằng nút Mở link QR",
            description: "",
            showCode: false,
            display: "hidden",
          },
          clip: {
            title: "Đăng ký tài khoản trong app",
            description: "",
            clipKey: null,
            clipName: null,
          },
        },
        slots: [],
        codeCount: 0,
      },
    ]);
  });

  test("bỏ khung ảnh thì ghi removed_at, không xoá dòng", async () => {
    const bank = await newBank("ZZTG", "G");
    const name = "Nhập mã trong app";
    expect(
      (
        await save(bank.id, [
          {
            id: bank.guideId,
            name,
            slots: [slot("Ảnh màn hình chính"), slot("Ảnh chuyển khoản")],
            seenSlotIds: [],
          },
        ])
      ).ok,
    ).toBe(true);
    const first = (await getGuides(bank.id))!.guides[0].slots;
    expect(first.map((s) => s.name)).toEqual(["Ảnh màn hình chính", "Ảnh chuyển khoản"]);
    expect(
      (
        await save(bank.id, [
          {
            id: bank.guideId,
            name,
            slots: [{ ...first[0], name: "Màn hình chính" }],
            seenSlotIds: first.map((s) => s.id),
          },
        ])
      ).ok,
    ).toBe(true);
    expect((await getGuides(bank.id))!.guides[0].slots.map((s) => s.name)).toEqual([
      "Màn hình chính",
    ]);
    const rows = await db.select().from(bankPhotoSlots).where(eq(bankPhotoSlots.bankId, bank.id));
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.removedAt !== null)).toHaveLength(1);
  });

  test("3 bước hướng dẫn: lưu, đọc lại; form không gửi steps thì giữ các bước đang có", async () => {
    const bank = await newBank("ZZTGS", "Bước");
    const steps = {
      download: {
        title: "Tải app",
        description: "<p>Cài app.</p>",
        linkKind: "two" as const,
        url: "",
        appStoreUrl: "https://apps.apple.com/vn/app/x/id1",
        googlePlayUrl: "https://play.google.com/store/apps/details?id=x",
      },
      code: { title: "Quét QR code", description: "", showCode: false },
      clip: { title: "Đăng ký", description: "", clipKey: null, clipName: null },
    };
    const name = "Không nhập mã";
    expect(
      (
        await save(bank.id, [
          { id: bank.guideId, name, slots: [slot("Ảnh")], seenSlotIds: [], steps },
        ])
      ).ok,
    ).toBe(true);
    const saved = (await getGuides(bank.id))!.guides[0];
    expect([saved.name, saved.steps]).toEqual([name, steps]);
    const kept = await save(bank.id, [
      { id: bank.guideId, name, slots: saved.slots, seenSlotIds: saved.slots.map((s) => s.id) },
    ]);
    expect(kept.ok).toBe(true);
    expect((await getGuides(bank.id))!.guides[0].steps).toEqual(steps);
  });

  test("form của ngân hàng chỉ gửi video: lưu video, giữ tiêu đề và link các bước đang có", async () => {
    const bank = await newBank("ZZTGV", "Video");
    const video = { clipKey: TEST_CLIP_KEY, clipName: "mb.mp4" };
    const guidesOf = async () => (await getGuides(bank.id))!.guides;
    // Lưu lại đúng bản đang có, chỉ thêm phần video.
    const resave = async (videos: (object | undefined)[], added: Draft[] = []) =>
      (
        await save(bank.id, [
          ...(await guidesOf()).map((g, i) => ({
            id: g.id,
            name: g.name,
            slots: g.slots.length ? g.slots : [slot("Ảnh")],
            seenSlotIds: g.slots.map((s) => s.id),
            ...(videos[i] ? { video: videos[i] } : {}),
          })),
          ...added,
        ])
      ).ok;
    const clips = async () => (await guidesOf()).map((g) => g.steps?.clip.clipKey ?? null);
    const before = (await guidesOf())[0].steps!;
    expect(await resave([video])).toBe(true);
    expect((await guidesOf())[0].steps).toEqual({ ...before, clip: { ...before.clip, ...video } });
    const added = { name: "Hai", slots: [slot("Ảnh")], seenSlotIds: [], video };
    expect(await resave([], [added])).toBe(true);
    expect(await clips()).toEqual([TEST_CLIP_KEY, TEST_CLIP_KEY]);
    expect(await resave([{ clipKey: null, clipName: null }])).toBe(true);
    expect(await clips()).toEqual([null, TEST_CLIP_KEY]);
  });

  test("form gửi cách hiện mã giới thiệu: lưu vào các bước, giữ video và tiêu đề; không gửi thì giữ lựa chọn đang lưu", async () => {
    const bank = await newBank("ZZTGD", "Cách hiện mã");
    const video = { clipKey: TEST_CLIP_KEY, clipName: "vpb.mp4" };
    const stepsOf = async () => (await getGuides(bank.id))!.guides[0].steps!;
    const resave = async (extra: object) => {
      const [g] = (await getGuides(bank.id))!.guides;
      return (
        await save(bank.id, [
          {
            id: g.id,
            name: g.name,
            slots: g.slots.length ? g.slots : [slot("Ảnh")],
            seenSlotIds: g.slots.map((s) => s.id),
            ...extra,
          },
        ])
      ).ok;
    };
    const before = await stepsOf();
    expect(before.code.display).toBe("hidden");
    expect(await resave({ video, codeDisplay: "required" })).toBe(true);
    expect(await stepsOf()).toEqual({
      ...before,
      code: { ...before.code, display: "required" },
      clip: { ...before.clip, ...video },
    });
    expect(await resave({ video })).toBe(true);
    expect((await stepsOf()).code.display).toBe("required");
    expect(await resave({ codeDisplay: "shown" })).toBe(true);
    expect([(await stepsOf()).code.display, (await stepsOf()).clip.clipKey]).toEqual([
      "shown",
      TEST_CLIP_KEY,
    ]);
  });

  test("script chạy một lần khi deploy: hướng dẫn chưa có lựa chọn thì đặt theo luật cũ, hướng dẫn đã có thì giữ", async () => {
    const wallet = await newBank("ZZTGB1", "Như ví");
    const plain = await newBank("ZZTGB2", "Ngân hàng khác");
    const chosen = await newBank("ZZTGB3", "Đã chọn");
    const ids = [wallet, plain, chosen].map((b) => b.id);
    // Hướng dẫn lưu trước 2026-12-25: các bước không có trường display.
    const legacy = (guideId: string, display?: "required") => {
      const { title, description, showCode } = newBankGuide(null).steps.code;
      const code = { title, description, showCode };
      return db
        .update(bankGuides)
        .set({
          steps: { ...newBankGuide(null).steps, code: display ? { ...code, display } : code },
        })
        .where(eq(bankGuides.id, guideId));
    };
    await legacy(wallet.guideId);
    await legacy(plain.guideId);
    await legacy(chosen.guideId, "required");
    await db.update(banks).set({ kind: "wallet" }).where(eq(banks.id, wallet.id));
    const displays = () =>
      Promise.all(
        ids.map(async (id) => (await getGuides(id))!.guides[0].steps?.code.display ?? null),
      );
    expect(await displays()).toEqual([null, null, "required"]);
    expect(await backfillCodeDisplay(ids)).toEqual({ required: 0, shown: 1, hidden: 1, kept: 1 });
    expect(await displays()).toEqual(["shown", "hidden", "required"]);
    expect(await backfillCodeDisplay(ids)).toEqual({ required: 0, shown: 0, hidden: 0, kept: 3 });
  });

  test("thêm hướng dẫn thứ 2: ảnh cần nộp riêng từng hướng dẫn, thứ tự theo form", async () => {
    const bank = await newBank("ZZTG2", "Hai hướng dẫn");
    expect(
      (
        await save(bank.id, [
          {
            id: bank.guideId,
            name: "Nhập mã trong app",
            slots: [slot("Ảnh nhập mã giới thiệu"), slot("Ảnh huỷ liên kết thiết bị")],
            seenSlotIds: [],
          },
          { name: "Không nhập mã", slots: [slot("Ảnh huỷ liên kết thiết bị")], seenSlotIds: [] },
        ])
      ).ok,
    ).toBe(true);
    const guides = (await getGuides(bank.id))!.guides;
    expect(guides.map((g) => [g.name, g.slots.map((s) => s.name)])).toEqual([
      ["Nhập mã trong app", ["Ảnh nhập mã giới thiệu", "Ảnh huỷ liên kết thiết bị"]],
      ["Không nhập mã", ["Ảnh huỷ liên kết thiết bị"]],
    ]);
    const slotGuides = await db
      .select({ guideId: bankPhotoSlots.guideId })
      .from(bankPhotoSlots)
      .where(eq(bankPhotoSlots.bankId, bank.id));
    expect(slotGuides.filter((s) => s.guideId === guides[1].id)).toHaveLength(1);
    expect(
      (
        await save(
          bank.id,
          [...guides].reverse().map((g) => ({
            id: g.id,
            name: g.name,
            slots: g.slots,
            seenSlotIds: g.slots.map((s) => s.id),
          })),
        )
      ).ok,
    ).toBe(true);
    expect((await getGuides(bank.id))!.guides.map((g) => g.name)).toEqual([
      "Không nhập mã",
      "Nhập mã trong app",
    ]);
  });

  test("khung ảnh của hướng dẫn khác, hướng dẫn của ngân hàng khác bị từ chối", async () => {
    const a = await newBank("ZZTH", "H");
    const b = await newBank("ZZTI", "I");
    await save(a.id, [{ id: a.guideId, name: "A", slots: [slot("A1")], seenSlotIds: [] }]);
    const slotOfA = (await getGuides(a.id))!.guides[0].slots[0];
    expect(
      await save(b.id, [{ id: b.guideId, name: "B", slots: [slotOfA], seenSlotIds: [] }]),
    ).toMatchObject({ ok: false, field: "slots" });
    expect(
      await save(a.id, [
        { id: a.guideId, name: "A", slots: [slotOfA], seenSlotIds: [slotOfA.id] },
        { name: "A2", slots: [slotOfA], seenSlotIds: [] },
      ]),
    ).toMatchObject({ ok: false, field: "slots" });
    expect(
      await save(a.id, [{ id: b.guideId, name: "B", slots: [slot("X")], seenSlotIds: [] }]),
    ).toMatchObject({ ok: false, field: "guides" });
    expect((await getGuides(b.id))!.guides.map((g) => [g.id, g.name])).toEqual([
      [b.guideId, "Không nhập mã"],
    ]);
  });

  test("hai tab: tab 1 thêm hướng dẫn, tab 2 lưu bản cũ thì báo hướng dẫn đã đổi", async () => {
    const bank = await newBank("ZZTGT", "Hai tab bộ hướng dẫn");
    const seenGuideIds = [bank.guideId];
    expect(
      (
        await save(bank.id, [
          { id: bank.guideId, name: "Một", slots: [slot("Ảnh")], seenSlotIds: [] },
          { name: "Hai", slots: [slot("Ảnh")], seenSlotIds: [] },
        ])
      ).ok,
    ).toBe(true);
    expect(
      await saveGuides(
        manager,
        bank.id,
        GuideForm.parse({
          guides: [{ id: bank.guideId, name: "Một sửa", slots: [slot("Ảnh")], seenSlotIds: [] }],
          seenGuideIds,
        }),
      ),
    ).toMatchObject({ ok: false, status: 409 });
    expect((await getGuides(bank.id))!.guides.map((g) => g.name)).toEqual(["Một", "Hai"]);
  });

  test("ô chọn người quản chỉ có Nhân viên đang hoạt động", async () => {
    const options = await managerOptions("zz_test_bank");
    expect(options.map((o) => o.id).sort()).toEqual([holder.id, plain.id, staff.id].sort());
  });
});
