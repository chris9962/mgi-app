import { requireApi } from "@/server/auth/current";
import { listPvi360Orders } from "@/server/insuranceList";
import { parseInsuranceFilters } from "@/lib/insuranceFilters";
import { readParam } from "@/lib/urlParams";

// Danh sách cho extension tạo đơn HSSV trên PVI 360 (việc #116), kèm người đăng nhập để biết đơn nào do mình nhận.
export async function GET(request: Request) {
  const auth = await requireApi(request, "insurance");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  const list = await listPvi360Orders(
    auth.user,
    parseInsuranceFilters(sp),
    Number(readParam(sp, "page")),
  );
  return Response.json({ me: { id: auth.user.id, fullName: auth.user.fullName }, ...list });
}
