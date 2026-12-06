import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "./db/client";
import { customerLoginLinks, customerSessions, customers } from "./db/schema";
import { writeAudit } from "./audit";
import { hashToken } from "./auth/session";
import { cookieSettings, sessionCookieHeader } from "./auth/cookie";
import { MAX_PROFILES } from "@/lib/studentDevice";

type Executor = Pick<typeof db, "insert" | "update">;

export const LOGIN_LINK_DAYS = 7;
// Trình duyệt giới hạn Max-Age của cookie ở 400 ngày.
const COOKIE_MAX_AGE_S = 400 * 24 * 60 * 60;
const COOKIE = (() => {
  const { secure } = cookieSettings();
  return { name: secure ? "__Host-mgi_student" : "mgi_student", secure };
})();
export const STUDENT_COOKIE = COOKIE.name;
const LIST_COOKIE = {
  name: COOKIE.secure ? "__Host-mgi_students" : "mgi_students",
  secure: COOKIE.secure,
};
export const STUDENT_LIST_COOKIE = LIST_COOKIE.name;

// Safari xoá localStorage sau 7 ngày không mở web; cookie máy chủ đặt thì không bị xoá theo luật đó.
export const studentCookieHeader = (token: string) =>
  sessionCookieHeader(COOKIE, token, COOKIE_MAX_AGE_S);
export const expiredStudentCookie = () => sessionCookieHeader(COOKIE, "", 0);

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const LOGIN_CODE = /^[A-Za-z0-9_-]{20}$/;

export const isStudentToken = (value: string) => TOKEN.test(value);

export function cookieValue(request: Request, cookieName: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === cookieName) return rest.join("=");
  }
  return null;
}

// Có header Authorization thì chỉ tin header: token trên máy đã bị đăng xuất thì không được dùng cookie cũ thay.
export function studentTokenFromRequest(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth) {
    const m = /^Bearer\s+(\S+)$/.exec(auth);
    return m && TOKEN.test(m[1]) ? m[1] : null;
  }
  const value = cookieValue(request, STUDENT_COOKIE);
  return value !== null && TOKEN.test(value) ? value : null;
}

// Token của mọi hồ sơ trên máy, gồm cả cookie một token của bản web trước khi có nhiều hồ sơ.
export function deviceTokensFromCookies(request: Request): string[] {
  const list = (cookieValue(request, STUDENT_LIST_COOKIE) ?? "").split(".").filter(isStudentToken);
  const single = cookieValue(request, STUDENT_COOKIE);
  return [...new Set(single && isStudentToken(single) ? [...list, single] : list)];
}

// Cookie tối đa 4 KB: 80 token 43 ký tự cùng dấu chấm còn dưới mức đó.
export const deviceCookieHeader = (tokens: string[]) =>
  tokens.length
    ? sessionCookieHeader(LIST_COOKIE, tokens.slice(0, MAX_PROFILES).join("."), COOKIE_MAX_AGE_S)
    : sessionCookieHeader(LIST_COOKIE, "", 0);

// Tạo hồ sơ, mở link đăng nhập: token mới đứng đầu danh sách, hồ sơ khác trên máy giữ nguyên.
export function signInHeaders(request: Request, token: string): Headers {
  const headers = new Headers();
  headers.append("Set-Cookie", studentCookieHeader(token));
  headers.append(
    "Set-Cookie",
    deviceCookieHeader([token, ...deviceTokensFromCookies(request).filter((t) => t !== token)]),
  );
  return headers;
}

// Token request vừa dùng, kể cả sai dạng: header Authorization trước, không có header thì cookie một token.
function usedToken(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth) return /^Bearer\s+(\S+)$/.exec(auth)?.[1] ?? null;
  return cookieValue(request, STUDENT_COOKIE);
}

