import { createHash, createHmac } from "node:crypto";
import { pviBase, readPviConfig, TEST_PROXY_HEADER, type PviConfig } from "./config";

// Bảng mã lỗi của tài liệu PVI, từ -555 trở xuống là mã mgst-app đo được 2026-09-03 và 2026-09-07.
const MESSAGES: Record<string, string> = {
  "-404": "Dữ liệu không hợp lệ",
  "-400": "Lỗi dữ liệu",
  "-105": "Sai chữ ký",
  "-504": "Đơn vi phạm, không được phép tạo đơn",
  "-1": "Lỗi exception phía PVI",
  "-555": "Mã giao dịch đã tồn tại",
  "-505": "Ngày bắt đầu nhỏ hơn ngày hiện tại",
  "-401": "Ngày bắt đầu nhỏ hơn ngày hiện tại",
  "-500": "Không tìm thấy dữ liệu",
  "-503": "Mã giao dịch rỗng",
  "-506": "Ngày bắt đầu phải nhỏ hơn ngày kết thúc",
  "-955": "Email không hợp lệ",
  "-309": "Thiếu danh sách người tham gia",
};

// business: PVI nhận lệnh rồi từ chối. Ba loại giữa: không biết PVI đã ghi đơn hay chưa.
export type PviErrorKind = "config" | "network" | "http" | "malformed" | "business";

export class PviError extends Error {
  constructor(
    readonly kind: PviErrorKind,
    message: string,
    readonly status?: string,
  ) {
    super(message);
    this.name = "PviError";
  }
}

export const NO_CONFIG =
  "Thiếu PVI_API_CPID, PVI_API_KEY hoặc PVI_API_CERTIFICATE_EMAIL trong .env.local.";

export function requirePviConfig(): PviConfig {
  const config = readPviConfig();
  if (!config) throw new PviError("config", NO_CONFIG);
  return config;
}

// Khoá đứng đầu, các phần sau nối đúng thứ tự công thức trong tài liệu từng API; sai thứ tự thì PVI chỉ trả -105.
export function pviSign(config: PviConfig, parts: readonly string[]): string {
  const digest = createHash("md5")
    .update(config.key + parts.join(""), "utf8")
    .digest("hex");
  return config.signUppercase ? digest.toUpperCase() : digest;
}

// API tai nạn học sinh ký HMAC_SHA256, tài liệu quy định chữ thường nên không theo PVI_API_SIGN_UPPERCASE.
export const pviHmac = (config: PviConfig, parts: readonly string[]): string =>
  createHmac("sha256", config.key).update(parts.join(""), "utf8").digest("hex");

type Raw = Record<string, unknown>;

// Câu lỗi vào log và dòng thời gian của đơn; link giấy chứng nhận trong phản hồi chứa CpId và chữ ký.
const excerpt = (text: string) => text.replace(/https?:\/\/[^\s"']+/gi, "[link]").slice(0, 300);

function parse(endpoint: string, text: string): Raw {
  const bad = (why: string) =>
    new PviError("malformed", `${endpoint} trả về ${why}: ${excerpt(text)}`);
  let data: unknown;
  try {
    data = JSON.parse(text);
    // Vài endpoint của PVI bọc JSON trong một lớp chuỗi nữa.
    if (typeof data === "string") data = JSON.parse(data);
  } catch {
    throw bad("nội dung không phải JSON");
  }
  if (data === null || typeof data !== "object") throw bad("JSON không phải object");
  const raw = data as Raw;
  if ((raw.Status ?? raw.status ?? null) === null) throw bad("JSON thiếu Status");
  return raw;
}

// Không tự gọi lại khi hỏng: PVI có thể đã ghi đơn. Worker gọi lại với đúng mã giao dịch cũ.
export async function pviRequest(config: PviConfig, endpoint: string, body: Raw): Promise<Raw> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${pviBase(config)}/${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(config.testProxy && { [TEST_PROXY_HEADER]: config.testProxy.token }),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    text = await response.text();
  } catch (e) {
    // Không đưa body vào lỗi: body chứa chữ ký, log nhiều người đọc được.
    throw new PviError(
      "network",
      `Không gọi được ${endpoint}: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  if (!response.ok)
    throw new PviError("http", `${endpoint} trả HTTP ${response.status}: ${excerpt(text)}`);
  const raw = parse(endpoint, text);
  const status = String(raw.Status ?? raw.status).trim();
  // PVI trả "00" hoặc số 0; so cứng "00" thì đơn tạo xong bị coi là hỏng và tạo lại thành hai hợp đồng.
  if (status === "" || Number(status) !== 0)
    throw new PviError(
      "business",
      String(raw.Message ?? raw.message ?? "").trim() ||
        MESSAGES[status] ||
        `PVI từ chối với mã ${status}`,
      status,
    );
  return raw;
}

export const describeError = (e: unknown): string =>
  e instanceof PviError
    ? `${e.kind}${e.status ? ` ${e.status}` : ""} - ${e.message}`
    : e instanceof Error
      ? e.message
      : String(e);

// Get_DanhMuc chỉ đọc nhưng ký như API tạo đơn: một lệnh kiểm được khoá, CpId, chữ ký và whitelist IP.
export async function checkPviAccess(): Promise<
  { ok: true } | { ok: false; fatal: boolean; message: string }
> {
  try {
    const config = requirePviConfig();
    const name = "LOAIXEMOTOR";
    const unit = "34";
    await pviRequest(config, "Get_DanhMuc", {
      parent_value: "",
      ten_dmuc: name,
      ma_user: "",
      ma_donvi: unit,
      giatri_chon: "",
      CpId: config.cpId,
      Sign: pviSign(config, [name, "", unit, ""]),
    });
    return { ok: true };
  } catch (e) {
    // CpId không tồn tại thì PVI trả -1, không trả -105.
    const fatal =
      !(e instanceof PviError) || e.kind === "config" || e.status === "-105" || e.status === "-1";
    return { ok: false, fatal, message: describeError(e) };
  }
}
