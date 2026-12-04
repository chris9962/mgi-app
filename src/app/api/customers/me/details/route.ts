import { ipFrom } from "@/server/audit";
import { updateOwnDetails } from "@/server/customers";
import { jsonBody } from "@/server/http/responses";
import { requireStudent } from "@/server/http/student";
import { failResponse, zodFail } from "@/server/http/zod";
import { CustomerEditForm } from "@/lib/customerForm";

export async function PATCH(request: Request) {
  const auth = await requireStudent(request);
  if (!auth.ok) return auth.response;
  const parsed = CustomerEditForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const r = await updateOwnDetails(auth.customer, parsed.data, ipFrom(request));
  return r.ok ? new Response(null, { status: 204 }) : failResponse(r);
}
