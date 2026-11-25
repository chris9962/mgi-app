const TOKEN_URL = "https://oauth.zaloapp.com/v4/oa/access_token";
const SEND_URL = "https://business.openapi.zalo.me/message/template";
const TIMEOUT_MS = 20_000;

export type ZaloConfig = { appId: string; appSecret: string };

// Đọc mỗi lần gọi: thêm biến vào .env.local thì không phải khởi động lại tiến trình.
export function readZaloConfig(): ZaloConfig | null {
  const appId = (process.env.ZALO_APP_ID ?? "").trim();
  const appSecret = (process.env.ZALO_APP_SECRET ?? "").trim();
  return appId && appSecret ? { appId, appSecret } : null;
}

async function post(url: string, headers: Record<string, string>, body: string) {
  const res = await fetch(url, {
    method: "POST",
    headers,
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data || typeof data !== "object") throw new Error(`Zalo trả HTTP ${res.status}`);
  return data;
}

export type ZaloTokenPair = { accessToken: string; refreshToken: string; expiresAt: Date };

export async function requestToken(
  config: ZaloConfig,
  refreshToken: string,
): Promise<ZaloTokenPair> {
  const data = await post(
    TOKEN_URL,
    { "Content-Type": "application/x-www-form-urlencoded", secret_key: config.appSecret },
    new URLSearchParams({
      refresh_token: refreshToken,
      app_id: config.appId,
      grant_type: "refresh_token",
    }).toString(),
  );
  const accessToken = String(data.access_token ?? "");
  const next = String(data.refresh_token ?? "");
  const seconds = Number(data.expires_in);
  if (!accessToken || !next || !(seconds > 0))
    // Không đưa nguyên phản hồi vào lỗi: log của worker không được chứa token.
    throw new Error(
      `Không làm mới được token Zalo: ${String(data.error_name ?? data.error ?? "phản hồi thiếu token")}`,
    );
  return {
    accessToken,
    refreshToken: next,
    expiresAt: new Date(Date.now() + seconds * 1000),
  };
}

export type TemplateMessage = {
  phone: string;
  templateId: string;
  data: Record<string, string>;
  trackingId: string;
};
export type TemplateResponse = { code: number; message: string; messageId: string | null };

// Zalo nhận SĐT dạng 84xxxxxxxxx.
export const zaloPhone = (phone: string): string => phone.replace(/^0/, "84");

export async function postTemplate(
  accessToken: string,
  m: TemplateMessage,
): Promise<TemplateResponse> {
  const data = await post(
    SEND_URL,
    { "Content-Type": "application/json", access_token: accessToken },
    JSON.stringify({
      phone: zaloPhone(m.phone),
      template_id: m.templateId,
      template_data: m.data,
      tracking_id: m.trackingId,
    }),
  );
  const code = Number(data.error);
  if (!Number.isFinite(code)) throw new Error("Zalo trả phản hồi thiếu mã lỗi");
  const id = (data.data as { msg_id?: unknown } | undefined)?.msg_id;
  return { code, message: String(data.message ?? ""), messageId: id ? String(id) : null };
}
