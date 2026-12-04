import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "./db/client";
import { customerLoginLinks, customerSessions } from "./db/schema";
import { writeAudit } from "./audit";
import { hashToken } from "./auth/session";
import { lockCustomer } from "./customerDetail";
import { LOGIN_LINK_DAYS } from "./customerSessions";
import { can } from "@/lib/permissions";
import { studentLoginLink } from "@/lib/links";
import type { SessionUser } from "@/lib/types";

type Fail = { ok: false; message: string; status: 404 | 409 };
const NOT_FOUND: Fail = { ok: false, message: "Không tìm thấy hồ sơ.", status: 404 };

export async function revokeCustomerSession(
  actor: SessionUser,
  customerId: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "customers")) return NOT_FOUND;
  return db.transaction(async (tx) => {
    if (!(await lockCustomer(tx, actor, customerId))) return NOT_FOUND;
    const revoked = await tx
      .update(customerSessions)
      .set({ revokedAt: new Date(), revokedBy: actor.id })
      .where(and(eq(customerSessions.customerId, customerId), isNull(customerSessions.revokedAt)))
      .returning({ id: customerSessions.id });
    if (!revoked.length)
      return { ok: false as const, message: "Học sinh chưa đăng nhập.", status: 409 as const };
    await writeAudit(tx, {
      userId: actor.id,
      action: "revoke_customer_session",
      targetType: "customers",
      targetId: customerId,
      detail: { sessionId: revoked[0].id },
      ip,
    });
    return { ok: true as const };
  });
}

// DB chỉ giữ băm của mã: nhân viên thấy link một lần trong hộp, đóng hộp thì phải tạo link mới.
export async function createLoginLink(
  actor: SessionUser,
  customerId: string,
  ip: string | null,
): Promise<{ ok: true; url: string; expiresAt: Date; parentPhone: string } | Fail> {
  if (!can(actor, "customers")) return NOT_FOUND;
  return db.transaction(async (tx) => {
    const locked = await lockCustomer(tx, actor, customerId);
    if (!locked) return NOT_FOUND;
    const now = new Date();
    await tx
      .update(customerLoginLinks)
      .set({ expiresAt: now })
      .where(
        and(
          eq(customerLoginLinks.customerId, customerId),
          isNull(customerLoginLinks.usedAt),
          gt(customerLoginLinks.expiresAt, now),
        ),
      );
    const code = randomBytes(15).toString("base64url");
    const expiresAt = new Date(now.getTime() + LOGIN_LINK_DAYS * 24 * 60 * 60 * 1000);
    const [link] = await tx
      .insert(customerLoginLinks)
      .values({ customerId, tokenHash: hashToken(code), createdBy: actor.id, expiresAt })
      .returning({ id: customerLoginLinks.id });
    await writeAudit(tx, {
      userId: actor.id,
      action: "create_customer_login_link",
      targetType: "customers",
      targetId: customerId,
      detail: { linkId: link.id, expiresAt },
      ip,
    });
    return {
      ok: true as const,
      url: studentLoginLink(code),
      expiresAt,
      parentPhone: locked.customer.parentPhone,
    };
  });
}
