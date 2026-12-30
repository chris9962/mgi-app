import { and, count, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "./db/client";
import {
  bankPhotoSlots,
  customerBanks,
  customers,
  giftClaims,
  proofPhotos,
  reviewEvents,
  schools,
  vouchers,
  wards,
} from "./db/schema";
import { writeAudit } from "./audit";
import { queuePhotoChecks, type Tx } from "./photoChecks";
import { deleteImage, putImage, type PutResult } from "./storage";
import { syncCustomerStatus } from "./customerStatus";
import { voucherCode, voucherSecret } from "./voucher";
import { queueVoucherMessage } from "./zalo/queue";
import { voucherPhone } from "@/lib/customerForm";
import { reviewsBank } from "@/lib/permissions";
import type { CustomerBankStatus } from "@/lib/studentState";
import type { SessionUser } from "@/lib/types";

type Fail = { ok: false; message: string; status: 400 | 404 | 409 | 500; field?: string };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});
const NOT_FOUND = fail("Không tìm thấy ngân hàng của hồ sơ.", 404);
const TAKEN = fail("Ngân hàng này đã có người đánh dấu. Tải lại trang để xem kết quả mới.", 409);
const STALE_PHOTOS = fail("Ảnh vừa được thay. Tải lại trang để xem ảnh mới.", 409);

const VOUCHER_TRIES = 5;

const isCodeTaken = (e: unknown): boolean => {
  const err = (e as { cause?: unknown })?.cause ?? e;
  const pg = err as { code?: string; constraint?: string };
  return pg.code === "23505" && pg.constraint === "vouchers_code_unique";
};

export type ReviewInput = {
  customerBankId: string;
  result: "passed" | "failed";
  expected: CustomerBankStatus;
  photos?: string[];
  reason?: string;
};

async function targetOf(actor: SessionUser, customerBankId: string) {
  const [row] = await db
    .select({
      customerId: customerBanks.customerId,
      bankId: customerBanks.bankId,
      guideId: customerBanks.guideId,
      status: customerBanks.status,
    })
    .from(customerBanks)
    .where(eq(customerBanks.id, customerBankId));
  return row && reviewsBank(actor, row.bankId) ? row : null;
}

const transitionError = (from: CustomerBankStatus): Fail =>
  from === "passed"
    ? fail("Ngân hàng đã Đạt, không đổi được kết quả.", 409)
    : from === "selected"
      ? fail("Học sinh chưa gửi kiểm tra.", 409)
      : fail("Ngân hàng đã Không đạt, chỉ đổi được sang Đạt.", 409);

