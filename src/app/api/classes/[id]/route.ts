import { publicClass } from "@/server/classes";
import { isUuid, notFound } from "@/server/http/responses";
import { getSettings } from "@/server/settings";

// Web học sinh kiểm id trong link QR lớp. Trường hay lớp đã đóng vẫn trả về để web báo đã đóng.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = isUuid(id) ? await publicClass(id) : null;
  if (!found) return notFound();
  return Response.json({ ...found, zaloUrl: (await getSettings()).zaloUrl });
}
