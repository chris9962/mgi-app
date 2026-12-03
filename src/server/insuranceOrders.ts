import { and, asc, eq, gt, lt, ne, sql } from "drizzle-orm";
import { db } from "./db/client";
import {
  customerBanks,
  customers,
  insuranceOrderCounters,
  insuranceOrderEvents,
  insuranceOrders,
  schools,
  vouchers,
} from "./db/schema";
import { writeAudit } from "./audit";
import { writeCustomerInfo, type CustomerInfoPatch } from "./customerDetail";
import { removeQuietly, type PhotoStore } from "./customerPhotos";
import type { Tx } from "./photoChecks";
import { deleteImage, putImage } from "./storage";
import { formatDay, vietnamDay } from "@/lib/dates";
import {
  hasPviApi,
  orderActions,
  ORDER_STATUS_LABEL,
  policyEndDate,
  PRODUCT_PRICE,
  PVI_MAX_DATE,
  statusLockedByPvi,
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
    .select({ customer: customers, schoolName: schools.name })
    .from(customers)
    .innerJoin(schools, eq(schools.id, customers.schoolId))
    .where(eq(customers.id, customerId))
    .for("update", { of: customers });
  return row ? { ...row.customer, schoolName: row.schoolName } : null;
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

const profilePatch = (v: InsuranceOrderValues): CustomerInfoPatch =>
  v.product === "student"
    ? { fullName: v.fullName, className: v.className }
    : {
        fullName: v.fullName,
        parentPhone: v.parentPhone,
        address: v.address,
        ...(v.product === "electric" ? { dob: v.dob } : {}),
      };

// Học sinh là người thụ hưởng nên đơn đứng tên học sinh. Ô mà loại bảo hiểm không hỏi thì để trống.
const orderColumns = (v: InsuranceOrderValues, profile: Profile) => ({
  product: v.product,
  ...PRODUCT_PRICE[v.product],
  startDate: v.startDate,
  endDate: policyEndDate(v.startDate),
  fullName: v.fullName,
  className: v.product === "student" ? v.className : profile.className,
  schoolName: profile.schoolName,
  phone: v.product === "student" ? profile.parentPhone : v.parentPhone,
  address: v.product === "student" ? "" : v.address,
  dob: v.product === "electric" ? v.dob : null,
  householdSize: v.product === "electric" ? v.householdSize : 0,
  licensePlate: v.product === "motorbike" ? v.licensePlate : "",
  vehicleType: v.product === "motorbike" ? v.vehicleType : "",
  chassisNumber: v.product === "motorbike" ? v.chassisNumber : "",
  engineNumber: v.product === "motorbike" ? v.engineNumber : "",
});

// Phụ huynh báo thông tin sai thì nhân viên sửa ngay ở hộp này; hồ sơ phải khớp đơn nên ghi lại cả hai.
async function applyToProfile(tx: Tx, profile: Profile, values: InsuranceOrderValues) {
  const patch = profilePatch(values);
  const changed = (Object.keys(patch) as (keyof CustomerInfoPatch)[]).filter(
    (k) => patch[k] !== profile[k],
  );
  if (!changed.length) return null;
  const rows = await tx
    .select()
    .from(customerBanks)
    .where(eq(customerBanks.customerId, profile.id));
  await writeCustomerInfo(tx, profile, rows, patch);
  return {
    before: Object.fromEntries(changed.map((k) => [k, profile[k]])),
    after: Object.fromEntries(changed.map((k) => [k, patch[k]])),
  };
}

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

const notifyPvi = (tx: Tx, id: string) => tx.execute(sql`select pg_notify(${PVI_CHANNEL}, ${id})`);

export async function createOrder(
  actor: SessionUser,
  voucherId: string,
  values: InsuranceOrderValues,
  ip: string | null,
  now = new Date(),
  replaces?: string,
): Promise<{ ok: true; id: string } | Fail> {
  // Người trực Zalo OA chỉ có quyền Quản lý voucher: đọc tin nhắn mua xong tạo đơn luôn.
  if (!can(actor, "insurance") && !can(actor, "vouchers")) return FORBIDDEN;
  return insertOrder(actor.id, voucherId, values, ip, now, replaces);
}

const PLATE_TAKEN = fail("Biển số này đã có bảo hiểm còn hiệu lực.", 400, "licensePlate");
const sameCode = (code: string) => code.replace(/\s+/g, "").toUpperCase();

// Mã voucher chỉ đi qua tin Zalo của phụ huynh: học sinh nhập đúng mã của hồ sơ mới tự tạo được đơn.
export async function claimInsurance(
  customer: { id: string },
  voucherCode: string,
  values: InsuranceOrderValues,
  ip: string | null,
  now = new Date(),
): Promise<{ ok: true; id: string } | Fail> {
  const [voucher] = await db
    .select({ id: vouchers.id, code: vouchers.code })
    .from(vouchers)
    .where(eq(vouchers.customerId, customer.id));
  if (!voucher) return fail("Hồ sơ chưa có mã voucher.", 409);
  if (sameCode(voucherCode) !== sameCode(voucher.code))
    return fail("Mã voucher không đúng.", 400, "voucherCode");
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

// by null: học sinh tự lấy bảo hiểm ở web học sinh, đơn không có tài khoản người tạo.
async function insertOrder(
  by: string | null,
  voucherId: string,
  values: InsuranceOrderValues,
  ip: string | null,
  now: Date,
  replaces?: string,
): Promise<{ ok: true; id: string } | Fail> {
  return db.transaction(async (tx) => {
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
    const overlap = await plateOverlap(tx, values, endDate);
    if (overlap) return overlap;

    const profileChange = await applyToProfile(tx, profile, values);
    const code = await nextCode(tx, now);
    const status: OrderStatus = hasPviApi(values.product) ? "queued" : "manual_queued";
    const [order] = await tx
      .insert(insuranceOrders)
      .values({
        ...orderColumns(values, profile),
        code,
        voucherId,
        customerId: profile.id,
        status,
        createdBy: by,
      })
      .returning({ id: insuranceOrders.id });
    await tx.insert(insuranceOrderEvents).values({
      orderId: order.id,
      toStatus: status,
      userId: by,
      note: replaces ? `Cấp lại cho đơn ${replaces}` : by ? "Tạo đơn" : "Học sinh tạo đơn",
    });
    if (status === "queued") await notifyPvi(tx, order.id);
    await writeAudit(tx, {
      userId: by,
      action: replaces ? "recreate_insurance_order" : "create_insurance_order",
      targetType: "insurance_orders",
      targetId: order.id,
      detail: {
        code,
        voucherId,
        customerId: profile.id,
        values,
        profile: profileChange,
        replaces,
        ...(by ? {} : { by: "student" }),
      },
      ip,
    });
    return { ok: true as const, id: order.id };
  });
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
    })
    .from(insuranceOrders)
    .where(eq(insuranceOrders.id, id));
  if (!order) return NO_ORDER;
  if (order.status !== "cancelled") return fail("Chỉ cấp lại được đơn đã huỷ.", 409);
  if (values.product !== order.product) return fail("Cấp lại không đổi được loại bảo hiểm.", 409);
  return createOrder(actor, order.voucherId, values, ip, now, order.code);
}

