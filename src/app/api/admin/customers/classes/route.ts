import { requireApi } from "@/server/auth/current";
import { searchClassOptions } from "@/server/classes";
import { readIds } from "@/lib/customerFilters";
import { readParam } from "@/lib/urlParams";

// Ô tìm lớp của bộ lọc trang Hồ sơ học sinh: chỉ lớp của các trường đang lọc, tối đa 20 dòng.
export async function GET(request: Request) {
  const auth = await requireApi(request, "customers");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  return Response.json(
    await searchClassOptions(readIds(readParam(sp, "school")), readParam(sp, "q")),
  );
}
