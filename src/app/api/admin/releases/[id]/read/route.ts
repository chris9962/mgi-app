import { requireApi } from "@/server/auth/current";
import { notFound } from "@/server/http/responses";
import { markReleaseRead } from "@/server/releases";
import { releaseById } from "@/lib/releases";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  // Kiểm id trước khi hỏi DB: ký tự NUL trong đường dẫn làm Postgres báo lỗi.
  if (!releaseById(id) || !(await markReleaseRead(auth.user.id, id))) return notFound();
  return new Response(null, { status: 204 });
}
