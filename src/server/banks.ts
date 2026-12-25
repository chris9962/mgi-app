import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "./db/client";
import {
  bankGuides,
  bankPhotoSlots,
  banks,
  customerBanks,
  referralCodeMonths,
  referralCodes,
  userManagedBanks,
  users,
} from "./db/schema";
import { writeAudit } from "./audit";
import type { Tx } from "./photoChecks";
import { submitCompleteBanks } from "./customerPhotos";
import { isUniqueViolation } from "./db/errors";
import { matchesEachTerm } from "./search";
import { can, canManageBank } from "@/lib/permissions";
import {
  legacyCodeDisplay,
  newBankGuide,
  storedGuideSteps,
  type CodeDisplay,
  type StoredGuideSteps,
} from "@/lib/guideSteps";
import { currentYearMonth } from "@/lib/month";
import type { SessionUser } from "@/lib/types";
import type { BankFormValues, GuideFormValues, GuideItemValues } from "@/lib/bankForm";

export type BankRow = {
  id: string;
  code: string;
  name: string;
  shortName: string;
  kind: "bank" | "wallet";
  logoKey: string | null;
  hotline: string | null;
  overview: string | null;
  website: string | null;
  appName: string | null;
  foundedYear: number | null;
  headquarters: string | null;
  giftAmount: number;
  giftCoins: number;
  sortOrder: number;
  active: boolean;
  openCodeCount: number;
  managers: { id: string; fullName: string }[];
};

export type GuideSlotRow = {
  id: string;
  name: string;
  sampleKey: string | null;
  checkName: boolean;
  checkCode: boolean;
};

export type GuideRow = {
  id: string;
  name: string;
  steps: StoredGuideSteps | null;
  slots: GuideSlotRow[];
  codeCount: number;
};

export type GuideOption = { id: string; bankId: string; name: string };

type Fail = { ok: false; message: string; field?: string; status: 400 | 403 | 404 | 409 };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});
const CODE_TAKEN = fail("Mã ngân hàng đã có.", 409, "code");
const GUIDE_CHANGED = fail("Hướng dẫn đã có người sửa. Mở lại để xem bản mới.", 409);
const codeRace = (e: unknown): Fail => {
  if (isUniqueViolation(e, "banks_code_unique")) return CODE_TAKEN;
  throw e;
};

// Câu đếm con ghi rõ "banks"."id": Drizzle in cột của truy vấn một bảng không kèm tên bảng, và "id" trong câu con sẽ trỏ nhầm sang bảng con.
const BANK_ID = sql.raw(`"banks"."id"`);

// Mã còn chỗ của tháng đang chạy: số lượt của tháng (dòng tháng hoặc monthly_quota) lớn hơn số lượt đã giữ chỗ trong tháng.
const openCodes = (month: string) => sql<number>`(
  select count(*)::int from ${referralCodes} rc
  where rc.bank_id = ${BANK_ID} and rc.active
    and coalesce((select m.quota from ${referralCodeMonths} m where m.referral_code_id = rc.id and m.year_month = ${month}), rc.monthly_quota)
      > (select count(*) from ${customerBanks} cb where cb.referral_code_id = rc.id and cb.year_month = ${month})
)`;