export async function reviewCustomerBank(
  actor: SessionUser,
  input: ReviewInput,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  const target = await targetOf(actor, input.customerBankId);
  if (!target) return NOT_FOUND;
  return db.transaction(async (tx) => {
    // Khoá dòng hồ sơ trước: hai người kiểm hai ngân hàng của một học sinh không cùng cấp voucher, không tạo hai tin Zalo.
    const [c] = await tx
      .select({
        id: customers.id,
        fullName: customers.fullName,
        phone: customers.phone,
        parentPhone: customers.parentPhone,
        dob: customers.dob,
        status: customers.status,
        firstPassedAt: customers.firstPassedAt,
        schoolName: schools.name,
        wardCode: schools.wardCode,
        provinceCode: wards.provinceCode,
      })
      .from(customers)
      .innerJoin(schools, eq(schools.id, customers.schoolId))
      .innerJoin(wards, eq(wards.code, schools.wardCode))
      .where(eq(customers.id, target.customerId))
      .for("update", { of: customers });
    const [row] = await tx
      .select({ status: customerBanks.status })
      .from(customerBanks)
      .where(eq(customerBanks.id, input.customerBankId));
    if (row.status !== input.expected) return TAKEN;
    const from = row.status;
    if (!(from === "pending" || (from === "failed" && input.result === "passed")))
      return transitionError(from);
    // Đạt cấp voucher, voucher đã gửi không thu lại được: như luật duyệt số tiền của mgst-app, người kiểm phải thấy đúng ảnh đang dùng. Thay ảnh khoá cùng dòng hồ sơ nên không lọt giữa hai câu.
    if (input.result === "passed" && input.photos) {
      const current = await tx
        .select({ id: proofPhotos.id })
        .from(proofPhotos)
        .where(
          and(eq(proofPhotos.customerBankId, input.customerBankId), isNull(proofPhotos.replacedAt)),
        );
      const seen = new Set(input.photos);
      if (current.length !== seen.size || current.some((ph) => !seen.has(ph.id)))
        return STALE_PHOTOS;
    }
    // Từ 2026-12-10: ngân hàng Đạt đầu không cấp mã; mỗi ngân hàng Đạt sau đó một mã, kể cả ví.
    const otherPassed =
      input.result === "passed"
        ? await tx
            .select({ id: customerBanks.id })
            .from(customerBanks)
            .where(
              and(
                eq(customerBanks.customerId, c.id),
                eq(customerBanks.status, "passed"),
                ne(customerBanks.id, input.customerBankId),
              ),
            )
        : [];
    // Ngân hàng trả về Chờ kiểm tra rồi Đạt lại không được cấp thừa mã (chốt 2026-12-30). Mã trước 2026-12-10 không gắn ngân hàng nên không tính.
    const bankVouchers = otherPassed.length
      ? await tx
          .select({ id: vouchers.id })
          .from(vouchers)
          .innerJoin(customerBanks, eq(customerBanks.id, vouchers.customerBankId))
          .where(eq(customerBanks.customerId, c.id))
      : [];
    const issue = otherPassed.length > bankVouchers.length;
    const secret = voucherSecret();
    if (issue && !secret)
      return fail("Máy chủ chưa cài khoá voucher (VOUCHER_SECRET), chưa đánh dấu Đạt được.", 500);

    const now = new Date();
    const failReason = input.result === "failed" ? (input.reason ?? "") : "";
    const updated = await tx
      .update(customerBanks)
      .set({ status: input.result, reviewedAt: now, reviewedBy: actor.id, failReason })
      .where(and(eq(customerBanks.id, input.customerBankId), eq(customerBanks.status, from)))
      .returning({ id: customerBanks.id });
    if (!updated.length) return TAKEN;
    await tx.insert(reviewEvents).values({
      customerBankId: input.customerBankId,
      userId: actor.id,
      result: input.result,
      previousResult: from === "pending" ? null : from,
    });

    if (input.result === "passed" && !c.firstPassedAt)
      await tx.update(customers).set({ firstPassedAt: now }).where(eq(customers.id, c.id));
    let code: string | undefined;
    if (issue) {
      const voucherInput = {
        customerId: c.id,
        provinceCode: c.provinceCode,
        wardCode: c.wardCode,
        schoolName: c.schoolName,
        fullName: c.fullName,
      };
      // Mã thứ n của học sinh bắt đầu từ lượt n: mã trước của chính học sinh đã dùng các lượt nhỏ hơn.
      const [{ issued }] = await tx
        .select({ issued: count() })
        .from(vouchers)
        .where(eq(vouchers.customerId, c.id));
      let voucherId = "";
      for (let attempt = 0; ; attempt++) {
        const candidate = voucherCode(voucherInput, secret!, issued + attempt);
        // Savepoint: mã trùng thì chỉ lượt ghi voucher bị huỷ, transaction đánh dấu chạy tiếp với lượt sinh kế tiếp.
        const inserted = await tx
          .transaction(async (sp) => {
            const [v] = await sp
              .insert(vouchers)
              .values({
                code: candidate,
                customerId: c.id,
                customerBankId: input.customerBankId,
                issuedAt: now,
              })
              .returning({ id: vouchers.id });
            voucherId = v.id;
            return true;
          })
          .catch((e: unknown) => {
            if (attempt + 1 < VOUCHER_TRIES && isCodeTaken(e)) return false;
            throw e;
          });
        if (inserted) {
          code = candidate;
          break;
        }
      }
      await queueVoucherMessage(tx, c.id, voucherId, voucherPhone(c));
    }

    await syncCustomerStatus(tx, c.id);
    await writeAudit(tx, {
      userId: actor.id,
      action: "review_customer_bank",
      targetType: "customer_banks",
      targetId: input.customerBankId,
      detail: { from, to: input.result, voucher: code ?? null, reason: failReason || null },
      ip,
    });
    return { ok: true as const };
  });
}

