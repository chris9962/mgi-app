import { and, asc, eq, gt, lt, ne, sql } from "drizzle-orm";
import { db } from "./db/client";
import {
  customers,
  insuranceOrderCounters,
  insuranceOrderEvents,
  insuranceOrders,
  schools,
  vouchers,
} from "./db/schema";
import { writeAudit } from "./audit";
import { removeQuietly, type PhotoStore } from "./customerPhotos";
import type { Tx } from "./photoChecks";
import { getPviRoutes, pviOffNote } from "./settings";
import { deleteImage, putImage } from "./storage";
import { notifyManualOrders } from "./workerNotices";
import { formatDay, vietnamDay } from "@/lib/dates";
import {
  orderActions,
  ORDER_STATUS_LABEL,
  policyEndDate,
  PRODUCT_PRICE,
  PVI_MAX_DATE,
  statusLockedByPvi,
  studentAddress,
  type OrderAction,
  type OrderStatus,
} from "@/lib/insurance";
import type { InsuranceOrderValues } from "@/lib/insuranceForm";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";

type Fail = { ok: false; message: string; status: 400 | 403 | 404 | 409; field?: string };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});
const FORBIDDEN = fail("Không có quyền Bảo hiểm.", 403);
const NO_VOUCHER = fail("Không tìm thấy mã voucher.", 404);
const NO_ORDER = fail("Không tìm thấy đơn bảo hiểm.", 404);

export const PVI_CHANNEL = "pvi_new_order";

type Order = typeof insuranceOrders.$inferSelect;

// Khoá hồ sơ trước rồi mới khoá mã hoặc đơn, cùng thứ tự với xoá hồ sơ: hai thao tác chờ nhau, không khoá chéo.
async function lockProfile(tx: Tx, customerId: string) {
  const [row] = await tx
    .select({
      customer: customers,
      schoolName: schools.name,
      insuredGroup: schools.insuredGroup,
    })
    .from(customers)
    .innerJoin(schools, eq(schools.id, customers.schoolId))
    .where(eq(customers.id, customerId))
    .for("update", { of: customers });
  return row
    ? { ...row.customer, schoolName: row.schoolName, insuredGroup: row.insuredGroup }
    : null;
}
type Profile = NonNullable<Awaited<ReturnType<typeof lockProfile>>>;

const lockOrder = async (tx: Tx, id: string): Promise<Order | null> => {
  const [row] = await tx
    .select()
    .from(insuranceOrders)
    .where(eq(insuranceOrders.id, id))
    .for("update");
  return row ?? null;
};

const NO_ID_NUMBER = fail("Nhập CCCD của học sinh", 400, "idNumber");

// saved: số của đơn đang sửa hoặc đơn được cấp lại. Người không xem được CCCD thì không ghi đè được số đó.
const studentIdNumber = (
  actor: SessionUser | null,
  v: InsuranceOrderValues,
  saved: string,
): string | null => {
  if (v.product !== "student") return "";
  const locked = saved && actor && !can(actor, "view_id_number");
  return (locked ? saved : (v.idNumber ?? saved)) || null;
};

// Nhật ký không ghi CCCD: người đọc được nhật ký chưa chắc có quyền Xem CCCD.
const withoutIdNumber = (row: object) =>
  Object.fromEntries(Object.entries(row).filter(([key]) => key !== "idNumber"));

// Học sinh là người thụ hưởng nên đơn đứng tên học sinh. Ô mà loại bảo hiểm không hỏi thì để trống.
const orderColumns = (v: InsuranceOrderValues, profile: Profile, idNumber: string) => ({
  product: v.product,
  ...PRODUCT_PRICE[v.product],
  startDate: v.startDate,
  endDate: policyEndDate(v.startDate),
  fullName: v.fullName,
  className: v.product === "student" ? v.className : profile.className,
  schoolName: v.product === "student" ? v.schoolName : profile.schoolName,
  insuredGroup: profile.insuredGroup,
  phone: v.product === "student" ? profile.phone : v.phone,
  address: v.product === "student" ? v.address || studentAddress(v) : v.address,
  dob: v.product === "motorbike" ? null : v.dob,
  gender: v.product === "student" ? v.gender : null,
  parentName: v.product === "student" ? v.parentName : "",
  idNumber,
  householdSize: v.product === "electric" ? v.householdSize : 0,
  licensePlate: v.product === "motorbike" ? v.licensePlate : "",
  vehicleType: v.product === "motorbike" ? v.vehicleType : "",
  chassisNumber: v.product === "motorbike" ? v.chassisNumber : "",
  engineNumber: v.product === "motorbike" ? v.engineNumber : "",
});

