import { requireApi } from "@/server/auth/current";
import { pendingRelease } from "@/server/releases";

export async function GET(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  return Response.json({ release: await pendingRelease(auth.user.id) });
}
