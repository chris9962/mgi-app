import { and, eq, inArray, isNull } from "drizzle-orm";
import { photosEditable, type CustomerBankStatus } from "@/lib/studentState";
import { syncCustomerStatus } from "./customerStatus";
import { queuePhotoChecks } from "./photoChecks";
import { db } from "./db/client";
import { bankPhotoSlots, customerBanks, customers, proofPhotos, schools } from "./db/schema";
import { deleteImage, presignGet, putImage, type PutResult } from "./storage";
import type { Customer } from "./customers";

export type PhotoStore = {
  put: (bytes: Uint8Array) => Promise<PutResult>;
  remove: (key: string) => Promise<void>;
  signGet: (key: string, downloadName?: string) => Promise<string>;
};

// Học sinh ở lâu trên B3 trong lúc mở tài khoản ở app ngân hàng; link xem ảnh sống 1 giờ, web lấy link mới mỗi lần quay lại.
export const s3PhotoStore: PhotoStore = {
  put: (bytes) => putImage(bytes, "proofs"),
  remove: deleteImage,
  signGet: (key, downloadName) => presignGet(key, 3600, downloadName),
};

type Fail = { ok: false; message: string; status: 400 | 404 | 409; field?: string };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});
const LOCKED = fail("Ngân hàng đã kiểm tra xong.", 409);
const NO_SLOT = fail("Không tìm thấy khung ảnh.", 404);

type Executor = Pick<typeof db, "select">;
export type PhotoTarget = { customerBankId: string; slotId: string };
type Target = { status: CustomerBankStatus; checked: boolean };

// Dòng ngân hàng phải là của học sinh; khung phải thuộc đúng hướng dẫn của dòng đó và chưa bỏ. DB không ràng buộc được điều này.
async function targetOf(ex: Executor, customerId: string, t: PhotoTarget): Promise<Target | null> {
  const [row] = await ex
    .select({
      status: customerBanks.status,
      checkName: bankPhotoSlots.checkName,
      checkCode: bankPhotoSlots.checkCode,
    })
    .from(customerBanks)
    .innerJoin(
      bankPhotoSlots,
      and(
        eq(bankPhotoSlots.guideId, customerBanks.guideId),
        eq(bankPhotoSlots.id, t.slotId),
        isNull(bankPhotoSlots.removedAt),
      ),
    )
    .where(and(eq(customerBanks.id, t.customerBankId), eq(customerBanks.customerId, customerId)));
  return row ? { status: row.status, checked: row.checkName || row.checkCode } : null;
}

export async function removeQuietly(store: Pick<PhotoStore, "remove">, keys: string[]) {
  for (const key of keys)
    await store
      .remove(key)
      .catch((e) => console.error("[photos] không xoá được ảnh trên S3:", key, e));
}

// Kiểm trước khi ghi S3 để request bị từ chối không để lại object; kiểm lại trong transaction vì hồ sơ có thể đổi lúc đang ghi.
export async function uploadPhoto(
  customer: Customer,
  input: PhotoTarget,
  bytes: Uint8Array,
  store = s3PhotoStore,
): Promise<{ ok: true } | Fail> {
  const early = await targetOf(db, customer.id, input);
  if (!early) return NO_SLOT;
  if (!photosEditable(early.status)) return LOCKED;
  const up = await store.put(bytes);
  if (!up.ok) return fail(up.message, 400, "file");
  const r = await db
    .transaction(async (tx) => {
      // Khoá hồ sơ: Gửi kiểm tra, nhân viên bấm Đạt hay lần gửi khác cùng khung chạy cùng lúc thì một bên chờ, khung chỉ còn một ảnh.
      await tx
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, customer.id))
        .for("update");
      const target = await targetOf(tx, customer.id, input);
      if (!target) return NO_SLOT;
      if (!photosEditable(target.status)) return LOCKED;
      const old = await tx
        .delete(proofPhotos)
        .where(
          and(
            eq(proofPhotos.customerBankId, input.customerBankId),
            eq(proofPhotos.slotId, input.slotId),
            isNull(proofPhotos.replacedAt),
          ),
        )
        .returning({ key: proofPhotos.s3Key });
      await tx.insert(proofPhotos).values({
        customerBankId: input.customerBankId,
        slotId: input.slotId,
        s3Key: up.key,
        sizeBytes: up.size,
      });
      // Dòng đang chọn xếp lượt kiểm lúc Gửi kiểm tra; dòng đã gửi thì ảnh mới phải được kiểm lại.
      if (target.status === "pending" && target.checked)
        await queuePhotoChecks(tx, [input.customerBankId]);
      return { ok: true as const, oldKeys: old.map((o) => o.key) };
    })
    .catch(async (e) => {
      await removeQuietly(store, [up.key]);
      throw e;
    });
  // Xoá ảnh cũ sau commit: transaction lỗi thì ảnh cũ vẫn còn nguyên trên S3.
  await removeQuietly(store, r.ok ? r.oldKeys : [up.key]);
  return r.ok ? { ok: true } : r;
}

export async function cancelBanks(
  customer: Customer,
  store = s3PhotoStore,
): Promise<{ ok: true } | Fail> {
  const r = await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: customers.status, schoolActive: schools.active })
      .from(customers)
      .innerJoin(schools, eq(schools.id, customers.schoolId))
      .where(eq(customers.id, customer.id))
      .for("update", { of: customers });
    if (!current) return fail("Hồ sơ không ở bước mở tài khoản.", 409);
    const selected = await tx
      .select({ id: customerBanks.id })
      .from(customerBanks)
      .where(and(eq(customerBanks.customerId, customer.id), eq(customerBanks.status, "selected")));
    // Chỉ bỏ dòng đang chọn; dòng đã gửi kiểm tra giữ nguyên.
    if (!selected.length) return fail("Hồ sơ không ở bước mở tài khoản.", 409);
    // Trường đã đóng thì bỏ chỗ là mất luôn, không chọn lại được.
    if (!current.schoolActive) return fail("Trường đã đóng.", 409);
    const ids = selected.map((s) => s.id);
    // Đọc khoá ảnh trước khi xoá: xoá dòng ngân hàng thì cascade xoá luôn dòng ảnh.
    const keys = ids.length
      ? (
          await tx
            .select({ key: proofPhotos.s3Key })
            .from(proofPhotos)
            .where(inArray(proofPhotos.customerBankId, ids))
        ).map((p) => p.key)
      : [];
    await tx.delete(customerBanks).where(inArray(customerBanks.id, ids));
    await syncCustomerStatus(tx, customer.id);
    return { ok: true as const, keys };
  });
  if (!r.ok) return r;
  await removeQuietly(store, r.keys);
  return { ok: true };
}
