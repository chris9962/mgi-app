import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { isUuid, jsonBody, notFound } from "@/server/http/responses";
import { failResponse, zodFail } from "@/server/http/zod";
import { recreateOrder } from "@/server/insuranceOrders";
import { InsuranceOrderForm } from "@/lib/insuranceForm";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "insurance");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const parsed = InsuranceOrderForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const r = await recreateOrder(auth.user, id, parsed.data, ipFrom(request));
  return r.ok ? Response.json({ id: r.id }, { status: 201 }) : failResponse(r);
}
