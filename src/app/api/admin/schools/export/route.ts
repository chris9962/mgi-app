import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { exportSchools } from "@/server/exports";
import { excelResponse } from "@/server/http/excel";
import { pickedKeys } from "@/lib/exportColumns";
import { readParam } from "@/lib/urlParams";

export async function GET(request: Request) {
  const auth = await requireApi(request, "export_excel");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  return excelResponse(
    await exportSchools(
      auth.user,
      readParam(sp, "q"),
      ipFrom(request),
      pickedKeys("schools", sp.get("cols")),
    ),
  );
}
