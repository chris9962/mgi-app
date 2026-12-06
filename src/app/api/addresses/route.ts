import { suggestAddresses } from "@/server/addresses";
import { studentFromRequest } from "@/server/http/student";
import { readParam } from "@/lib/urlParams";

// Ô Địa chỉ của hộp Nhận bảo hiểm ở web học sinh: chỉ hồ sơ có token mới gọi được.
export async function GET(request: Request) {
  const auth = await studentFromRequest(request);
  if (!auth.ok) return auth.response;
  return Response.json(await suggestAddresses(readParam(new URL(request.url).searchParams, "q")));
}
