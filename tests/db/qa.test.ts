import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanTestUsers, makeActor } from "./helpers";
import { SESSION_COOKIE, createSession } from "../../src/server/auth/session";
import { GET as videoRoute } from "../../src/app/api/admin/qa/[id]/video/route";
import { GET as posterRoute } from "../../src/app/api/admin/qa/[id]/poster/route";

const SITE = `http://${process.env.ADMIN_HOST ?? "admin.localhost"}:3100`;
let staffCookie: string;
let managerCookie: string;

beforeAll(async () => {
  await cleanTestUsers();
  staffCookie = (await createSession((await makeActor("qa_staff", "staff")).id)).token;
  managerCookie = (await createSession((await makeActor("qa_manager", "manager")).id)).token;
});
afterAll(cleanTestUsers);

const call = (route: typeof videoRoute, file: string) => (id: string, cookie?: string) =>
  route(
    new Request(`${SITE}/api/admin/qa/${id}/${file}`, {
      headers: cookie ? { Cookie: `${SESSION_COOKIE}=${cookie}` } : {},
    }),
    { params: Promise.resolve({ id }) },
  );
const video = call(videoRoute, "video");
const poster = call(posterRoute, "poster");

describe("clip của trang Hỏi đáp", () => {
  test("chưa đăng nhập nhận 401", async () => {
    expect((await video("review-customer")).status).toBe(401);
    expect((await poster("review-customer")).status).toBe(401);
  });

  test("câu nhân viên không thấy và câu không có trả 404", async () => {
    expect((await video("review-customer", staffCookie)).status).toBe(404);
    expect((await video("../samples/x", managerCookie)).status).toBe(404);
    expect((await poster("review-customer", staffCookie)).status).toBe(404);
  });

  test("người thấy câu được chuyển sang link S3 của qa/<id>.mp4, hết hạn sau 1 giờ", async () => {
    const r = await video("review-customer", managerCookie);
    expect(r.status).toBe(302);
    const url = new URL(r.headers.get("location")!);
    expect(url.pathname.endsWith("/qa/review-customer.mp4")).toBe(true);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(url.searchParams.get("response-content-type")).toBe("video/mp4");
  });

  test("ảnh bìa chuyển sang link S3 của qa/<id>.webp", async () => {
    const r = await poster("review-customer", managerCookie);
    expect(r.status).toBe(302);
    const url = new URL(r.headers.get("location")!);
    expect(url.pathname.endsWith("/qa/review-customer.webp")).toBe(true);
    expect(url.searchParams.get("response-content-type")).toBe("image/webp");
  });
});