async function nextCode(tx: Tx, now: Date): Promise<string> {
  const month = vietnamDay(now).slice(2, 7).replace("-", "");
  const [{ last }] = await tx
    .insert(insuranceOrderCounters)
    .values({ month, last: 1 })
    .onConflictDoUpdate({
      target: insuranceOrderCounters.month,
      set: { last: sql`${insuranceOrderCounters.last} + 1` },
    })
    .returning({ last: insuranceOrderCounters.last });
  return `DH-${month}-${String(last).padStart(3, "0")}`;
}

// Hai đơn cùng biển số chồng ngày là trả phí hai lần cho một xe. Chỉ cảnh báo, không chặn, như mgst-app (chốt 2026-10-21).
async function plateOverlap(
  tx: Tx,
  v: InsuranceOrderValues,
  endDate: string,
  exceptId?: string,
): Promise<Fail | null> {
  if (v.product !== "motorbike" || v.acceptOverlap) return null;
  const [o] = await tx
    .select()
    .from(insuranceOrders)
    .where(
      and(
        eq(insuranceOrders.product, "motorbike"),
        ne(insuranceOrders.status, "cancelled"),
        exceptId ? ne(insuranceOrders.id, exceptId) : undefined,
        sql`regexp_replace(${insuranceOrders.licensePlate}, '[^0-9A-Z]', '', 'g') = ${v.licensePlate.replace(/[^0-9A-Z]/g, "")}`,
        lt(insuranceOrders.startDate, endDate),
        gt(insuranceOrders.endDate, v.startDate),
      ),
    )
    .orderBy(asc(insuranceOrders.startDate))
    .limit(1);
  return o
    ? fail(
        `Biển số này đã có đơn ${o.code} của ${o.fullName}, từ ${formatDay(o.startDate)} đến ${formatDay(o.endDate)}.`,
        400,
        "acceptOverlap",
      )
    : null;
}

type Replaced = Pick<Order, "code" | "idNumber">;

const notifyPvi = (tx: Tx, id: string) => tx.execute(sql`select pg_notify(${PVI_CHANNEL}, ${id})`);

export async function createOrder(
  actor: SessionUser,
  voucherId: string,
  values: InsuranceOrderValues,
  ip: string | null,
  now = new Date(),
  replaces?: Replaced,
): Promise<{ ok: true; id: string } | Fail> {
  // Người trực Zalo OA chỉ có quyền Quản lý voucher: đọc tin nhắn mua xong tạo đơn luôn.
  if (!can(actor, "insurance") && !can(actor, "vouchers")) return FORBIDDEN;
  return insertOrder(actor, voucherId, values, ip, now, replaces);
}

const PLATE_TAKEN = fail("Biển số này đã có bảo hiểm còn hiệu lực.", 400, "licensePlate");
const sameCode = (code: string) => code.replace(/\s+/g, "").toUpperCase();

// Mã voucher chỉ đi qua tin Zalo: học sinh nhập đúng một mã của hồ sơ mới tự tạo được đơn cho mã đó.
export async function claimInsurance(
  customer: { id: string },
  voucherCode: string,
  values: InsuranceOrderValues,
  ip: string | null,
  now = new Date(),
): Promise<{ ok: true; id: string } | Fail> {
  const own = await db
    .select({ id: vouchers.id, code: vouchers.code })
    .from(vouchers)
    .where(eq(vouchers.customerId, customer.id));
  if (!own.length) return fail("Hồ sơ chưa có mã voucher.", 409);
  const voucher = own.find((v) => sameCode(v.code) === sameCode(voucherCode));
  if (!voucher) return fail("Mã voucher không đúng.", 400, "voucherCode");
  // Trùng biển số thì nhân viên xem lại trước khi tạo hợp đồng thứ hai; lỗi không nêu đơn và tên của người khác.
  const r = await insertOrder(
    null,
    voucher.id,
    values.product === "motorbike" ? { ...values, acceptOverlap: false } : values,
    ip,
    now,
  );
  return !r.ok && r.field === "acceptOverlap" ? PLATE_TAKEN : r;
}

