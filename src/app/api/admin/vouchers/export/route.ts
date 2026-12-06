import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { exportVouchers } from "@/server/exports";
import { excelResponse } from "@/server/http/excel";
import { pickedKeys } from "@/lib/exportColumns";
import { parseVoucherFilters } from "@/lib/voucherFilters";

export async function GET(request: Request) {
  const auth = await requireApi(request, "export_excel");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  return excelResponse(
    await exportVouchers(
      auth.user,
      parseVoucherFilters(sp),
      ipFrom(request),
      pickedKeys("vouchers", sp.get("cols")),
    ),
  );
}
