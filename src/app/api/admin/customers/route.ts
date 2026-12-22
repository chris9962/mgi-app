import { requireApi } from "@/server/auth/current";
import { listCustomers, readCustomerFilters } from "@/server/customerList";

export async function GET(request: Request) {
  const auth = await requireApi(request, "customers");
  if (!auth.ok) return auth.response;
  const sp = new URL(request.url).searchParams;
  return Response.json(
    await listCustomers(
      auth.user,
      (await readCustomerFilters(sp)).filters,
      Number(sp.get("page")) || 1,
    ),
  );
}