// Chủ dự án chốt 2026-12-30: ngân hàng đã có voucher hoặc đã chuyển quà thì không trả về Chờ kiểm tra.
export async function reopenBlocks(
  ex: Pick<Tx, "select">,
  customerId: string,
): Promise<{ id: string; reason: "voucher" | "gift" }[]> {
  const rows = await ex
    .select({
      id: customerBanks.id,
      voucherId: vouchers.id,
      bankPaidAt: customerBanks.giftPaidAt,
      claimPaidAt: giftClaims.paidAt,
    })
    .from(customerBanks)
    .leftJoin(vouchers, eq(vouchers.customerBankId, customerBanks.id))
    .leftJoin(
      giftClaims,
      and(
        eq(giftClaims.customerId, customerBanks.customerId),
        eq(giftClaims.bankId, customerBanks.bankId),
      ),
    )
    .where(eq(customerBanks.customerId, customerId));
  return rows
    .filter((r) => r.voucherId || r.bankPaidAt || r.claimPaidAt)
    .map((r) => ({ id: r.id, reason: r.voucherId ? "voucher" : "gift" }));
}

export async function reopenCustomerBank(
  actor: SessionUser,
  customerBankId: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  const target = await targetOf(actor, customerBankId);
  if (!target) return NOT_FOUND;
  return db.transaction(async (tx) => {
    await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, target.customerId))
      .for("update");
    // Đánh dấu chuyển quà chỉ khoá dòng ngân hàng hoặc dòng khai, không khoá hồ sơ: khoá cả hai để hai thao tác chờ nhau.
    const [row] = await tx
      .select({
        status: customerBanks.status,
        reviewedAt: customerBanks.reviewedAt,
        reviewedBy: customerBanks.reviewedBy,
      })
      .from(customerBanks)
      .where(eq(customerBanks.id, customerBankId))
      .for("update");
    if (!row) return NOT_FOUND;
    await tx
      .select({ id: giftClaims.id })
      .from(giftClaims)
      .where(
        and(eq(giftClaims.customerId, target.customerId), eq(giftClaims.bankId, target.bankId)),
      )
      .for("update");
    if (row.status !== "passed")
      return fail("Ngân hàng không còn Đạt. Tải lại trang để xem kết quả mới.", 409);
    const block = (await reopenBlocks(tx, target.customerId)).find((b) => b.id === customerBankId);
    if (block)
      return block.reason === "voucher"
        ? fail("Ngân hàng đã có voucher, không trả về Chờ kiểm tra được.", 409)
        : fail("Ngân hàng đã chuyển quà, không trả về Chờ kiểm tra được.", 409);
    await tx
      .update(customerBanks)
      .set({ status: "pending", reviewedAt: null, reviewedBy: null })
      .where(eq(customerBanks.id, customerBankId));
    await syncCustomerStatus(tx, target.customerId);
    await writeAudit(tx, {
      userId: actor.id,
      action: "reopen_customer_bank",
      targetType: "customer_banks",
      targetId: customerBankId,
      detail: {
        from: row.status,
        to: "pending",
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        reviewedBy: row.reviewedBy,
      },
      ip,
    });
    return { ok: true as const };
  });
}