export async function listBanks(actor: SessionUser): Promise<BankRow[]> {
  const scope = can(actor, "manage_banks")
    ? undefined
    : inArray(
        banks.id,
        actor.managedBankIds.length
          ? actor.managedBankIds
          : ["00000000-0000-0000-0000-000000000000"],
      );
  const rows = await db
    .select({
      id: banks.id,
      code: banks.code,
      name: banks.name,
      shortName: banks.shortName,
      kind: banks.kind,
      logoKey: banks.logoKey,
      hotline: banks.hotline,
      overview: banks.overview,
      website: banks.website,
      appName: banks.appName,
      foundedYear: banks.foundedYear,
      headquarters: banks.headquarters,
      giftAmount: banks.giftAmount,
      giftCoins: banks.giftCoins,
      sortOrder: banks.sortOrder,
      active: banks.active,
      openCodeCount: openCodes(currentYearMonth()),
    })
    .from(banks)
    .where(scope)
    .orderBy(sql`${banks.active} desc`, asc(banks.sortOrder), asc(banks.name));
  const managers = rows.length
    ? await db
        .select({ bankId: userManagedBanks.bankId, id: users.id, fullName: users.fullName })
        .from(userManagedBanks)
        .innerJoin(users, eq(users.id, userManagedBanks.userId))
        .where(
          inArray(
            userManagedBanks.bankId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(users.fullName))
    : [];
  return rows.map((r) => ({
    ...r,
    managers: managers
      .filter((m) => m.bankId === r.id)
      .map(({ id, fullName }) => ({ id, fullName })),
  }));
}

async function codeTaken(code: string, exceptId?: string) {
  const [row] = await db
    .select({ id: banks.id })
    .from(banks)
    .where(and(eq(banks.code, code), exceptId ? ne(banks.id, exceptId) : undefined));
  return Boolean(row);
}

// Người quản chỉ là Nhân viên: Quản trị và Quản lý đã quản mọi ngân hàng.
async function validManagers(ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, ids), eq(users.role, "staff"), eq(users.active, true)));
  return rows.length === new Set(ids).size;
}

// Các ô hồ sơ ngân hàng: không gửi thì undefined, Drizzle bỏ qua nên giá trị đang có được giữ.
const profileOf = (v: BankFormValues) => ({
  kind: v.kind,
  hotline: v.hotline,
  overview: v.overview,
  website: v.website,
  appName: v.appName,
  foundedYear: v.foundedYear,
  headquarters: v.headquarters,
  giftAmount: v.giftAmount,
  giftCoins: v.giftCoins,
});

export async function createBank(
  actor: SessionUser,
  values: BankFormValues,
  ip?: string | null,
): Promise<{ ok: true; id: string } | Fail> {
  if (!can(actor, "manage_banks")) return fail("Không có quyền tạo ngân hàng.", 403);
  if (await codeTaken(values.code)) return CODE_TAKEN;
  if (!(await validManagers(values.managerIds)))
    return fail("Người quản phải là Nhân viên đang hoạt động.", 400, "managerIds");
  return db
    .transaction(async (tx) => {
      const [row] = await tx
        .insert(banks)
        .values({
          code: values.code,
          name: values.name,
          shortName: values.shortName,
          sortOrder: values.sortOrder,
          logoKey: values.logoKey,
          ...profileOf(values),
        })
        .returning({ id: banks.id });
      // Mã giới thiệu phải chọn hướng dẫn: ngân hàng mới có sẵn một hướng dẫn để tạo mã được ngay.
      await tx
        .insert(bankGuides)
        .values({ bankId: row.id, ...newBankGuide(values.appName ?? null) });
      if (values.managerIds.length)
        await tx
          .insert(userManagedBanks)
          .values([...new Set(values.managerIds)].map((userId) => ({ userId, bankId: row.id })));
      await writeAudit(tx, {
        userId: actor.id,
        action: "create_bank",
        targetType: "banks",
        targetId: row.id,
        detail: values,
        ip,
      });
      return { ok: true as const, id: row.id };
    })
    .catch(codeRace);
}

