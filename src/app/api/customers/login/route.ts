import { ipFrom } from "@/server/audit";
import { redeemLoginLink, studentCookieHeader } from "@/server/customerSessions";
import { forbidden, jsonBody } from "@/server/http/responses";
import { fromStudentSite } from "@/server/http/student";
import { zodFail } from "@/server/http/zod";
import { getSettings } from "@/server/settings";
import { LoginLinkForm } from "@/lib/customerForm";

// POST, không mở link bằng GET: Zalo tải trước link để hiện bản xem trước, GET sẽ làm hết lượt dùng duy nhất của link.
export async function POST(request: Request) {
  if (!fromStudentSite(request)) return forbidden();
  const parsed = LoginLinkForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const r = await redeemLoginLink(parsed.data.code, ipFrom(request));
  if (r.ok)
    return Response.json(
      { id: r.customerId, schoolId: r.schoolId, token: r.token },
      { headers: { "Set-Cookie": studentCookieHeader(r.token) } },
    );
  return Response.json(
    { message: r.message, zaloUrl: (await getSettings()).zaloUrl },
    { status: r.status },
  );
}
