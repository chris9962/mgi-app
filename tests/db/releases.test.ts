import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { and, count, eq, like } from "drizzle-orm";
import { cleanTestUsers, makeActor, TEST_PREFIX } from "./helpers";
import { db } from "../../src/server/db/client";
import { releaseNotices, users } from "../../src/server/db/schema";
import { SESSION_COOKIE, createSession } from "../../src/server/auth/session";
import { announceRelease, markReleaseRead, pendingRelease } from "../../src/server/releases";
import { GET as pendingRoute } from "../../src/app/api/admin/releases/pending/route";
import { POST as readRoute } from "../../src/app/api/admin/releases/[id]/read/route";
import { RELEASES } from "../../src/lib/releases";
import type { Release } from "../../src/lib/releases/types";
import type { SessionUser } from "../../src/lib/types";

const SITE = `http://${process.env.ADMIN_HOST ?? "admin.localhost"}:3100`;
const TEST_RELEASE = `${TEST_PREFIX}release`;
const release = (id: string): Release => ({
  id,
  version: "0.0.1",
  title: `Cập nhật ${id}`,
  summary: "Tóm tắt.",
  sections: [],
});
const OLD = release(`${TEST_PREFIX}release_old`);
const NEW = release(`${TEST_PREFIX}release_new`);
const KNOWN = [NEW, OLD];

let staff: SessionUser;
let other: SessionUser;
let locked: SessionUser;

const cleanNotices = () =>
  db.delete(releaseNotices).where(like(releaseNotices.releaseId, `${TEST_PREFIX}%`));
const noticesOf = (userId: string) =>
  db.select().from(releaseNotices).where(eq(releaseNotices.userId, userId));
const addNotice = (userId: string, releaseId: string, createdAt = new Date()) =>
  db.insert(releaseNotices).values({ userId, releaseId, createdAt });

beforeAll(async () => {
  await cleanTestUsers();
  staff = await makeActor("rel_staff", "staff");
  other = await makeActor("rel_other", "manager");
  locked = await makeActor("rel_locked", "staff");
  await db.update(users).set({ active: false }).where(eq(users.id, locked.id));
});
beforeEach(async () => {
  await cleanNotices();
  for (const u of [staff, other, locked])
    await db.delete(releaseNotices).where(eq(releaseNotices.userId, u.id));
});
afterAll(async () => {
  await cleanNotices();
  await cleanTestUsers();
});

describe("gửi bản cập nhật", () => {
  const activeUsers = async () =>
    (await db.select({ n: count() }).from(users).where(eq(users.active, true)))[0].n;

  test("ghi cho mọi tài khoản đang hoạt động, bỏ tài khoản đã khoá", async () => {
    const r = await announceRelease(TEST_RELEASE);
    expect(r).toEqual({ alreadySent: false, recipients: await activeUsers() });
    expect((await noticesOf(staff.id)).map((n) => [n.releaseId, n.readAt])).toEqual([
      [TEST_RELEASE, null],
    ]);
    expect(await noticesOf(other.id)).toHaveLength(1);
    expect(await noticesOf(locked.id)).toEqual([]);
  });

  test("chạy thử thì chỉ đếm người nhận, không ghi dòng nào", async () => {
    const r = await announceRelease(TEST_RELEASE, true);
    expect(r).toEqual({ alreadySent: false, recipients: await activeUsers() });
    expect(await noticesOf(staff.id)).toEqual([]);
  });

  test("gửi lại bản đã gửi thì không ghi thêm; tài khoản tạo sau không nhận bản cũ", async () => {
    await announceRelease(TEST_RELEASE);
    const late = await makeActor("rel_late", "staff");
    expect(await announceRelease(TEST_RELEASE)).toEqual({ alreadySent: true, recipients: 0 });
    expect(await announceRelease(TEST_RELEASE, true)).toEqual({
      alreadySent: true,
      recipients: 0,
    });
    expect(await noticesOf(late.id)).toEqual([]);
  });

  test("hai lượt gửi cùng lúc vẫn mỗi người một dòng", async () => {
    await Promise.all([announceRelease(TEST_RELEASE), announceRelease(TEST_RELEASE)]);
    expect(await noticesOf(staff.id)).toHaveLength(1);
  });

  test("xoá tài khoản thì xoá luôn dòng của người đó", async () => {
    const gone = await makeActor("rel_gone", "staff");
    await addNotice(gone.id, TEST_RELEASE);
    await db.delete(users).where(eq(users.id, gone.id));
    expect(await noticesOf(gone.id)).toEqual([]);
  });
});

