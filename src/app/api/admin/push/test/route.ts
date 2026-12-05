import { requireApi } from "@/server/auth/current";
import { badRequest } from "@/server/http/responses";
import { pushConfigured, sendPushToUser } from "@/server/push";
import { formatDateTime } from "@/lib/dates";

// Chỉ gửi cho chính người bấm, để tự kiểm máy mình đã nhận được chưa.
export async function POST(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  if (!pushConfigured()) return badRequest("Máy chủ chưa cấu hình khoá VAPID cho thông báo đẩy.");
  const result = await sendPushToUser(auth.user.id, {
    title: "Thông báo thử",
    body: `Gửi lúc ${formatDateTime(new Date())}`,
    url: "/profile",
    // Mỗi lần một tag: bấm gửi nhiều lần thì thấy nhiều thông báo, không bị thay chỗ.
    tag: `test-${Date.now()}`,
  });
  return Response.json(result);
}
