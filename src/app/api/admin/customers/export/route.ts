import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { readCustomerFilters } from "@/server/customerList";
import { exportCustomers } from "@/server/exports";
import { excelResponse } from "@/server/http/excel";
import { pickedKeys } from "@/lib/exportColumns";

export async function GET(request: Request) {
  const auth = await requireApi(request, "export_excel");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  return excelResponse(
    await exportCustomers(
      auth.user,
      (await readCustomerFilters(sp)).filters,
      ipFrom(request),
      pickedKeys("customers", sp.get("cols")),
    ),
  );
}
