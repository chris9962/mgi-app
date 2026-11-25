import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { isUuid, notFound } from "@/server/http/responses";
import { failResponse, zodFail } from "@/server/http/zod";
import { finishOrder } from "@/server/insuranceOrders";
import { MAX_IMAGE_BYTES } from "@/server/storage";
import { bodyTooLarge } from "@/lib/imageKey";
import { FinishOrderForm } from "@/lib/insuranceForm";

// Ảnh giấy chứng nhận đi qua máy chủ để kiểm chữ ký file, như ảnh chứng minh.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "insurance");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  if (bodyTooLarge(request))
    return Response.json({ message: "Ảnh lớn hơn 20 MB.", field: "file" }, { status: 400 });
  const form = await request.formData().catch(() => null);
  const parsed = FinishOrderForm.safeParse({ policyNumber: form?.get("policyNumber") });
  if (!parsed.success) return zodFail(parsed.error);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size)
    return Response.json({ message: "Chọn ảnh giấy chứng nhận.", field: "file" }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES)
    return Response.json({ message: "Ảnh lớn hơn 20 MB.", field: "file" }, { status: 400 });
  const r = await finishOrder(
    auth.user,
    id,
    {
      policyNumber: parsed.data.policyNumber,
      photo: new Uint8Array(await file.arrayBuffer()),
    },
    ipFrom(request),
  );
  return r.ok ? new Response(null, { status: 204 }) : failResponse(r);
}
