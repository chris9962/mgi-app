import { getSettings } from "../settings";
import { voucherExpiry, type VoucherValidity } from "../voucher";
import { postTemplate, readZaloConfig, type TemplateMessage, type TemplateResponse } from "./api";
import { accessToken } from "./token";
import { formatDate } from "@/lib/dates";

export type VoucherMessage = {
  id: string;
  toPhone: string;
  fullName: string;
  className: string;
  code: string;
  joinedAt: Date;
  issuedAt: Date;
};

// recipient: số này không nhận được tin, thử lại cũng vậy. channel: OA, mẫu tin hoặc hạn mức đang chặn mọi tin. temporary: thử lại được.
export type ZaloFailScope = "recipient" | "channel" | "temporary";
export type ZaloResult =
  | { ok: true; providerMessageId: string | null }
  | { ok: false; scope: ZaloFailScope; error: string };
export type ZaloSender = (message: VoucherMessage) => Promise<ZaloResult>;

// Mẫu 674969 nhận mỗi tham số chữ tối đa 30 ký tự, dài hơn thì Zalo từ chối cả tin. App cho họ tên tới 100 ký tự.
const PARAM_MAX = 30;

// Cắt ở chỗ hết từ để tên trên tin không bị cụt giữa chữ.
const fitParam = (s: string): string => {
  if (s.length <= PARAM_MAX) return s;
  const space = s.lastIndexOf(" ", PARAM_MAX);
  return space > 0 ? s.slice(0, space) : s.slice(0, PARAM_MAX);
};

// Tên biến phải khớp tên biến trong mẫu ZBS đã duyệt, xem docs/zalo-oa.md.
export const templateData = (
  m: VoucherMessage,
  validity: VoucherValidity,
): Record<string, string> => ({
  student_name: fitParam(m.fullName),
  // Ô Đơn vị được để trống, nhưng Zalo trả -1122 khi tham số là chuỗi rỗng và worker dừng gửi.
  class_name: m.className || "Không có",
  join_date: formatDate(m.joinedAt),
  voucher_code: m.code,
  start_date: formatDate(m.issuedAt),
  end_date: formatDate(voucherExpiry(m.issuedAt, validity)),
});

const TOKEN_INVALID = -124;

const RECIPIENT: Record<number, string> = {
  [-108]: "SĐT không hợp lệ",
  [-110]: "Người nhận dùng bản Zalo cũ",
  [-114]: "Người nhận không nhận được tin Zalo",
  [-116]: "Nội dung tin không hợp lệ",
  [-118]: "SĐT không có tài khoản Zalo",
  [-119]: "Tài khoản Zalo không nhận được tin",
  [-1121]: "Thông tin học sinh dài quá giới hạn của mẫu tin",
  [-1124]: "Thông tin học sinh sai định dạng của mẫu tin",
  [-134]: "Người nhận chưa đồng ý nhận tin",
  [-139]: "Người nhận từ chối loại tin này",
  [-140]: "Người nhận không đủ điều kiện nhận tin",
  [-141]: "Người nhận từ chối tin của OA",
  [-1471]: "Người nhận đã nhận đủ số tin Hậu mãi trong tháng",
  [-1472]: "Người nhận đã nhận đủ số tin Hậu mãi trong ngày",
};

const CHANNEL = new Set([
  -101, -102, -103, -104, -105, -106, -109, -111, -112, -1122, -113, -115, -117, -120, -1202, -121,
  -122, -124, -125, -126, -127, -131, -133, -135, -1351, -136, -137, -138, -144, -1441, -145, -146,
  -147,
]);

export function resultOf(r: TemplateResponse): ZaloResult {
  if (r.code === 0) return { ok: true, providerMessageId: r.messageId };
  const known = RECIPIENT[r.code];
  const error = known ?? `Zalo trả ${r.code}: ${r.message}`;
  return {
    ok: false,
    scope: known ? "recipient" : CHANNEL.has(r.code) ? "channel" : "temporary",
    error,
  };
}

export type ZaloReady = { ok: true; send: ZaloSender } | { ok: false; reason: string };

type Deps = {
  token: (stale?: string) => Promise<string>;
  post: (token: string, m: TemplateMessage) => Promise<TemplateResponse>;
};

// Không lấy được token thì mọi tin đều không gửi được: dừng vòng, không trừ lượt thử.
const tokenFailed = (e: unknown): ZaloResult => ({
  ok: false,
  scope: "channel",
  error: e instanceof Error ? e.message : String(e),
});

export const zaloSender =
  (templateId: string, validity: VoucherValidity, deps: Deps): ZaloSender =>
  async (m) => {
    const message = {
      phone: m.toPhone,
      templateId,
      data: templateData(m, validity),
      trackingId: m.id,
    };
    const first = await deps.token().catch(tokenFailed);
    if (typeof first !== "string") return first;
    const r = await deps.post(first, message);
    if (r.code !== TOKEN_INVALID) return resultOf(r);
    // Zalo huỷ token trước hạn khi OA cấp quyền lại: làm mới một lần rồi gửi lại.
    const second = await deps.token(first).catch(tokenFailed);
    return typeof second === "string" ? resultOf(await deps.post(second, message)) : second;
  };

// Thiếu cấu hình thì worker không gửi và không trừ lượt thử của tin nào.
export async function prepareZalo(): Promise<ZaloReady> {
  const config = readZaloConfig();
  if (!config) return { ok: false, reason: "Thiếu ZALO_APP_ID hoặc ZALO_APP_SECRET." };
  const { zaloTemplateId, voucherValidFor, voucherValidUnit } = await getSettings();
  if (!zaloTemplateId) return { ok: false, reason: "Trang Cài đặt chưa có mã mẫu tin ZBS." };
  const validity = { count: Number(voucherValidFor), unit: voucherValidUnit };
  const token = (stale?: string) => accessToken(config, { stale });
  try {
    // Gọi cả khi hàng chờ rỗng: OA không gửi tin lâu ngày thì refresh token hết hạn.
    await token();
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
  return {
    ok: true,
    send: zaloSender(zaloTemplateId, validity, { token, post: postTemplate }),
  };
}
