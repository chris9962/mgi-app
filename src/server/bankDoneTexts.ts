import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "./db/client";
import { bankDoneTexts, schools } from "./db/schema";
import { isUniqueViolation } from "./db/errors";
import { writeAudit } from "./audit";
import type { Tx } from "./photoChecks";
import {
  DEFAULT_BANK_DONE_TEXT,
  SEED_BANK_DONE_TEXTS,
  STUDY_FUND_TEXT_ID,
  type BankDoneText,
  type BankDoneTextValues,
} from "@/lib/bankDoneTextForm";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";

export type BankDoneTextRow = BankDoneTextValues & { id: string };

type Fail = { ok: false; message: string; field?: string; status: 403 | 404 | 409 };

const DENIED: Fail = { ok: false, message: "Chỉ Quản trị sửa được cài đặt.", status: 403 };
const NOT_FOUND: Fail = { ok: false, message: "Không tìm thấy bộ câu.", status: 404 };
const NAME_TAKEN: Fail = { ok: false, message: "Tên bộ câu đã có.", field: "name", status: 409 };
const nameRace = (e: unknown): Fail => {
  if (isUniqueViolation(e, "bank_done_texts_name")) return NAME_TAKEN;
  throw e;
};

const columns = {
  id: bankDoneTexts.id,
  name: bankDoneTexts.name,
  invite: bankDoneTexts.invite,
  giftLine: bankDoneTexts.giftLine,
  thanks: bankDoneTexts.thanks,
  rewardLine: bankDoneTexts.rewardLine,
};
// Bộ tạo trước đứng trước: 2 bộ deploy tạo sẵn luôn ở đầu danh sách.
const order = [asc(bankDoneTexts.createdAt), asc(bankDoneTexts.id)];

export const listBankDoneTexts = (): Promise<BankDoneTextRow[]> =>
  db
    .select(columns)
    .from(bankDoneTexts)
    .orderBy(...order);

export const bankDoneTextOptions = (): Promise<{ id: string; name: string }[]> =>
  db
    .select({ id: bankDoneTexts.id, name: bankDoneTexts.name })
    .from(bankDoneTexts)
    .orderBy(...order);

// Trường chưa chọn bộ câu hiện 4 câu Quỹ khuyến học, như trước 2026-12-29.
export async function bankDoneTextOf(schoolId: string): Promise<BankDoneText> {
  const [row] = await db
    .select({
      invite: bankDoneTexts.invite,
      giftLine: bankDoneTexts.giftLine,
      thanks: bankDoneTexts.thanks,
      rewardLine: bankDoneTexts.rewardLine,
    })
    .from(schools)
    .innerJoin(bankDoneTexts, eq(bankDoneTexts.id, schools.bankDoneTextId))
    .where(eq(schools.id, schoolId));
  return row ?? DEFAULT_BANK_DONE_TEXT;
}

async function nameTaken(executor: Tx | typeof db, name: string, exceptId?: string) {
  const [row] = await executor
    .select({ id: bankDoneTexts.id })
    .from(bankDoneTexts)
    .where(
      and(
        sql`lower(${bankDoneTexts.name}) = lower(${name})`,
        exceptId ? ne(bankDoneTexts.id, exceptId) : undefined,
      ),
    );
  return Boolean(row);
}

export async function createBankDoneText(
  actor: SessionUser,
  values: BankDoneTextValues,
  ip?: string | null,
): Promise<{ ok: true; id: string } | Fail> {
  if (!can(actor, "system")) return DENIED;
  if (await nameTaken(db, values.name)) return NAME_TAKEN;
  return db
    .transaction(async (tx) => {
      const [row] = await tx
        .insert(bankDoneTexts)
        .values({ ...values, createdBy: actor.id })
        .returning({ id: bankDoneTexts.id });
      await writeAudit(tx, {
        userId: actor.id,
        action: "create_bank_done_text",
        targetType: "bank_done_texts",
        targetId: row.id,
        detail: values,
        ip,
      });
      return { ok: true as const, id: row.id };
    })
    .catch(nameRace);
}

export async function updateBankDoneText(
  actor: SessionUser,
  id: string,
  values: BankDoneTextValues,
  ip?: string | null,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "system")) return DENIED;
  return db
    .transaction(async (tx) => {
      const [before] = await tx
        .select(columns)
        .from(bankDoneTexts)
        .where(eq(bankDoneTexts.id, id))
        .for("update");
      if (!before) return NOT_FOUND;
      if (await nameTaken(tx, values.name, id)) return NAME_TAKEN;
      await tx.update(bankDoneTexts).set(values).where(eq(bankDoneTexts.id, id));
      await writeAudit(tx, {
        userId: actor.id,
        action: "update_bank_done_text",
        targetType: "bank_done_texts",
        targetId: id,
        detail: { before, after: values },
        ip,
      });
      return { ok: true as const };
    })
    .catch(nameRace);
}

// Deploy chạy mỗi lượt. Bộ đã có giữ nguyên tên và câu Quản trị đã sửa; trường chưa có bộ câu nhận bộ Quỹ khuyến học.
export async function seedBankDoneTexts(): Promise<{ texts: number; schools: number }> {
  let texts = 0;
  // Từng lệnh riêng: created_at khác nhau thì danh sách giữ Quỹ khuyến học đứng trước.
  for (const row of SEED_BANK_DONE_TEXTS) {
    const made = await db
      .insert(bankDoneTexts)
      .values(row)
      .onConflictDoNothing()
      .returning({ id: bankDoneTexts.id });
    texts += made.length;
  }
  // Thiếu bộ Quỹ khuyến học thì không gán: lệnh gán lỗi khoá ngoại làm deploy dừng giữa lúc bảo trì.
  const linked = await db
    .update(schools)
    .set({ bankDoneTextId: STUDY_FUND_TEXT_ID })
    .where(
      and(
        isNull(schools.bankDoneTextId),
        sql`exists (select 1 from ${bankDoneTexts} t where t.id = ${STUDY_FUND_TEXT_ID})`,
      ),
    )
    .returning({ id: schools.id });
  return { texts, schools: linked.length };
}
