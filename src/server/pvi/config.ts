// API đối tác của PVI, chép từ mgst-app/src/server/pvi-api. Hai hệ dùng hai bản riêng, không import chéo.
export type PviEnv = "test" | "prod";

// Hai môi trường khác nhau cả đường dẫn, không ghép được từ một gốc chung. test là piastest, prod tạo hợp đồng thật.
// Tài liệu PVI ghi http cho bản test, nhưng http trả -404 cho mọi lệnh (đo 2026-12-17).
export const PVI_PREFIX: Record<PviEnv, string> = {
  test: "https://piastest.pvi.com.vn/API_CP/ManagerApplication",
  prod: "https://apiwebview.pvi.com.vn/ManagerApplication",
};

export type PviConfig = {
  env: PviEnv;
  cpId: string;
  key: string;
  // Hòm thư PVI gửi giấy chứng nhận tới; cũng nằm trong chữ ký nên bắt buộc.
  certificateEmail: string;
  timeoutMs: number;
  signUppercase: boolean;
  testProxy?: { url: string; token: string };
};

export const TEST_PROXY_HEADER = "x-pvi-proxy-token";

export const pviBase = (config: PviConfig): string =>
  config.testProxy?.url ?? PVI_PREFIX[config.env];

const read = (name: string) => (process.env[name] ?? "").trim();

// Đọc mỗi lần gọi: thêm biến vào .env.local thì không phải khởi động lại tiến trình.
export function readPviConfig(): PviConfig | null {
  const cpId = read("PVI_API_CPID");
  const key = read("PVI_API_KEY");
  const certificateEmail = read("PVI_API_CERTIFICATE_EMAIL");
  if (!cpId || !key || !certificateEmail) return null;
  const timeout = Number(read("PVI_API_TIMEOUT_MS"));
  // Quên đặt biến thì là test: máy thử không được tạo hợp đồng thật.
  const env = read("PVI_API_ENV") === "prod" ? "prod" : "test";
  const proxyUrl = read("PVI_TEST_PROXY_URL").replace(/\/+$/, "");
  return {
    env,
    cpId,
    key,
    certificateEmail,
    timeoutMs: timeout > 0 ? timeout : 30_000,
    signUppercase: read("PVI_API_SIGN_UPPERCASE") === "1",
    // Proxy chỉ tới piastest: bản thật mà đi qua đây thì đơn nằm ở bản test, khách không có hợp đồng.
    testProxy:
      env === "test" && proxyUrl
        ? { url: proxyUrl, token: read("PVI_TEST_PROXY_TOKEN") }
        : undefined,
  };
}
