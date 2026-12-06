import { QA } from "@/lib/qa";
import { requireApi } from "@/server/auth/current";
import { notFound } from "@/server/http/responses";
import { presignGet } from "@/server/storage";

// Clip và ảnh bìa chỉ người thấy câu đó xem. Link S3 sống 1 giờ: trang mở lâu rồi mới bấm phát, hoặc tua giữa clip, vẫn tải được.
export async function qaMediaRedirect(request: Request, id: string, key: (id: string) => string) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  const item = QA.find((q) => q.id === id);
  if (!item || !item.visibleTo(auth.user)) return notFound();
  return Response.redirect(await presignGet(key(item.id), 3600), 302);
}