export async function updateBank(
  actor: SessionUser,
  id: string,
  values: BankFormValues,
  ip?: string | null,
): Promise<{ ok: true } | Fail> {
  if (!canManageBank(actor, id)) return fail("Không tìm thấy ngân hàng.", 404);
  const [before] = await db.select().from(banks).where(eq(banks.id, id));
  if (!before) return fail("Không tìm thấy ngân hàng.", 404);
  if (await codeTaken(values.code, id)) return CODE_TAKEN;
  // Giao người quản là việc của quyền Quản lý ngân hàng; người được giao sửa ngân hàng mình thì danh sách người quản giữ nguyên.
  const assign = can(actor, "manage_banks");
  // Người quản đã giao rồi mới bị khoá vẫn được giữ, không thì sửa tên ngân hàng cũng bị chặn: chỉ người mới thêm phải là Nhân viên đang hoạt động.
  const assigned = new Set(
    (
      await db
        .select({ userId: userManagedBanks.userId })
        .from(userManagedBanks)
        .where(eq(userManagedBanks.bankId, id))
    ).map((r) => r.userId),
  );
  if (assign && !(await validManagers(values.managerIds.filter((m) => !assigned.has(m)))))
    return fail("Người quản phải là Nhân viên đang hoạt động.", 400, "managerIds");
  return db
    .transaction(async (tx) => {
      await tx
        .update(banks)
        .set({
          code: values.code,
          name: values.name,
          shortName: values.shortName,
          sortOrder: values.sortOrder,
          logoKey: values.logoKey,
          ...profileOf(values),
        })
        .where(eq(banks.id, id));
      if (assign) {
        await tx.delete(userManagedBanks).where(eq(userManagedBanks.bankId, id));
        if (values.managerIds.length)
          await tx
            .insert(userManagedBanks)
            .values([...new Set(values.managerIds)].map((userId) => ({ userId, bankId: id })));
      }
      await writeAudit(tx, {
        userId: actor.id,
        action: "update_bank",
        targetType: "banks",
        targetId: id,
        detail: { before, after: assign ? values : { ...values, managerIds: undefined } },
        ip,
      });
      return { ok: true as const };
    })
    .catch(codeRace);
}

export async function setBankActive(
  actor: SessionUser,
  id: string,
  active: boolean,
  ip?: string | null,
): Promise<{ ok: true } | Fail> {
  if (!canManageBank(actor, id)) return fail("Không tìm thấy ngân hàng.", 404);
  const [row] = await db
    .update(banks)
    .set({ active })
    .where(eq(banks.id, id))
    .returning({ id: banks.id });
  if (!row) return fail("Không tìm thấy ngân hàng.", 404);
  await writeAudit(db, {
    userId: actor.id,
    action: active ? "open_bank" : "close_bank",
    targetType: "banks",
    targetId: id,
    ip,
  });
  return { ok: true };
}

export async function getGuides(bankId: string): Promise<{ guides: GuideRow[] } | null> {
  const [bank] = await db.select({ id: banks.id }).from(banks).where(eq(banks.id, bankId));
  if (!bank) return null;
  const guides = await db
    .select({ id: bankGuides.id, name: bankGuides.name, steps: bankGuides.steps })
    .from(bankGuides)
    .where(and(eq(bankGuides.bankId, bankId), isNull(bankGuides.removedAt)))
    .orderBy(asc(bankGuides.sortOrder), asc(bankGuides.name));
  const ids = guides.map((g) => g.id);
  const [slots, codes] = ids.length
    ? await Promise.all([
        db
          .select({
            id: bankPhotoSlots.id,
            guideId: bankPhotoSlots.guideId,
            name: bankPhotoSlots.name,
            sampleKey: bankPhotoSlots.sampleKey,
            checkName: bankPhotoSlots.checkName,
            checkCode: bankPhotoSlots.checkCode,
          })
          .from(bankPhotoSlots)
          .where(and(inArray(bankPhotoSlots.guideId, ids), isNull(bankPhotoSlots.removedAt)))
          .orderBy(asc(bankPhotoSlots.sortOrder), asc(bankPhotoSlots.name)),
        db
          .select({ guideId: referralCodes.guideId, n: count() })
          .from(referralCodes)
          .where(inArray(referralCodes.guideId, ids))
          .groupBy(referralCodes.guideId),
      ])
    : [[], []];
  return {
    guides: guides.map((g) => ({
      id: g.id,
      name: g.name,
      steps: storedGuideSteps(g.steps),
      slots: slots
        .filter((s) => s.guideId === g.id)
        .map(({ id, name, sampleKey, checkName, checkCode }) => ({
          id,
          name,
          sampleKey,
          checkName,
          checkCode,
        })),
      codeCount: codes.find((c) => c.guideId === g.id)?.n ?? 0,
    })),
  };
}

const sameIds = (seen: string[], current: string[]) => {
  const set = new Set(seen);
  return set.size === current.length && current.every((id) => set.has(id));
};

