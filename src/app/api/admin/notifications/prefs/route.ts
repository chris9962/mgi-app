import { requireApi } from "@/server/auth/current";
import { badRequest, jsonBody } from "@/server/http/responses";
import { readPrefs, setPref } from "@/server/notifications";
import { PrefBody } from "@/lib/notifications";

// Lựa chọn cá nhân: luôn đọc ghi cho chính người đăng nhập.
export async function GET(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  return Response.json(await readPrefs(auth.user.id));
}

export async function PUT(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  const parsed = PrefBody.safeParse(await jsonBody(request));
  if (!parsed.success) return badRequest("Loại thông báo không hợp lệ.");
  await setPref(auth.user.id, parsed.data.kind, parsed.data.enabled);
  return new Response(null, { status: 204 });
}
