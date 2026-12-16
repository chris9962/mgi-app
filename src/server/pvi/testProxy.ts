import { timingSafeEqual } from "node:crypto";
import { notFound } from "@/server/http/responses";
import { PVI_PREFIX, TEST_PROXY_HEADER } from "./config";

const ENDPOINTS = new Set([
  "TaoDon_TNCN_HSGV",
  "TaoDon_XeMay",
  "TaoDon_HSDD_CP",
  "GetPolicyNumber",
  "Get_DanhMuc",
]);
const MAX_BODY_BYTES = 64 * 1024;
// Ngắn hơn hạn 30 giây của máy gọi, để máy gọi nhận được câu lỗi thay vì tự ngắt trước.
const TIMEOUT_MS = 25_000;

function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

// PVI chỉ nhận IP máy chủ, nên máy cá nhân thử API qua đây. CpId và Key của bản test giống bản thật:
// địa chỉ phải cố định ở piastest, không đọc PVI_API_ENV, để lượt thử không tạo hợp đồng thật.
export async function forwardToPviTest(request: Request, endpoint: string): Promise<Response> {
  const token = (process.env.PVI_TEST_PROXY_TOKEN ?? "").trim();
  if (!token || !sameToken(request.headers.get(TEST_PROXY_HEADER) ?? "", token)) return notFound();
  if (!ENDPOINTS.has(endpoint)) return notFound();

  const body = await request.text();
  const bytes = Buffer.byteLength(body, "utf8");
  if (bytes > MAX_BODY_BYTES)
    return Response.json({ message: "Dữ liệu quá lớn." }, { status: 413 });

  console.info(`[pvi-test-proxy] ${endpoint}, ${bytes} byte`);
  try {
    const response = await fetch(`${PVI_PREFIX.test}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: { "Content-Type": response.headers.get("content-type") ?? "application/json" },
    });
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    return Response.json({ message: `Proxy không gọi được PVI: ${reason}` }, { status: 502 });
  }
}
