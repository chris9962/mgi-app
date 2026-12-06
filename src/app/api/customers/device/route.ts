import {
  deviceCookieHeader,
  deviceTokensFromCookies,
  isStudentToken,
} from "@/server/customerSessions";
import { deviceProfiles } from "@/server/studentDevice";

// Header thay query: token không được nằm trong URL, log Nginx ghi URL.
export async function GET(request: Request) {
  const sent = (request.headers.get("x-student-tokens") ?? "").split(".").filter(isStudentToken);
  const profiles = await deviceProfiles([...sent, ...deviceTokensFromCookies(request)]);
  return Response.json(
    { profiles },
    { headers: { "Set-Cookie": deviceCookieHeader(profiles.map((p) => p.token)) } },
  );
}
