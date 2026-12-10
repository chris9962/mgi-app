import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { isUuid, jsonBody, notFound } from "@/server/http/responses";
import { failResponse, zodFail } from "@/server/http/zod";
import { queueVoucherZalo } from "@/server/zalo/queue";
import { SendVoucherForm } from "@/lib/zaloForm";

// Mã chưa có dòng tin (cấp trước khi có kênh Zalo, hoặc tin đã xoá); gửi theo từng mã, không tự gửi hàng loạt.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "customers");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const parsed = SendVoucherForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const r = await queueVoucherZalo(auth.user, id, parsed.data.voucherId, ipFrom(request));
  return r.ok ? new Response(null, { status: 204 }) : failResponse(r);
}
