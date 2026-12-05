import { requireApi } from "@/server/auth/current";
import { badRequest, jsonBody } from "@/server/http/responses";
import { removePushSubscription, savePushSubscription } from "@/server/push";
import { PushSubscriptionBody, PushUnsubscribeBody } from "@/lib/notifications";

// user_id lấy từ phiên: nhận từ người gọi là mở đường đăng ký hoặc tắt thông báo hộ người khác.
export async function POST(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  const parsed = PushSubscriptionBody.safeParse(await jsonBody(request));
  if (!parsed.success) return badRequest("Đăng ký nhận thông báo không hợp lệ.");
  await savePushSubscription(auth.user.id, {
    ...parsed.data,
    userAgent: request.headers.get("user-agent") ?? "",
  });
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  const parsed = PushUnsubscribeBody.safeParse(await jsonBody(request));
  if (!parsed.success) return badRequest("Thiếu địa chỉ đăng ký cần xoá.");
  await removePushSubscription(auth.user.id, parsed.data.endpoint);
  return new Response(null, { status: 204 });
}
