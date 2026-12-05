import { requireApi } from "@/server/auth/current";
import { unreadCount } from "@/server/notifications";

// Tách khỏi route danh sách: chuông hỏi lại mỗi phút trên mọi trang, câu này chỉ đếm trên chỉ mục chưa đọc.
export async function GET(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  return Response.json({ unread: await unreadCount(auth.user.id) });
}
