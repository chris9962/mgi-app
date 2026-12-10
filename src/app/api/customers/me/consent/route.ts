import { ipFrom } from "@/server/audit";
import { acceptConsent } from "@/server/customers";
import { requireStudent } from "@/server/http/student";

export async function POST(request: Request) {
  const auth = await requireStudent(request);
  if (!auth.ok) return auth.response;
  await acceptConsent(auth.customer, ipFrom(request));
  return new Response(null, { status: 204 });
}