// Hộp Hướng dẫn gửi cả bộ hướng dẫn của ngân hàng: hướng dẫn không còn trong bộ là bị xoá.
export async function saveGuides(
  actor: SessionUser,
  bankId: string,
  values: GuideFormValues,
  ip?: string | null,
): Promise<{ ok: true } | Fail> {
  if (!canManageBank(actor, bankId)) return fail("Không tìm thấy ngân hàng.", 404);
  const current = await getGuides(bankId);
  if (!current) return fail("Không tìm thấy ngân hàng.", 404);
  // Bản cũ ở tab khác không có hướng dẫn hoặc khung vừa thêm: lưu đè thì phần đó bị bỏ mà không ai biết.
  if (
    !sameIds(
      values.seenGuideIds,
      current.guides.map((g) => g.id),
    )
  )
    return GUIDE_CHANGED;
  for (const g of values.guides) {
    const before = g.id ? current.guides.find((c) => c.id === g.id) : undefined;
    if (g.id && !before) return fail("Hướng dẫn không thuộc ngân hàng này.", 400, "guides");
    const slotIds = before?.slots.map((s) => s.id) ?? [];
    if (!sameIds(g.seenSlotIds, slotIds)) return GUIDE_CHANGED;
    if (g.slots.some((s) => s.id && !slotIds.includes(s.id)))
      return fail("Khung ảnh không thuộc hướng dẫn này.", 400, "slots");
  }
  const kept = new Set(values.guides.flatMap((g) => (g.id ? [g.id] : [])));
  const removed = current.guides.filter((g) => !kept.has(g.id)).map((g) => g.id);
  const trimmed = values.guides.flatMap((g) => {
    const before = current.guides.find((c) => c.id === g.id);
    return before?.slots.some((s) => !g.slots.some((n) => n.id === s.id)) ? [before.id] : [];
  });
  return db.transaction(async (tx) => {
    // Khoá hướng dẫn trước khi đếm mã: hộp mã (for share) phải chờ; no key update để học sinh chọn ngân hàng (khoá ngoại) không chờ, không khoá vòng với khoá hồ sơ.
    await tx
      .select({ id: bankGuides.id })
      .from(bankGuides)
      .where(eq(bankGuides.bankId, bankId))
      .for("no key update");
    if (removed.length) {
      const [used] = await tx
        .select({ n: count() })
        .from(referralCodes)
        .where(inArray(referralCodes.guideId, removed));
      if (used.n > 0) return fail("Hướng dẫn còn mã giới thiệu đang chọn.", 409, "guides");
      // Xoá mềm: dòng học sinh đã nộp ảnh theo hướng dẫn này vẫn đọc được khung ảnh cũ.
      await tx
        .update(bankGuides)
        .set({ removedAt: new Date() })
        .where(inArray(bankGuides.id, removed));
    }
    for (const [sortOrder, g] of values.guides.entries())
      await writeGuide(
        tx,
        bankId,
        g,
        sortOrder,
        current.guides.find((c) => c.id === g.id),
      );
    const submitted = await submitCompleteBanks(tx, trimmed);
    await writeAudit(tx, {
      userId: actor.id,
      action: "save_bank_guides",
      targetType: "banks",
      targetId: bankId,
      detail: { before: current, after: values, ...(submitted.length ? { submitted } : {}) },
      ip,
    });
    return { ok: true as const };
  });
}

// Form chỉ có video và cách hiện mã giới thiệu: giữ các bước đang lưu để đổi Loại sang Ví điện tử thì không phải nhập lại.
async function stepsWithForm(
  tx: Tx,
  bankId: string,
  { video, codeDisplay }: Pick<GuideItemValues, "video" | "codeDisplay">,
  saved: StoredGuideSteps | null | undefined,
): Promise<StoredGuideSteps | null> {
  if (!video && !codeDisplay) return null;
  const [bank] = await tx
    .select({ appName: banks.appName })
    .from(banks)
    .where(eq(banks.id, bankId));
  const base = saved ?? newBankGuide(bank.appName).steps;
  return {
    ...base,
    code: codeDisplay ? { ...base.code, display: codeDisplay } : base.code,
    clip: video ? { ...base.clip, ...video } : base.clip,
  };
}

