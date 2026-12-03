import { requireApi } from "@/server/auth/current";
import { addressSuggestions } from "@/server/addresses";
import { readParam } from "@/lib/urlParams";

export async function GET(request: Request) {
  const auth = await requireApi(request);
  if (!auth.ok) return auth.response;
  const r = await addressSuggestions(auth.user, readParam(new URL(request.url).searchParams, "q"));
  return r.ok ? Response.json(r.rows) : Response.json({ message: r.message }, { status: r.status });
}