// actor null: học sinh tự lấy bảo hiểm ở web học sinh, đơn không có tài khoản người tạo.
async function insertOrder(
  actor: SessionUser | null,
  voucherId: string,
  values: InsuranceOrderValues,
  ip: string | null,
  now: Date,
  replaces?: Replaced,
): Promise<{ ok: true; id: string } | Fail> {
  const by = actor?.id ?? null;
  const apiOn = (await getPviRoutes())[values.product] === "api";
  const status = apiOn ? "queued" : "manual_queued";
  const base = replaces ? `Cấp lại cho đơn ${replaces.code}` : by ? "Tạo đơn" : "Học sinh tạo đơn";
  const note = apiOn ? base : `${base}. ${pviOffNote(values.product)}`;
  const r = await db.transaction(async (tx) => {
    const [target] = await tx
      .select({ customerId: vouchers.customerId })
      .from(vouchers)
      .where(eq(vouchers.id, voucherId));
    const profile = target ? await lockProfile(tx, target.customerId) : null;
    if (!profile) return NO_VOUCHER;
    const [current] = await tx
      .select({ code: insuranceOrders.code })
      .from(insuranceOrders)
      .where(
        and(eq(insuranceOrders.voucherId, voucherId), ne(insuranceOrders.status, "cancelled")),
      );
    if (current) return fail(`Mã này đã có đơn ${current.code}.`, 409);
    if (values.startDate < vietnamDay(now))
      return fail("Ngày bắt đầu không được ở quá khứ.", 400, "startDate");
    const endDate = policyEndDate(values.startDate);
    if (endDate > PVI_MAX_DATE) return TOO_FAR;
    const idNumber = studentIdNumber(actor, values, replaces?.idNumber ?? "");
    if (idNumber === null) return NO_ID_NUMBER;
    const overlap = await plateOverlap(tx, values, endDate);
    if (overlap) return overlap;
    // Chủ dự án chốt 2026-12-21: form Nhận bảo hiểm của học sinh không có ô Đơn vị, đơn lấy Đơn vị của hồ sơ.
    const own =
      !actor && values.product === "student" ? { ...values, className: profile.className } : values;

    const code = await nextCode(tx, now);
    const [order] = await tx
      .insert(insuranceOrders)
      .values({
        ...orderColumns(own, profile, idNumber),
        code,
        voucherId,
        customerId: profile.id,
        status,
        createdBy: by,
      })
      .returning({ id: insuranceOrders.id });
    await tx
      .insert(insuranceOrderEvents)
      .values({ orderId: order.id, toStatus: status, userId: by, note });
    if (apiOn) await notifyPvi(tx, order.id);
    await writeAudit(tx, {
      userId: by,
      action: replaces ? "recreate_insurance_order" : "create_insurance_order",
      targetType: "insurance_orders",
      targetId: order.id,
      detail: {
        code,
        voucherId,
        customerId: profile.id,
        values: withoutIdNumber(own),
        replaces: replaces?.code,
        ...(by ? {} : { by: "student" }),
      },
      ip,
    });
    return { ok: true as const, id: order.id, code };
  });
  if (!r.ok) return r;
  // Báo sau khi đơn đã ghi: bấm vào thông báo thì đơn đã ở Chờ làm tay, như thông báo của worker.
  if (!apiOn) await notifyManualOrders([{ id: r.id, code: r.code, note }]);
  return { ok: true, id: r.id };
}

// Đơn mới cùng mã voucher nên chỉ cấp lại được khi mã chưa có đơn khác: createOrder kiểm trong transaction.
export async function recreateOrder(
  actor: SessionUser,
  id: string,
  values: InsuranceOrderValues,
  ip: string | null,
  now = new Date(),
): Promise<{ ok: true; id: string } | Fail> {
  if (!can(actor, "insurance")) return FORBIDDEN;
  const [order] = await db
    .select({
      voucherId: insuranceOrders.voucherId,
      code: insuranceOrders.code,
      status: insuranceOrders.status,
      product: insuranceOrders.product,
      idNumber: insuranceOrders.idNumber,
    })
    .from(insuranceOrders)
    .where(eq(insuranceOrders.id, id));
  if (!order) return NO_ORDER;
  if (order.status !== "cancelled") return fail("Chỉ cấp lại được đơn đã huỷ.", 409);
  if (values.product !== order.product) return fail("Cấp lại không đổi được loại bảo hiểm.", 409);
  return createOrder(actor, order.voucherId, values, ip, now, order);
}

const pviOff = (order: Order) => fail(`${pviOffNote(order.product)}.`, 409);

const blocked = (order: Order, action: OrderAction, apiOn: boolean) =>
  action === "resend" && !apiOn
    ? pviOff(order)
    : fail(
        action === "edit" && order.pviSentAt
          ? "PVI đã nhận hoặc có thể đã nhận đơn này. Huỷ đơn rồi tạo đơn khác."
          : action === "resend" && order.status === "manual_progress"
            ? "Đơn này do người khác đang làm tay."
            : `Đơn đang ở trạng thái ${ORDER_STATUS_LABEL[order.status]}. Tải lại trang để xem trạng thái mới.`,
        409,
      );

