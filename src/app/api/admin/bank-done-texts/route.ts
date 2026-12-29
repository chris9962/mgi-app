import { requireApi } from "@/server/auth/current";
import { ipFrom } from "@/server/audit";
import { createBankDoneText } from "@/server/bankDoneTexts";
import { jsonBody } from "@/server/http/responses";
import { failResponse, zodFail } from "@/server/http/zod";
import { BankDoneTextForm } from "@/lib/bankDoneTextForm";

export async function POST(request: Request) {
  const auth = await requireApi(request, "system");
  if (!auth.ok) return auth.response;
  const parsed = BankDoneTextForm.safeParse(await jsonBody(request));
  if (!parsed.success) return zodFail(parsed.error);
  const r = await createBankDoneText(auth.user, parsed.data, ipFrom(request));
  return r.ok ? Response.json({ id: r.id }, { status: 201 }) : failResponse(r);
}