describe("bản cập nhật chưa đọc", () => {
  test("không có dòng nào thì trả null", async () => {
    expect(await pendingRelease(staff.id, KNOWN)).toBeNull();
  });

  test("hai bản chưa đọc thì trả bản gửi sau cùng; đọc xong bản đó thì trả bản còn lại", async () => {
    await addNotice(staff.id, OLD.id, new Date("2026-01-01T00:00:00Z"));
    await addNotice(staff.id, NEW.id, new Date("2026-01-02T00:00:00Z"));
    expect(await pendingRelease(staff.id, KNOWN)).toEqual({
      id: NEW.id,
      version: NEW.version,
      title: NEW.title,
      summary: NEW.summary,
    });
    await markReleaseRead(staff.id, NEW.id);
    expect((await pendingRelease(staff.id, KNOWN))?.id).toBe(OLD.id);
    await markReleaseRead(staff.id, OLD.id);
    expect(await pendingRelease(staff.id, KNOWN)).toBeNull();
  });

  test("dòng của bản không còn trong mã nguồn (máy chủ lùi bản) không che bản còn lại", async () => {
    await addNotice(staff.id, OLD.id, new Date("2026-01-01T00:00:00Z"));
    await addNotice(staff.id, NEW.id, new Date("2026-01-02T00:00:00Z"));
    expect((await pendingRelease(staff.id, [OLD]))?.id).toBe(OLD.id);
    expect(await pendingRelease(staff.id, [])).toBeNull();
  });

  test("dòng của người khác không tính", async () => {
    await addNotice(other.id, NEW.id);
    expect(await pendingRelease(staff.id, KNOWN)).toBeNull();
  });
});

describe("đánh dấu đã đọc", () => {
  test("ghi giờ đọc một lần, bấm lần hai giữ giờ cũ", async () => {
    await addNotice(staff.id, NEW.id);
    expect(await markReleaseRead(staff.id, NEW.id)).toBe(true);
    const [first] = await noticesOf(staff.id);
    expect(first.readAt).toBeInstanceOf(Date);
    expect(await markReleaseRead(staff.id, NEW.id)).toBe(true);
    expect((await noticesOf(staff.id))[0].readAt).toEqual(first.readAt);
  });

  test("bản chưa gửi cho người này thì trả false và không đụng dòng của người khác", async () => {
    await addNotice(other.id, NEW.id);
    expect(await markReleaseRead(staff.id, NEW.id)).toBe(false);
    expect((await noticesOf(other.id))[0].readAt).toBeNull();
  });
});

describe("route bản cập nhật", () => {
  const ID = RELEASES[0].id;
  let cookie: string;
  beforeAll(async () => {
    cookie = (await createSession(staff.id)).token;
  });
  const req = (
    path: string,
    init: { method?: string; origin?: string; anonymous?: boolean } = {},
  ) =>
    new Request(`${SITE}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Origin: init.origin ?? SITE,
        ...(init.anonymous ? {} : { Cookie: `${SESSION_COOKIE}=${cookie}` }),
      },
    });
  const read = (id: string, init: { origin?: string; anonymous?: boolean } = {}) =>
    readRoute(req(`/api/admin/releases/x/read`, { method: "POST", ...init }), {
      params: Promise.resolve({ id }),
    });

  test("chưa đăng nhập nhận 401, trang khác gửi lệnh đọc nhận 403", async () => {
    expect(
      (await pendingRoute(req("/api/admin/releases/pending", { anonymous: true }))).status,
    ).toBe(401);
    expect((await read(ID, { anonymous: true })).status).toBe(401);
    expect((await read(ID, { origin: "http://bank.localhost:3100" })).status).toBe(403);
  });

  test("Nhân viên không có quyền nào vẫn đọc được bản cập nhật; đọc xong thì hết chờ", async () => {
    expect(await (await pendingRoute(req("/api/admin/releases/pending"))).json()).toEqual({
      release: null,
    });
    await addNotice(staff.id, ID);
    const { version, title, summary } = RELEASES[0];
    expect(await (await pendingRoute(req("/api/admin/releases/pending"))).json()).toEqual({
      release: { id: ID, version, title, summary },
    });
    expect((await read(ID)).status).toBe(204);
    expect(await (await pendingRoute(req("/api/admin/releases/pending"))).json()).toEqual({
      release: null,
    });
    expect((await read(ID)).status).toBe(204);
    const [row] = await db
      .select({ readAt: releaseNotices.readAt })
      .from(releaseNotices)
      .where(and(eq(releaseNotices.userId, staff.id), eq(releaseNotices.releaseId, ID)));
    expect(row.readAt).not.toBeNull();
  });

  test("id lạ, id có ký tự NUL, bản chưa gửi cho người này đều nhận 404", async () => {
    expect((await read("1999-01-01")).status).toBe(404);
    expect((await read("2026\u0000")).status).toBe(404);
    expect((await read(ID)).status).toBe(404);
  });
});