async function writeGuide(
  tx: Tx,
  bankId: string,
  g: GuideItemValues,
  sortOrder: number,
  before: GuideRow | undefined,
) {
  const steps = g.steps ?? (await stepsWithForm(tx, bankId, g, before?.steps));
  const fields = { name: g.name, sortOrder, ...(steps ? { steps } : {}) };
  const guideId = before
    ? before.id
    : (
        await tx
          .insert(bankGuides)
          .values({ ...fields, bankId })
          .returning({ id: bankGuides.id })
      )[0].id;
  if (before) await tx.update(bankGuides).set(fields).where(eq(bankGuides.id, guideId));
  const kept = new Set(g.slots.flatMap((s) => (s.id ? [s.id] : [])));
  // Bỏ khung thì đánh dấu removed_at: ảnh học sinh đã nộp vào khung đó vẫn giữ tên khung.
  const removed = (before?.slots ?? []).filter((s) => !kept.has(s.id)).map((s) => s.id);
  if (removed.length)
    await tx
      .update(bankPhotoSlots)
      .set({ removedAt: new Date() })
      .where(inArray(bankPhotoSlots.id, removed));
  for (const [order, s] of g.slots.entries()) {
    const slot = {
      name: s.name,
      sampleKey: s.sampleKey,
      checkName: s.checkName,
      checkCode: s.checkCode,
      sortOrder: order,
    };
    if (s.id) await tx.update(bankPhotoSlots).set(slot).where(eq(bankPhotoSlots.id, s.id));
    else await tx.insert(bankPhotoSlots).values({ ...slot, bankId, guideId });
  }
}

// Chạy khi deploy bản 2026-12-25: hướng dẫn lưu trước đó chưa có lựa chọn cách hiện mã giới thiệu, đặt theo luật cũ trong code. Hướng dẫn đã có lựa chọn thì giữ, nên chạy lại không đổi gì.
export async function backfillCodeDisplay(
  bankIds?: string[],
): Promise<Record<CodeDisplay, number> & { kept: number }> {
  const rows = await db
    .select({
      id: bankGuides.id,
      steps: bankGuides.steps,
      code: banks.code,
      kind: banks.kind,
      appName: banks.appName,
    })
    .from(bankGuides)
    .innerJoin(banks, eq(banks.id, bankGuides.bankId))
    .where(bankIds ? inArray(bankGuides.bankId, bankIds) : undefined);
  const done = { hidden: 0, shown: 0, required: 0, kept: 0 };
  for (const r of rows) {
    const stored = storedGuideSteps(r.steps);
    const display = legacyCodeDisplay(r);
    // Hướng dẫn chưa nhập các bước của ngân hàng không hiện mã: để nguyên, web học sinh đã coi là Không hiện.
    if (stored?.code.display || (!stored && display === "hidden")) {
      done.kept += 1;
      continue;
    }
    const steps = stored ?? newBankGuide(r.appName).steps;
    await db
      .update(bankGuides)
      .set({ steps: { ...steps, code: { ...steps.code, display } } })
      .where(eq(bankGuides.id, r.id));
    done[display] += 1;
  }
  return done;
}

// Ô Hướng dẫn của hộp mã: hướng dẫn đang dùng của các ngân hàng người thao tác quản.
export async function guideOptions(bankIds: string[]): Promise<GuideOption[]> {
  if (!bankIds.length) return [];
  return db
    .select({ id: bankGuides.id, bankId: bankGuides.bankId, name: bankGuides.name })
    .from(bankGuides)
    .where(and(inArray(bankGuides.bankId, bankIds), isNull(bankGuides.removedAt)))
    .orderBy(asc(bankGuides.sortOrder), asc(bankGuides.name));
}

export async function managerOptions(q: string): Promise<{ id: string; label: string }[]> {
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      title: users.title,
      staffCode: users.staffCode,
    })
    .from(users)
    .where(
      and(
        eq(users.role, "staff"),
        eq(users.active, true),
        matchesEachTerm([users.fullName, users.username, sql`coalesce(${users.staffCode}, '')`], q),
      ),
    )
    .orderBy(asc(users.fullName))
    .limit(20);
  // Như ô chọn nhân viên của mgst-app: nhãn có mã để người gõ mã thấy vì sao dòng đó khớp.
  return rows.map((r) => ({
    id: r.id,
    label: [r.staffCode, r.fullName, r.title].filter(Boolean).join(" - "),
  }));
}
