import { requireApi } from "@/server/auth/current";
import { badRequest, jsonBody } from "@/server/http/responses";
import { markRead } from "@/server/notifications";
import { MarkReadBody } from "@/lib/notifications";

export async function POST(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  const parsed = MarkReadBody.safeParse(await jsonBody(request));
  if (!parsed.success) return badRequest("Mã thông báo không hợp lệ.");
  await markRead(auth.user.id, parsed.data.id);
  return new Response(null, { status: 204 });
}
