import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "./db/client";
import { customers, schoolClasses, schools } from "./db/schema";
import { isUniqueViolation } from "./db/errors";
import { writeAudit } from "./audit";
import { matchesEachTerm } from "./search";
import type { Tx } from "./photoChecks";
import { NO_CLASS } from "@/lib/customerFilters";
import { searchTerms } from "@/lib/search";
import { plain } from "@/lib/text";
import type { ClassFormValues } from "@/lib/classForm";
import type { SessionUser } from "@/lib/types";

export const CLASS_PAGE_SIZE = 15;

export type ClassSource = (typeof schoolClasses.$inferSelect)["source"];

export type ClassRow = {
  id: string;
  name: string;
  active: boolean;
  source: ClassSource;
  customerCount: number;
  passedCount: number;
};

type Fail = { ok: false; message: string; field?: string; status: 400 | 404 | 409 };

const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});
const NOT_FOUND = fail("Không tìm thấy lớp.", 404);
const NAME_TAKEN = fail("Tên lớp đã có trong trường này.", 409, "name");
const nameRace = (e: unknown): Fail => {
  if (isUniqueViolation(e, "school_classes_school_name")) return NAME_TAKEN;
  throw e;
};

// Ghi rõ tên bảng trong câu con để cột không trỏ nhầm sang bảng con.
const CLASS_ID = sql.raw(`"school_classes"."id"`);

const columns = {
  id: schoolClasses.id,
  name: schoolClasses.name,
  active: schoolClasses.active,
  source: schoolClasses.source,
  customerCount: sql<number>`(select count(*)::int from ${customers} c where c.class_id = ${CLASS_ID})`,
  passedCount: sql<number>`(select count(*)::int from ${customers} c where c.class_id = ${CLASS_ID} and c.first_passed_at is not null)`,
};

// unassigned: hồ sơ của trường không thuộc lớp nào, trang Lớp hiện ở dòng Không có.
export async function listClasses({
  schoolId,
  q,
  page,
  source,
}: {
  schoolId: string;
  q: string;
  page: number;
  source?: ClassSource;
}): Promise<{
  rows: ClassRow[];
  total: number;
  page: number;
  unassigned: { customerCount: number; passedCount: number };
}> {
  const where = and(
    eq(schoolClasses.schoolId, schoolId),
    source ? eq(schoolClasses.source, source) : undefined,
    matchesEachTerm([schoolClasses.name], q),
  );
  const [{ total }] = await db.select({ total: count() }).from(schoolClasses).where(where);
  const safePage = Math.min(
    Math.max(1, Math.trunc(page) || 1),
    Math.max(1, Math.ceil(total / CLASS_PAGE_SIZE)),
  );
  const rows = await db
    .select(columns)
    .from(schoolClasses)
    .where(where)
    .orderBy(sql`${schoolClasses.active} desc`, asc(schoolClasses.name), asc(schoolClasses.id))
    .limit(CLASS_PAGE_SIZE)
    .offset((safePage - 1) * CLASS_PAGE_SIZE);
  const [unassigned] = await db
    .select({
      customerCount: count(),
      passedCount: sql<number>`count(*) filter (where ${customers.firstPassedAt} is not null)::int`,
    })
    .from(customers)
    .where(and(eq(customers.schoolId, schoolId), isNull(customers.classId)));
  return { rows, total, page: safePage, unassigned };
}

const NO_CLASS_OPTION = { id: NO_CLASS, label: "Không có" };
const OPTION_LIMIT = 20;

const classOptionRows = () =>
  db
    .select({ id: schoolClasses.id, name: schoolClasses.name, school: schools.name })
    .from(schoolClasses)
    .innerJoin(schools, eq(schools.id, schoolClasses.schoolId));

// Lọc nhiều trường thì hai trường có thể có lớp cùng tên: nhãn kèm tên trường.
const classOption = (schoolIds: string[]) => (r: { id: string; name: string; school: string }) => ({
  id: r.id,
  label: schoolIds.length > 1 ? `${r.name} - ${r.school}` : r.name,
});

// Ô tìm lớp của bộ lọc Hồ sơ học sinh: có cả lớp đã đóng, vì hồ sơ của lớp đó vẫn còn.
export async function searchClassOptions(
  schoolIds: string[],
  q: string,
): Promise<{ id: string; label: string }[]> {
  if (!schoolIds.length) return [];
  const none = searchTerms(q).every((t) => plain(NO_CLASS_OPTION.label).includes(plain(t)));
  const rows = await classOptionRows()
    .where(
      and(inArray(schoolClasses.schoolId, schoolIds), matchesEachTerm([schoolClasses.name], q)),
    )
    .orderBy(asc(schoolClasses.name), asc(schoolClasses.id))
    .limit(OPTION_LIMIT - (none ? 1 : 0));
  return [...(none ? [NO_CLASS_OPTION] : []), ...rows.map(classOption(schoolIds))];
}

