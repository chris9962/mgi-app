import { ipFrom } from "@/server/audit";
import { createCustomer } from "@/server/customers";
import { studentCookieHeader } from "@/server/customerSessions";
import { forbidden, jsonBody } from "@/server/http/responses";
import { fromStudentSite } from "@/server/http/student";
import { failResponse, zodFail } from "@/server/http/zod";
import { getSettings } from "@/server/settings";
import { CustomerForm } from "@/lib/customerForm";

// B1 không cần token; giới hạn số lần tạo theo IP làm ở Nginx.
export async function POST(request: Request) {
  if (!fromStudentSite(request)) return forbidden();
  const parsed = CustomerForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const r = await createCustomer(parsed.data, ipFrom(request));
  if (r.ok)
    return Response.json(
      { id: r.id, token: r.token },
      { status: 201, headers: { "Set-Cookie": studentCookieHeader(r.token) } },
    );
  if (r.duplicate)
    return Response.json(
      { message: r.message, duplicate: true, zaloUrl: (await getSettings()).zaloUrl },
      { status: 409 },
    );
  return failResponse(r);
}
