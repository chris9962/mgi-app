import { requireApi } from "@/server/auth/current";
import { listVouchers } from "@/server/vouchers";
import { parseVoucherFilters } from "@/lib/voucherFilters";

export async function GET(request: Request) {
  const auth = await requireApi(request, "vouchers");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  const list = await listVouchers(auth.user, parseVoucherFilters(sp), Number(sp.get("page")) || 1);
  // SĐT, địa chỉ, ngày sinh chỉ dùng cho hộp Tặng bảo hiểm, mà hộp đó do trang dựng.
  return Response.json({ ...list, rows: list.rows.map((r) => ({ ...r, info: null })) });
}
