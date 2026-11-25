import { requireApi } from "@/server/auth/current";
import { searchSchoolOptions } from "@/server/schools";
import { readParam } from "@/lib/urlParams";

// Ô tìm trường của bộ lọc trang Bảo hiểm: người chỉ có quyền Bảo hiểm không gọi được route của trang Mã voucher.
export async function GET(request: Request) {
  const auth = await requireApi(request, "insurance");
  if (!auth.ok) return auth.response;
  return Response.json(
    await searchSchoolOptions(readParam(new URL(request.url).searchParams, "q"), { closed: true }),
  );
}