export async function classLabels(
  schoolIds: string[],
  picked: string[],
): Promise<{ id: string; label: string }[]> {
  const ids = picked.filter((v) => v !== NO_CLASS);
  const rows = ids.length
    ? await classOptionRows()
        .where(and(inArray(schoolClasses.schoolId, schoolIds), inArray(schoolClasses.id, ids)))
        .orderBy(asc(schoolClasses.name), asc(schoolClasses.id))
    : [];
  return [
    ...(picked.includes(NO_CLASS) ? [NO_CLASS_OPTION] : []),
    ...rows.map(classOption(schoolIds)),
  ];
}

export type ClassInfo = {
  id: string;
  name: string;
  active: boolean;
  schoolId: string;
  schoolName: string;
};

export async function getClass(id: string): Promise<ClassInfo | null> {
  const [row] = await db
    .select({
      id: schoolClasses.id,
      name: schoolClasses.name,
      active: schoolClasses.active,
      schoolId: schoolClasses.schoolId,
      schoolName: schools.name,
    })
    .from(schoolClasses)
    .innerJoin(schools, eq(schools.id, schoolClasses.schoolId))
    .where(eq(schoolClasses.id, id));
  return row ?? null;
}

// Web học sinh đọc QR lớp: trả trường như QR trường, kèm lớp. Trường hay lớp đã đóng vẫn trả để web báo đã đóng.
export async function publicClass(id: string): Promise<{
  id: string;
  name: string;
  active: boolean;
  schoolClass: { id: string; name: string; active: boolean };
} | null> {
  const [row] = await db
    .select({
      id: schools.id,
      name: schools.name,
      active: schools.active,
      classId: schoolClasses.id,
      className: schoolClasses.name,
      classActive: schoolClasses.active,
    })
    .from(schoolClasses)
    .innerJoin(schools, eq(schools.id, schoolClasses.schoolId))
    .where(eq(schoolClasses.id, id));
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    active: row.active,
    schoolClass: { id: row.classId, name: row.className, active: row.classActive },
  };
}

const sameName = (schoolId: string, name: string) =>
  and(eq(schoolClasses.schoolId, schoolId), sql`lower(${schoolClasses.name}) = lower(${name})`);

async function nameTaken(
  executor: Tx | typeof db,
  schoolId: string,
  name: string,
  exceptId?: string,
) {
  const [row] = await executor
    .select({ id: schoolClasses.id })
    .from(schoolClasses)
    .where(and(sameName(schoolId, name), exceptId ? ne(schoolClasses.id, exceptId) : undefined));
  return Boolean(row);
}

export async function createClass(
  actor: SessionUser,
  schoolId: string,
  values: ClassFormValues,
  ip?: string | null,
): Promise<{ ok: true; id: string } | Fail> {
  const [school] = await db
    .select({ id: schools.id })
    .from(schools)
    .where(eq(schools.id, schoolId));
  if (!school) return fail("Không tìm thấy trường.", 404);
  if (await nameTaken(db, schoolId, values.name)) return NAME_TAKEN;
  return db
    .transaction(async (tx) => {
      const [row] = await tx
        .insert(schoolClasses)
        .values({ schoolId, name: values.name, source: "staff", createdBy: actor.id })
        .returning({ id: schoolClasses.id });
      await writeAudit(tx, {
        userId: actor.id,
        action: "create_class",
        targetType: "school_classes",
        targetId: row.id,
        detail: { schoolId, ...values },
        ip,
      });
      return { ok: true as const, id: row.id };
    })
    .catch(nameRace);
}

// Khoá dòng lớp rồi mới đếm: lượt tạo hồ sơ đang giữ khoá chia sẻ của lớp thì lượt này chờ, đếm ra cả hồ sơ đó.
async function lockEmptyClass(tx: Tx, id: string, inUse: string) {
  const [row] = await tx
    .select({
      schoolId: schoolClasses.schoolId,
      name: schoolClasses.name,
      source: schoolClasses.source,
    })
    .from(schoolClasses)
    .where(eq(schoolClasses.id, id))
    .for("update");
  if (!row) return NOT_FOUND;
  const [{ n }] = await tx.select({ n: count() }).from(customers).where(eq(customers.classId, id));
  return n > 0 ? fail(inUse, 409) : row;
}

// Chủ dự án chốt 2026-12-21: chỉ sửa tên, xoá lớp khi lớp không có hồ sơ, nên Đơn vị của hồ sơ không bao giờ đổi theo.
export async function updateClass(
  actor: SessionUser,
  id: string,
  values: ClassFormValues,
  ip?: string | null,
): Promise<{ ok: true } | Fail> {
  return db
    .transaction(async (tx) => {
      const before = await lockEmptyClass(tx, id, "Lớp đã có hồ sơ, không sửa được tên.");
      if ("ok" in before) return before;
      if (await nameTaken(tx, before.schoolId, values.name, id)) return NAME_TAKEN;
      await tx.update(schoolClasses).set({ name: values.name }).where(eq(schoolClasses.id, id));
      await writeAudit(tx, {
        userId: actor.id,
        action: "update_class",
        targetType: "school_classes",
        targetId: id,
        detail: { before: before.name, after: values.name },
        ip,
      });
      return { ok: true as const };
    })
    .catch(nameRace);
}

