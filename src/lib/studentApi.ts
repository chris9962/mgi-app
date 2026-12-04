import { readDevice } from "./studentDevice";

// data: thân lỗi máy chủ trả kèm, ví dụ link Zalo hỗ trợ ở lỗi hồ sơ trùng.
export type StudentResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; field?: string; data?: unknown };

// Token trên máy đi trong header Authorization; máy mất token thì trình duyệt tự gửi cookie phiên đăng nhập.
export async function studentApi<T = null>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown,
): Promise<StudentResult<T>> {
  const { token } = readDevice(localStorage);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  // FormData tự đặt Content-Type kèm boundary của multipart.
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers["Content-Type"] = "application/json";
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      cache: "no-store",
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: data as T };
    return {
      ok: false,
      status: res.status,
      message: data?.message ?? "Không lưu được. Thử lại sau ít phút.",
      field: data?.field,
      data,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.",
    };
  }
}

export const zaloUrlOf = (data: unknown): string =>
  typeof data === "object" && data !== null && "zaloUrl" in data && typeof data.zaloUrl === "string"
    ? data.zaloUrl
    : "";