const allows = (actor: SessionUser, order: Order, action: OrderAction, apiOn: boolean) =>
  orderActions({
    ...order,
    pviSent: order.pviSentAt !== null,
    isHandler: order.handledBy === actor.id,
    apiOn,
  }).includes(action);

const TOO_FAR = fail(`Ngày kết thúc không được sau ${formatDay(PVI_MAX_DATE)}.`, 400, "startDate");

export async function updateOrder(
  actor: SessionUser,
  id: string,
  values: InsuranceOrderValues,
  ip: string | null,
  now = new Date(),
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "insurance")) return FORBIDDEN;
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({ customerId: insuranceOrders.customerId })
      .from(insuranceOrders)
      .where(eq(insuranceOrders.id, id));
    const profile = target ? await lockProfile(tx, target.customerId) : null;
    const order = profile ? await lockOrder(tx, id) : null;
    if (!profile || !order) return NO_ORDER;
    if (!allows(actor, order, "edit", true)) return blocked(order, "edit", true);
    if (values.product !== order.product)
      return fail("Không đổi được loại bảo hiểm của đơn. Huỷ đơn rồi tạo đơn khác.", 409);
    if (values.startDate !== order.startDate && values.startDate < vietnamDay(now))
      return fail("Ngày bắt đầu không được ở quá khứ.", 400, "startDate");
    const idNumber = studentIdNumber(actor, values, order.idNumber);
    if (idNumber === null) return NO_ID_NUMBER;
    const columns = orderColumns(values, profile, idNumber);
    if (columns.endDate > PVI_MAX_DATE) return TOO_FAR;
    const moved = (["licensePlate", "startDate", "endDate"] as const).some(
      (k) => columns[k] !== order[k],
    );
    const overlap = moved ? await plateOverlap(tx, values, columns.endDate, id) : null;
    if (overlap) return overlap;

    await tx
      .update(insuranceOrders)
      .set({ ...columns, updatedAt: now })
      .where(eq(insuranceOrders.id, id));
    await tx.insert(insuranceOrderEvents).values({
      orderId: id,
      fromStatus: order.status,
      toStatus: order.status,
      userId: actor.id,
      note: "Sửa thông tin đơn",
    });
    await writeAudit(tx, {
      userId: actor.id,
      action: "update_insurance_order",
      targetType: "insurance_orders",
      targetId: id,
      detail: {
        before: withoutIdNumber(
          Object.fromEntries(
            Object.keys(columns).map((k) => [k, order[k as keyof typeof columns]]),
          ),
        ),
        after: withoutIdNumber(columns),
      },
      ip,
    });
    return { ok: true as const };
  });
}

type Move = {
  action: OrderAction;
  to: OrderStatus;
  note: string;
  set?: Partial<typeof insuranceOrders.$inferInsert>;
};

async function move(
  actor: SessionUser,
  id: string,
  m: Move,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "insurance")) return FORBIDDEN;
  const routes = m.to === "queued" ? await getPviRoutes() : null;
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (!order) return NO_ORDER;
    const apiOn = routes ? routes[order.product] === "api" : true;
    if (!allows(actor, order, m.action, apiOn)) return blocked(order, m.action, apiOn);
    await tx
      .update(insuranceOrders)
      .set({ ...m.set, status: m.to, updatedAt: new Date() })
      .where(eq(insuranceOrders.id, id));
    await tx.insert(insuranceOrderEvents).values({
      orderId: id,
      fromStatus: order.status,
      toStatus: m.to,
      userId: actor.id,
      note: m.note,
    });
    if (m.to === "queued") await notifyPvi(tx, id);
    await writeAudit(tx, {
      userId: actor.id,
      action: `${m.action}_insurance_order`,
      targetType: "insurance_orders",
      targetId: id,
      detail: { code: order.code, before: order.status, after: m.to, note: m.note },
      ip,
    });
    return { ok: true as const };
  });
}

