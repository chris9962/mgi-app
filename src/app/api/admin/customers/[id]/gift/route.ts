import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { markGiftPaid } from "@/server/gift";
import { isUuid, jsonBody, notFound } from "@/server/http/responses";
import { failResponse, zodFail } from "@/server/http/zod";
import { GiftPaidForm } from "@/lib/giftForm";

// Đánh dấu đã chuyển một quà 20.000 đồng cho học sinh.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "customers");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const parsed = GiftPaidForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const r = await markGiftPaid(auth.user, id, parsed.data.claimId, ipFrom(request));
  return r.ok ? new Response(null, { status: 204 }) : failResponse(r);
}
