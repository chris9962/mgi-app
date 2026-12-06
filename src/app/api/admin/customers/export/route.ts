import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { exportCustomers } from "@/server/exports";
import { excelResponse } from "@/server/http/excel";
import { parseCustomerFilters } from "@/lib/customerFilters";
import { pickedKeys } from "@/lib/exportColumns";

export async function GET(request: Request) {
  const auth = await requireApi(request, "export_excel");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  return excelResponse(
    await exportCustomers(
      auth.user,
      parseCustomerFilters(sp),
      ipFrom(request),
      pickedKeys("customers", sp.get("cols")),
    ),
  );
}
