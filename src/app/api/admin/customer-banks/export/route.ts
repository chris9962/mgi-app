import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { readCustomerBankFilters } from "@/server/customerBankList";
import { exportCustomerBanks } from "@/server/exports";
import { excelResponse } from "@/server/http/excel";
import { pickedKeys } from "@/lib/exportColumns";

export async function GET(request: Request) {
  const auth = await requireApi(request, "export_excel");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  const { filters } = await readCustomerBankFilters(auth.user, sp);
  return excelResponse(
    await exportCustomerBanks(
      auth.user,
      filters,
      ipFrom(request),
      pickedKeys("customer-banks", sp.get("cols")),
    ),
  );
}