export async function deleteClass(
  actor: SessionUser,
  id: string,
  ip?: string | null,
): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx) => {
    const before = await lockEmptyClass(tx, id, "Lớp đã có hồ sơ, không xoá được.");
    if ("ok" in before) return before;
    await tx.delete(schoolClasses).where(eq(schoolClasses.id, id));
    await writeAudit(tx, {
      userId: actor.id,
      action: "delete_class",
      targetType: "school_classes",
      targetId: id,
      detail: before,
      ip,
    });
    return { ok: true as const };
  });
}

export async function setClassActive(
  actor: SessionUser,
  id: string,
  active: boolean,
  ip?: string | null,
): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(schoolClasses)
      .set({ active })
      .where(eq(schoolClasses.id, id))
      .returning({ id: schoolClasses.id });
    if (!row) return NOT_FOUND;
    await writeAudit(tx, {
      userId: actor.id,
      action: active ? "open_class" : "close_class",
      targetType: "school_classes",
      targetId: id,
      ip,
    });
    return { ok: true as const };
  });
}

const unitClass = { id: schoolClasses.id, name: schoolClasses.name, active: schoolClasses.active };

// Chủ dự án chốt 2026-12-21: Đơn vị của hồ sơ là lớp cùng tên của trường, chưa có thì tạo lớp nguồn profile.
// current: lớp hồ sơ đang thuộc; lớp đó đã đóng thì hồ sơ vẫn giữ được, chỉ không vào được lớp đã đóng khác.
export async function classForUnit(
  tx: Tx,
  schoolId: string,
  unit: string,
  current: string | null = null,
): Promise<{ ok: true; schoolClass: { id: string; name: string } | null } | Fail> {
  if (!unit) return { ok: true, schoolClass: null };
  // Khoá chia sẻ: hồ sơ cùng lớp không chờ nhau, còn sửa tên hay xoá lớp thì chờ lượt này xong.
  const find = () =>
    tx.select(unitClass).from(schoolClasses).where(sameName(schoolId, unit)).for("share");
  let [found] = await find();
  if (!found) {
    // Hai hồ sơ gõ cùng tên mới cùng lúc: lượt sau chờ lượt trước, bỏ qua lệnh thêm rồi đọc lại lớp vừa tạo.
    [found] = await tx
      .insert(schoolClasses)
      .values({ schoolId, name: unit, source: "profile" })
      .onConflictDoNothing()
      .returning(unitClass);
    if (!found) [found] = await find();
  }
  if (!found.active && found.id !== current) return fail("Lớp đã đóng.", 409, "className");
  return { ok: true, schoolClass: { id: found.id, name: found.name } };
}

// Hồ sơ tạo trước migration 0044 chỉ có chữ Đơn vị. Deploy chạy mỗi lượt: lượt sau chỉ còn hồ sơ bỏ qua.
// schoolId chỉ dùng cho test: DB local là bản chép production, test không được gắn lớp cho hồ sơ thật.
export async function backfillClasses(
  schoolId?: string,
): Promise<{ classes: number; customers: number; skipped: number }> {
  const unit = sql`btrim(regexp_replace(c.class_name, '[[:space:]]+', ' ', 'g'))`;
  const inSchool = schoolId ? sql`and c.school_id = ${schoolId}` : sql``;
  return db.transaction(async (tx) => {
    // Lớp lấy cách viết của hồ sơ tạo sớm nhất; 30 ký tự là trần tên lớp (tham số class_name của tin Zalo).
    const made = await tx.execute(sql`
      insert into school_classes (school_id, name, source)
      select distinct on (school_id, lower(unit)) school_id, unit, 'profile'
      from (select c.id, c.school_id, c.created_at, ${unit} as unit from customers c
            where c.class_id is null ${inSchool}) legacy
      where unit <> '' and char_length(unit) <= 30
      order by school_id, lower(unit), created_at, id
      on conflict do nothing
    `);
    const linked = await tx.execute(sql`
      update customers c set class_id = sc.id, class_name = sc.name
      from school_classes sc
      where c.class_id is null ${inSchool}
        and sc.school_id = c.school_id and lower(sc.name) = lower(${unit})
    `);
    const left = await tx.execute<{ n: number }>(sql`
      select count(*)::int as n from customers c where c.class_id is null ${inSchool} and ${unit} <> ''
    `);
    return {
      classes: made.rowCount ?? 0,
      customers: linked.rowCount ?? 0,
      skipped: left.rows[0].n,
    };
  });
}
