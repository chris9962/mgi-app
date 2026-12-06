import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { exportInsurance } from "@/server/exports";
import { excelResponse } from "@/server/http/excel";
import { readInsuranceFilters } from "@/server/insuranceList";
import { pickedKeys } from "@/lib/exportColumns";

export async function GET(request: Request) {
  const auth = await requireApi(request, "export_excel");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  const { filters } = await readInsuranceFilters(sp);
  return excelResponse(
    await exportInsurance(
      auth.user,
      filters,
      ipFrom(request),
      pickedKeys("insurance", sp.get("cols")),
    ),
  );
}
