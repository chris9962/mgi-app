import { readProfiles, readTab, type DeviceProfile } from "./studentDevice";

// data: thân lỗi máy chủ trả kèm, ví dụ link Zalo hỗ trợ ở lỗi hồ sơ trùng.
export type StudentResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; field?: string; data?: unknown };

// Hồ sơ tab đang hiện. Tab ở bước 1 của hồ sơ mới, hay máy không còn token (tab khác vừa xoá) thì null: gửi đi thì trình duyệt tự gửi cookie của hồ sơ đăng nhập sau cùng.
function tabProfile(): DeviceProfile | null {
  const { customerId } = readTab(sessionStorage);
  if (!customerId) return null;
  return readProfiles(localStorage).find((p) => p.id === customerId) ?? null;
}

const GONE = { ok: false, status: 401, message: "Không tìm thấy hồ sơ trên máy này." } as const;

// as: hồ sơ khác hồ sơ của tab (Xoá khỏi máy ở một dòng của hộp hồ sơ); false: route không cần hồ sơ.
// keepalive: request gửi lúc bấm link rời trang, trình duyệt vẫn gửi xong sau khi trang đã đóng.
export async function studentApi<T = null>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown,
  {
    as = tabProfile(),
    headers: extra,
    keepalive,
  }: {
    as?: DeviceProfile | null | false;
    headers?: Record<string, string>;
    keepalive?: boolean;
  } = {},
): Promise<StudentResult<T>> {
  if (as === null) return GONE;
  const headers: Record<string, string> = { ...extra };
  if (as) {
    headers.Authorization = `Bearer ${as.token}`;
    headers["X-Customer-Id"] = as.id;
  }
  // FormData tự đặt Content-Type kèm boundary của multipart.
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers["Content-Type"] = "application/json";
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      cache: "no-store",
      keepalive,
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
