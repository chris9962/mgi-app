import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { isUuid, jsonBody, notFound } from "@/server/http/responses";
import { failResponse, zodFail } from "@/server/http/zod";
import { cancelOrder } from "@/server/insuranceOrders";
import { CancelOrderForm } from "@/lib/insuranceForm";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "insurance");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const parsed = CancelOrderForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const r = await cancelOrder(auth.user, id, parsed.data.reason, ipFrom(request));
  return r.ok ? new Response(null, { status: 204 }) : failResponse(r);
}