// 401 và Xoá khỏi máy chỉ bỏ token của hồ sơ đó: hồ sơ khác trên máy còn mở lại được từ cookie.
export function dropTokenHeaders(request: Request, token = usedToken(request)): Headers {
  const headers = new Headers();
  if (!token) return headers;
  const list = (cookieValue(request, STUDENT_LIST_COOKIE) ?? "").split(".").filter(Boolean);
  if (list.includes(token))
    headers.append(
      "Set-Cookie",
      deviceCookieHeader(list.filter((t) => t !== token && isStudentToken(t))),
    );
  if (cookieValue(request, STUDENT_COOKIE) === token)
    headers.append("Set-Cookie", expiredStudentCookie());
  return headers;
}

export function newCustomerToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

// Mỗi hồ sơ một phiên đăng nhập: mở phiên mới thì đăng xuất phiên cũ.
export async function startCustomerSession(
  ex: Executor,
  customerId: string,
  createdBy: string | null,
): Promise<{ token: string }> {
  const { token, tokenHash } = newCustomerToken();
  await ex
    .update(customerSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(customerSessions.customerId, customerId), isNull(customerSessions.revokedAt)));
  await ex.insert(customerSessions).values({ customerId, tokenHash, createdBy });
  return { token };
}

type RedeemFail = { ok: false; message: string; status: 410 };
const EXPIRED: RedeemFail = { ok: false, message: "Link đã hết hạn.", status: 410 };

// Học sinh bấm Xoá khỏi máy: hồ sơ giữ nguyên, máy khác hay link đăng nhập mới vẫn mở được.
export async function endOwnSession(
  customer: { id: string; sessionId: string },
  ip: string | null,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(customerSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(customerSessions.id, customer.sessionId), isNull(customerSessions.revokedAt)));
    await writeAudit(tx, {
      userId: null,
      action: "remove_customer_from_device",
      targetType: "customers",
      targetId: customer.id,
      detail: { sessionId: customer.sessionId },
      ip,
    });
  });
}

// Học sinh mở link nhân viên gửi: link dùng một lần, hết hạn hay đã dùng đều báo như nhau.
export async function redeemLoginLink(
  code: string,
  ip: string | null,
): Promise<{ ok: true; customerId: string; schoolId: string; token: string } | RedeemFail> {
  if (!LOGIN_CODE.test(code)) return EXPIRED;
  return db.transaction(async (tx) => {
    const [link] = await tx
      .select({
        id: customerLoginLinks.id,
        customerId: customerLoginLinks.customerId,
        createdBy: customerLoginLinks.createdBy,
        schoolId: customers.schoolId,
      })
      .from(customerLoginLinks)
      .innerJoin(customers, eq(customers.id, customerLoginLinks.customerId))
      .where(
        and(
          eq(customerLoginLinks.tokenHash, hashToken(code)),
          isNull(customerLoginLinks.usedAt),
          gt(customerLoginLinks.expiresAt, new Date()),
        ),
      )
      .for("update", { of: customerLoginLinks });
    if (!link) return EXPIRED;
    await tx
      .update(customerLoginLinks)
      .set({ usedAt: new Date() })
      .where(eq(customerLoginLinks.id, link.id));
    const { token } = await startCustomerSession(tx, link.customerId, link.createdBy);
    await writeAudit(tx, {
      userId: null,
      action: "redeem_customer_login_link",
      targetType: "customers",
      targetId: link.customerId,
      detail: { linkId: link.id },
      ip,
    });
    return { ok: true as const, customerId: link.customerId, schoolId: link.schoolId, token };
  });
}

// Hồ sơ đã có dòng phiên, kể cả đã đăng xuất, thì bỏ qua: deploy chạy lại mỗi lượt mà không mở lại phiên đã đăng xuất.
export async function copyLegacyCustomerTokens(): Promise<number> {
  const r = await db.execute(sql`
    insert into customer_sessions (customer_id, token_hash, last_seen_at, created_at)
    select c.id, c.token_hash, c.last_seen_at, c.created_at
    from customers c
    where c.token_hash is not null
      and not exists (select 1 from customer_sessions s where s.customer_id = c.id)
  `);
  return r.rowCount ?? 0;
}
