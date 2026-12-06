import { ownCustomerInfo } from "@/server/customers";
import { studentFromRequest } from "@/server/http/student";
import { failResponse } from "@/server/http/zod";

export async function GET(request: Request) {
  const auth = await studentFromRequest(request);
  if (!auth.ok) return auth.response;
  const r = await ownCustomerInfo(auth.customer);
  return r.ok ? Response.json(r.info) : failResponse(r);
}
