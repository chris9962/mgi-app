import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { isUuid, notFound } from "@/server/http/responses";
import { failResponse } from "@/server/http/zod";
import { resendOrder } from "@/server/insuranceOrders";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "insurance");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const r = await resendOrder(auth.user, id, ipFrom(request));
  return r.ok ? new Response(null, { status: 204 }) : failResponse(r);
}
