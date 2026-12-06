import { ipFrom } from "@/server/audit";
import {
  dropTokenHeaders,
  endOwnSession,
  studentTokenFromRequest,
} from "@/server/customerSessions";
import { requireStudent } from "@/server/http/student";

export async function DELETE(request: Request) {
  const auth = await requireStudent(request);
  if (!auth.ok) return auth.response;
  await endOwnSession(auth.customer, ipFrom(request));
  return new Response(null, {
    status: 204,
    headers: dropTokenHeaders(request, studentTokenFromRequest(request)),
  });
}
