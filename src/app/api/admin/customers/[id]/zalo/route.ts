import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { isUuid, notFound } from "@/server/http/responses";
import { failResponse } from "@/server/http/zod";
import { queueVoucherZalo } from "@/server/zalo/queue";

// Mã cấp trước khi có kênh Zalo chưa có dòng tin; gửi là thao tác của nhân viên, không tự gửi hàng loạt.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "customers");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const r = await queueVoucherZalo(auth.user, id, ipFrom(request));
  return r.ok ? new Response(null, { status: 204 }) : failResponse(r);
}
