import { isUuid, notFound } from "@/server/http/responses";
import { publicSchool } from "@/server/schools";
import { getSettings } from "@/server/settings";

// Web học sinh kiểm id trong link QR. Trường đã đóng vẫn trả về để web báo trường đã đóng.
// Bước 1 chưa có hồ sơ nên link Zalo đi cùng trường: nút Zalo nổi mở thẳng link này.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const school = isUuid(id) ? await publicSchool(id) : null;
  if (!school) return notFound();
  return Response.json({ ...school, zaloUrl: (await getSettings()).zaloUrl });
}
