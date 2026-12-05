import { requireApi } from "@/server/auth/current";
import { listNotifications } from "@/server/notifications";

// Chỉ thông báo của chính người đăng nhập: user_id lấy từ phiên, không nhận từ người gọi.
export async function GET(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
  return Response.json(await listNotifications(auth.user.id, page));
}
