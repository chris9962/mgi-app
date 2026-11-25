import { requireApi } from "@/server/auth/current";
import { isUuid, notFound } from "@/server/http/responses";
import { certificateJpeg, orderCertificate } from "@/server/insuranceList";
import { presignGet } from "@/server/storage";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "insurance");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const certificate = isUuid(id) ? await orderCertificate(auth.user, id) : null;
  if (!certificate) return notFound();
  if (new URL(request.url).searchParams.get("download") !== "1")
    return new Response(null, {
      status: 302,
      headers: { Location: await presignGet(certificate.key), "Cache-Control": "no-store" },
    });
  const jpeg = await certificateJpeg(certificate.key);
  if (!jpeg) return notFound();
  return new Response(jpeg, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": `attachment; filename="${certificate.code}.jpg"`,
      "Cache-Control": "no-store",
    },
  });
}
