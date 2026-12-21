import { requireApi } from "@/server/auth/current";
import { getClass } from "@/server/classes";
import { isUuid, notFound } from "@/server/http/responses";
import { schoolQr } from "@/server/schoolQr";
import { classLink } from "@/lib/links";

const fileSafe = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9]+/g, "-");

// Ảnh QR sinh từ link mỗi lần tải như QR trường: link chứa id lớp nên đổi tên lớp không ảnh hưởng QR.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "schools");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const found = isUuid(id) ? await getClass(id) : null;
  if (!found) return notFound();
  const png = await schoolQr(classLink(id));
  const filename = `qr-${fileSafe(found.schoolName)}-${fileSafe(found.name)}.png`;
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
