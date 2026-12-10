import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { markBankGiftPaid, markGiftPaid } from "@/server/gift";
import { isUuid, jsonBody, notFound } from "@/server/http/responses";
import { failResponse, zodFail } from "@/server/http/zod";
import { GiftPaidForm } from "@/lib/giftForm";

// Đánh dấu công ty đã chuyển một quà, hay ngân hàng đã chuyển quà của một dòng ngân hàng.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "customers");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const parsed = GiftPaidForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const body = parsed.data;
  const r =
    "claimId" in body
      ? await markGiftPaid(auth.user, id, body.claimId, ipFrom(request))
      : await markBankGiftPaid(auth.user, id, body.customerBankId, ipFrom(request));
  return r.ok ? new Response(null, { status: 204 }) : failResponse(r);
}