const blocked = (order: Order, action: OrderAction) =>
  fail(
    action === "edit" && order.pviSentAt
      ? "PVI đã nhận hoặc có thể đã nhận đơn này. Huỷ đơn rồi tạo đơn khác."
      : action === "resend" && order.status === "manual_progress"
        ? "Đơn này do người khác đang làm tay."
        : `Đơn đang ở trạng thái ${ORDER_STATUS_LABEL[order.status]}. Tải lại trang để xem trạng thái mới.`,
    409,
  );

const allows = (actor: SessionUser, order: Order, action: OrderAction) =>
  orderActions({
    ...order,
    pviSent: order.pviSentAt !== null,
    isHandler: order.handledBy === actor.id,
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
    if (!allows(actor, order, "edit")) return blocked(order, "edit");
    if (values.product !== order.product)
      return fail("Không đổi được loại bảo hiểm của đơn. Huỷ đơn rồi tạo đơn khác.", 409);
    if (values.startDate !== order.startDate && values.startDate < vietnamDay(now))
      return fail("Ngày bắt đầu không được ở quá khứ.", 400, "startDate");
    const columns = orderColumns(values, profile);
    if (columns.endDate > PVI_MAX_DATE) return TOO_FAR;
    const moved = (["licensePlate", "startDate", "endDate"] as const).some(
      (k) => columns[k] !== order[k],
    );
    const overlap = moved ? await plateOverlap(tx, values, columns.endDate, id) : null;
    if (overlap) return overlap;

    const profileChange = await applyToProfile(tx, profile, values);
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
        before: Object.fromEntries(
          Object.keys(columns).map((k) => [k, order[k as keyof typeof columns]]),
        ),
        after: columns,
        profile: profileChange,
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
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (!order) return NO_ORDER;
    if (!allows(actor, order, m.action)) return blocked(order, m.action);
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
    if (change.to === "queued" && !hasPviApi(order.product))
      return fail("Đơn này không gửi PVI, đặt về Chờ tạo thì không worker nào lấy đơn.", 409);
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

// Gửi lại dùng đúng mã giao dịch cũ: PVI đã có đơn thì trả -555, không tạo hợp đồng thứ hai.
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