export async function saveNote(
  actor: SessionUser,
  customerBankId: string,
  note: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  const target = await targetOf(actor, customerBankId);
  if (!target) return NOT_FOUND;
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ note: customerBanks.note })
      .from(customerBanks)
      .where(eq(customerBanks.id, customerBankId))
      .for("update");
    await tx.update(customerBanks).set({ note }).where(eq(customerBanks.id, customerBankId));
    await writeAudit(tx, {
      userId: actor.id,
      action: "save_review_note",
      targetType: "customer_banks",
      targetId: customerBankId,
      detail: { before: before.note, after: note },
      ip,
    });
    return { ok: true as const };
  });
}

export type AdminPhotoStore = {
  put: (bytes: Uint8Array) => Promise<PutResult>;
  remove: (key: string) => Promise<void>;
};

const s3AdminPhotoStore: AdminPhotoStore = {
  put: (bytes) => putImage(bytes, "proofs"),
  remove: deleteImage,
};

// Ảnh thay thế đi qua putImage như ảnh học sinh: kiểm chữ ký file, đổi WebP; ảnh cũ giữ lại với replaced_at.
export async function replacePhoto(
  actor: SessionUser,
  input: { customerBankId: string; slotId: string },
  bytes: Uint8Array,
  ip: string | null,
  store: AdminPhotoStore = s3AdminPhotoStore,
): Promise<{ ok: true } | Fail> {
  const target = await targetOf(actor, input.customerBankId);
  if (!target) return NOT_FOUND;
  const [slot] = await db
    .select({ id: bankPhotoSlots.id })
    .from(bankPhotoSlots)
    .where(
      and(
        eq(bankPhotoSlots.id, input.slotId),
        eq(bankPhotoSlots.guideId, target.guideId),
        isNull(bankPhotoSlots.removedAt),
      ),
    );
  if (!slot) return fail("Không tìm thấy khung ảnh.", 404, "slotId");
  if (target.status !== "pending" && target.status !== "failed")
    return target.status === "passed"
      ? fail("Ngân hàng đã Đạt, không thay được ảnh.", 409)
      : transitionError(target.status);

  const up = await store.put(bytes);
  if (!up.ok) return fail(up.message, 400, "file");
  const r = await db.transaction(async (tx) => {
    await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, target.customerId))
      .for("update");
    const [row] = await tx
      .select({ status: customerBanks.status })
      .from(customerBanks)
      .where(eq(customerBanks.id, input.customerBankId));
    if (row.status === "passed") return fail("Ngân hàng đã Đạt, không thay được ảnh.", 409);
    const now = new Date();
    const old = await tx
      .update(proofPhotos)
      .set({ replacedAt: now })
      .where(
        and(
          eq(proofPhotos.customerBankId, input.customerBankId),
          eq(proofPhotos.slotId, input.slotId),
          isNull(proofPhotos.replacedAt),
        ),
      )
      .returning({ id: proofPhotos.id });
    const [created] = await tx
      .insert(proofPhotos)
      .values({
        customerBankId: input.customerBankId,
        slotId: input.slotId,
        s3Key: up.key,
        sizeBytes: up.size,
        uploadedBy: actor.id,
      })
      .returning({ id: proofPhotos.id });
    const [checked] = await tx
      .select({ n: count() })
      .from(bankPhotoSlots)
      .where(
        and(
          eq(bankPhotoSlots.guideId, target.guideId),
          isNull(bankPhotoSlots.removedAt),
          or(eq(bankPhotoSlots.checkName, true), eq(bankPhotoSlots.checkCode, true)),
        ),
      );
    if (checked.n > 0) await queuePhotoChecks(tx, [input.customerBankId]);
    await writeAudit(tx, {
      userId: actor.id,
      action: "replace_photo",
      targetType: "customer_banks",
      targetId: input.customerBankId,
      detail: { slotId: input.slotId, replaced: old.map((o) => o.id), photoId: created.id },
      ip,
    });
    return { ok: true as const };
  });
  if (!r.ok)
    await store
      .remove(up.key)
      .catch((e) => console.error("[review] không xoá được ảnh thay thế trên S3:", up.key, e));
  return r;
}
