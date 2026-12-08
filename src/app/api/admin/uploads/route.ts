import { requireApi } from "@/server/auth/current";
import { badRequest, forbidden } from "@/server/http/responses";
import { MAX_IMAGE_BYTES, putClip, putImage } from "@/server/storage";
import { ADMIN_FOLDERS, bodyTooLarge } from "@/lib/imageKey";
import { canManageAnyBank } from "@/lib/permissions";

// Ảnh mẫu của khung, ảnh QR của mã, clip của bước hướng dẫn: người quản ngân hàng tải lên. File đi qua máy chủ để kiểm chữ ký file.
export async function POST(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  if (!canManageAnyBank(auth.user)) return forbidden();
  const folder = ADMIN_FOLDERS.find((f) => f === new URL(request.url).searchParams.get("folder"));
  if (!folder) return badRequest("Thư mục ảnh không hợp lệ.");
  const tooLarge = folder === "guides" ? "Clip lớn hơn 20 MB." : "Ảnh lớn hơn 20 MB.";
  if (bodyTooLarge(request)) return badRequest(tooLarge);
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return badRequest("Chưa chọn ảnh.");
  if (file.size > MAX_IMAGE_BYTES) return badRequest(tooLarge);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const r = folder === "guides" ? await putClip(bytes, folder) : await putImage(bytes, folder);
  return r.ok ? Response.json({ key: r.key }, { status: 201 }) : badRequest(r.message);
}