// Như mgst-app: công cụ gỡ đơn mắc, không đi theo bảng thao tác của từng trạng thái. Trang gửi kèm trạng thái đang xem để không ghi đè lượt đổi của worker hay người khác.
export async function setOrderStatus(
  actor: SessionUser,
  id: string,
  change: { from: OrderStatus; to: OrderStatus },
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "insurance_status"))
    return fail("Không có quyền Sửa trạng thái đơn bảo hiểm.", 403);
  const routes = change.to === "queued" ? await getPviRoutes() : null;
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (!order) return NO_ORDER;
    if (order.status !== change.from)
      return fail("Đơn này vừa đổi trạng thái. Tải lại trang rồi thử lại.", 409);
    if (change.to === order.status) return fail("Đơn đang ở trạng thái này rồi.", 409);
    // Huỷ phải kèm lý do: đặt tay sang Huỷ đơn thì dòng thời gian mất lý do.
    if (change.to === "cancelled") return fail("Huỷ đơn phải bấm nút Huỷ đơn để ghi lý do.", 409);
    if (statusLockedByPvi({ ...order, pviSent: order.pviSentAt !== null }))
      return fail("Đơn đã gửi PVI, không đổi bằng tay được. Huỷ rồi cấp lại.", 409);
    if (routes && routes[order.product] !== "api") return pviOff(order);
    await tx
      .update(insuranceOrders)
      .set({ status: change.to, updatedAt: new Date() })
      .where(eq(insuranceOrders.id, id));
    await tx.insert(insuranceOrderEvents).values({
      orderId: id,
      fromStatus: order.status,
      toStatus: change.to,
      userId: actor.id,
      note: "Đặt trạng thái bằng tay",
    });
    if (change.to === "queued") await notifyPvi(tx, id);
    await writeAudit(tx, {
      userId: actor.id,
      action: "set_insurance_status",
      targetType: "insurance_orders",
      targetId: id,
      detail: { code: order.code, before: order.status, after: change.to },
      ip,
    });
    return { ok: true as const };
  });
}

export const takeOrder = (actor: SessionUser, id: string, ip: string | null) =>
  move(
    actor,
    id,
    {
      action: "take",
      to: "manual_progress",
      note: "Nhận làm tay",
      set: { handledBy: actor.id },
    },
    ip,
  );

// Extension tạo đơn trên PVI 360 xong (việc #116): đơn chờ người có quyền ký, số đơn PVI ghi vào cột số giấy chứng nhận như luồng API đối tác.
export const submitOrder = (
  actor: SessionUser,
  id: string,
  policyNumber: string,
  ip: string | null,
) =>
  move(
    actor,
    id,
    {
      action: "submit",
      to: "awaiting_approval",
      note: `Đã tạo đơn trên PVI 360: ${policyNumber}`,
      set: { policyNumber },
    },
    ip,
  );

export const toManual = (actor: SessionUser, id: string, ip: string | null) =>
  move(
    actor,
    id,
    {
      action: "manual",
      to: "manual_queued",
      note: "Chuyển sang làm tay",
      set: { handledBy: null },
    },
    ip,
  );

// Gửi lại dùng đúng mã giao dịch cũ: PVI đã có đơn thì báo trùng mã, không tạo hợp đồng thứ hai.
export const resendOrder = (actor: SessionUser, id: string, ip: string | null) =>
  move(
    actor,
    id,
    {
      action: "resend",
      to: "queued",
      note: "Gửi lại PVI",
      set: { handledBy: null, pviAttempts: 0 },
    },
    ip,
  );

// Đơn đã hỏi giấy nhiều lần trước khi huỷ vẫn phải được hỏi tiếp để có số đối soát với PVI.
export const cancelOrder = (actor: SessionUser, id: string, reason: string, ip: string | null) =>
  move(
    actor,
    id,
    { action: "cancel", to: "cancelled", note: reason, set: { certificateAttempts: 0 } },
    ip,
  );

const certificateStore: Pick<PhotoStore, "put" | "remove"> = {
  put: (bytes) => putImage(bytes, "certificates"),
  remove: deleteImage,
};

export async function finishOrder(
  actor: SessionUser,
  id: string,
  input: { policyNumber: string; photo: Uint8Array },
  ip: string | null,
  store = certificateStore,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "insurance")) return FORBIDDEN;
  const put = await store.put(input.photo);
  if (!put.ok) return fail(put.message, 400, "file");
  const drop = () => removeQuietly(store, [put.key]);
  const r = await move(
    actor,
    id,
    {
      action: "finish",
      to: "done",
      note: `Số giấy chứng nhận ${input.policyNumber}`,
      set: { policyNumber: input.policyNumber, certificateKey: put.key, handledBy: actor.id },
    },
    ip,
  ).catch(async (e) => {
    await drop();
    throw e;
  });
  if (!r.ok) await drop();
  return r;
}
