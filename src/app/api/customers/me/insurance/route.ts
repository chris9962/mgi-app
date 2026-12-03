import { ipFrom } from "@/server/audit";
import { jsonBody } from "@/server/http/responses";
import { requireStudent } from "@/server/http/student";
import { failResponse, zodFail } from "@/server/http/zod";
import { claimInsurance } from "@/server/insuranceOrders";
import { ClaimInsuranceForm, InsuranceOrderForm } from "@/lib/insuranceForm";

// Học sinh tự lấy bảo hiểm bằng mã voucher nhận qua Zalo của phụ huynh.
export async function POST(request: Request) {
  const auth = await requireStudent(request);
  if (!auth.ok) return auth.response;
  const body = await jsonBody(request);
  const order = InsuranceOrderForm.safeParse(body);
  if (!order.success) return zodFail(order.error);
  const claim = ClaimInsuranceForm.safeParse(body);
  if (!claim.success) return zodFail(claim.error);
  const r = await claimInsurance(
    auth.customer,
    claim.data.voucherCode,
    order.data,
    ipFrom(request),
  );
  return r.ok ? Response.json({ id: r.id }, { status: 201 }) : failResponse(r);
}
