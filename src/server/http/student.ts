import { configuredHosts, sameOrigin } from "@/lib/hosts";
import { customerFromRequest, type StudentCustomer } from "../customers";
import { expiredStudentCookie } from "../customerSessions";
import { forbidden } from "./responses";

// Xoá luôn cookie: phiên đăng nhập đã đăng xuất thì máy không gửi lại cookie cũ.
export const studentUnauthorized = () =>
  Response.json(
    { message: "Không tìm thấy hồ sơ trên máy này." },
    { status: 401, headers: { "Set-Cookie": expiredStudentCookie() } },
  );

// Token đi trong header nên trang khác không gửi thay được; vẫn kiểm Origin để chặn form của trang lạ tạo hồ sơ rác.
export const fromStudentSite = (request: Request) => sameOrigin(request, configuredHosts().student);

export async function requireStudent(
  request: Request,
): Promise<{ ok: true; customer: StudentCustomer } | { ok: false; response: Response }> {
  if (!fromStudentSite(request)) return { ok: false, response: forbidden() };
  const customer = await customerFromRequest(request);
  return customer ? { ok: true, customer } : { ok: false, response: studentUnauthorized() };
}
