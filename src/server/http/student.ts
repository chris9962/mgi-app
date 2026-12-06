import { configuredHosts, sameOrigin } from "@/lib/hosts";
import { customerFromRequest, type StudentCustomer } from "../customers";
import { dropTokenHeaders } from "../customerSessions";
import { forbidden } from "./responses";

type StudentAuth = { ok: true; customer: StudentCustomer } | { ok: false; response: Response };

// Bỏ token hỏng khỏi cookie: phiên đăng nhập đã đăng xuất thì máy không gửi lại token cũ.
export const studentUnauthorized = (request: Request) =>
  Response.json(
    { message: "Không tìm thấy hồ sơ trên máy này." },
    { status: 401, headers: dropTokenHeaders(request) },
  );

// Token đi trong header nên trang khác không gửi thay được; vẫn kiểm Origin để chặn form của trang lạ tạo hồ sơ rác.
export const fromStudentSite = (request: Request) => sameOrigin(request, configuredHosts().student);

// X-Customer-Id: hồ sơ tab đang hiện. Token thuộc hồ sơ khác thì không ghi, tab tải lại hồ sơ của mình.
export async function studentFromRequest(request: Request): Promise<StudentAuth> {
  const customer = await customerFromRequest(request);
  if (!customer) return { ok: false, response: studentUnauthorized(request) };
  const shown = request.headers.get("x-customer-id");
  if (shown && shown !== customer.id)
    return {
      ok: false,
      response: Response.json({ message: "Hồ sơ trên máy đã đổi." }, { status: 409 }),
    };
  return { ok: true, customer };
}

export async function requireStudent(request: Request): Promise<StudentAuth> {
  if (!fromStudentSite(request)) return { ok: false, response: forbidden() };
  return studentFromRequest(request);
}
