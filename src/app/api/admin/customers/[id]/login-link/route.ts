import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { createLoginLink } from "@/server/customerLogin";
import { isUuid, notFound } from "@/server/http/responses";
import { failResponse } from "@/server/http/zod";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApi(request, "customers");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const r = await createLoginLink(auth.user, id, ipFrom(request));
  return r.ok
    ? Response.json({ url: r.url, expiresAt: r.expiresAt, parentPhone: r.parentPhone })
    : failResponse(r);
}
