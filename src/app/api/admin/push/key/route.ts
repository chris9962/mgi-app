import { requireApi } from "@/server/auth/current";
import { vapidPublicKey } from "@/server/push";

// Đọc lúc chạy, không dùng biến NEXT_PUBLIC_*: bản dựng trong Docker không có .env nên chuỗi đóng băng lúc build là rỗng.
export async function GET(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  return Response.json({ publicKey: vapidPublicKey() });
}
