import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, gte, inArray, like, sql } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import {
  insuranceOrderEvents,
  insuranceOrders,
  notifications,
  opsAlerts,
  users,
  zaloMessages,
} from "../../src/server/db/schema";
import { createOrder } from "../../src/server/insuranceOrders";
import {
  listNotifications,
  markRead,
  notifyUsers,
  readPrefs,
  recipientsFor,
  setPref,
  unreadCount,
} from "../../src/server/notifications";
import { certificateAlerts, claimAlert, workerAlerts } from "../../src/server/opsAlerts";
import { notifyPviRound, notifyZaloFailed } from "../../src/server/workerNotices";
import { InsuranceOrderForm } from "../../src/lib/insuranceForm";
import type { SessionUser } from "../../src/lib/types";

// Người nhận lấy theo quyền trên cả DB local, nên thông báo gửi cho người dùng thật của DB local được xoá theo mốc giờ của file.
const suiteStart = new Date();
let p: Program;
let admin: SessionUser;
let mutedAdmin: SessionUser;
let insuranceStaff: SessionUser;
let plainStaff: SessionUser;
let staffA: SessionUser;
let staffB: SessionUser;

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("ntf", ["A", "B"]);
  admin = await makeActor("ntf_admin", "admin");
  mutedAdmin = await makeActor("ntf_muted", "admin");
  insuranceStaff = await makeActor("ntf_insurance", "staff", ["insurance", "vouchers"]);
  plainStaff = await makeActor("ntf_plain", "staff", ["vouchers"]);
  staffA = await makeActor("ntf_bank_a", "staff", [], [p.bank.A]);
  staffB = await makeActor("ntf_bank_b", "staff", [], [p.bank.B]);
  await setPref(mutedAdmin.id, "pvi_call_failed", false);
});

afterAll(async () => {
  await db.delete(notifications).where(gte(notifications.createdAt, suiteStart));
  await db.delete(opsAlerts).where(gte(opsAlerts.at, suiteStart));
  await cleanTestUsers();
});

const message = (n: number) => ({ title: `Tiêu đề ${n}`, body: `Nội dung ${n}`, url: `/x/${n}` });

describe("người nhận theo quyền và công tắc", () => {
  test("Đơn cần làm tay: người có quyền Bảo hiểm; tài khoản khoá không nhận", async () => {
    const locked = await makeActor("ntf_locked", "admin");
    await db.update(users).set({ active: false }).where(eq(users.id, locked.id));
    const ids = await recipientsFor("order_manual");
    expect([admin.id, insuranceStaff.id, p.manager.id].every((id) => ids.includes(id))).toBe(true);
    expect([plainStaff.id, staffA.id, locked.id].some((id) => ids.includes(id))).toBe(false);
  });

  test("Gọi PVI không được: chỉ Quản trị, bỏ người đã tắt loại này", async () => {
    const ids = await recipientsFor("pvi_call_failed");
    expect(ids).toContain(admin.id);
    expect([mutedAdmin.id, p.manager.id, insuranceStaff.id].some((id) => ids.includes(id))).toBe(
      false,
    );
  });

  test("công tắc: chưa đụng là bật, tắt rồi bật lại ghi đè dòng cũ", async () => {
    expect(Object.values(await readPrefs(plainStaff.id)).every(Boolean)).toBe(true);
    await setPref(plainStaff.id, "order_manual", false);
    expect((await readPrefs(plainStaff.id)).order_manual).toBe(false);
    await setPref(plainStaff.id, "order_manual", true);
    expect((await readPrefs(plainStaff.id)).order_manual).toBe(true);
  });
});

describe("danh sách, chưa đọc, đã đọc", () => {
  test("mỗi người chỉ thấy thông báo của mình, mới nhất trước, 15 dòng một trang", async () => {
    for (let n = 1; n <= 16; n++) await notifyUsers([staffB.id], "zalo_failed", message(n));
    expect(await notifyUsers([staffA.id], "zalo_failed", message(99))).toBe(1);
    const first = await listNotifications(staffB.id, 1);
    expect([first.rows.length, first.total, first.unread]).toEqual([15, 16, 16]);
    expect(first.rows[0]).toMatchObject({ kind: "zalo_failed", ...message(16), read: false });
    expect((await listNotifications(staffB.id, 2)).rows.map((r) => r.title)).toEqual(["Tiêu đề 1"]);
  });

  test("đánh dấu một dòng chỉ được dòng của mình; bỏ trống id là đánh dấu hết", async () => {
    const [theirs] = (await listNotifications(staffA.id, 1)).rows;
    await markRead(staffB.id, theirs.id);
    expect(await unreadCount(staffA.id)).toBe(1);
    const [mine] = (await listNotifications(staffB.id, 1)).rows;
    await markRead(staffB.id, mine.id);
    expect(await unreadCount(staffB.id)).toBe(15);
    await markRead(staffB.id);
    expect(await unreadCount(staffB.id)).toBe(0);
  });
});

describe("cảnh báo của ops-watch", () => {
  test("mốc cooldown 0 báo đúng một lần; mốc có cooldown báo lại khi đã cũ", async () => {
    expect(await claimAlert("zz_test:once", 0)).toBe(true);
    expect(await claimAlert("zz_test:once", 0)).toBe(false);
    expect(await claimAlert("zz_test:again", 30)).toBe(true);
    expect(await claimAlert("zz_test:again", 30)).toBe(false);
    await db.execute(
      sql`update ops_alerts set at = now() - interval '31 minutes' where key = 'zz_test:again'`,
    );
    expect(await claimAlert("zz_test:again", 30)).toBe(true);
    await db.delete(opsAlerts).where(like(opsAlerts.key, "zz_test:%"));
  });

  test("worker: dừng thì báo, vẫn dừng thì chờ hết 30 phút, chạy lại thì xoá mốc", async () => {
    const name = "zz_test_worker";
    const last = new Map<string, { id: string; restarts: number }>();
    const stopped = { id: "c1", status: "exited", restarts: 0, finishedAt: "0001-01-01T00:00:00Z" };
    const running = { ...stopped, status: "running" };
    expect(await workerAlerts([name], () => stopped, last, 30)).toEqual([
      "zz_test_worker không chạy",
    ]);
    expect(await workerAlerts([name], () => stopped, last, 30)).toEqual([]);
    expect(await workerAlerts([name], () => running, last, 30)).toEqual([]);
    expect(await workerAlerts([name], () => ({ ...running, restarts: 2 }), last, 30)).toEqual([
      "zz_test_worker vừa khởi động lại 2 lần",
    ]);
    // Container dựng lại lúc deploy mang id mới: không tính là khởi động lại.
    expect(
      await workerAlerts([name], () => ({ ...running, id: "c2", restarts: 5 }), last, 30),
    ).toEqual([]);
    await db.delete(opsAlerts).where(like(opsAlerts.key, `worker:${name}`));
  });

  test("đơn Đợi GCN: báo ở mốc 10 phút, nhắc ở mốc 15 phút, mỗi mốc một lần", async () => {
    const seller = await makeActor("ntf_seller", "staff", ["vouchers", "insurance"]);
    const c = await insertCustomer(p, {
      fullName: "Ntf Trần Minh Anh",
      phone: "0987654321",
      status: "reviewed",
      banks: [{ key: "A", status: "passed" }],
    });
    const v = await insertVoucher(c.id);
    const r = await createOrder(
      seller,
      v.id,
      InsuranceOrderForm.parse({
        product: "motorbike",
        startDate: "2026-11-26",
        fullName: "Ntf Trần Minh Anh",
        phone: "0987654321",
        address: "12 Lê Lợi",
        licensePlate: "84B1-12345",
        vehicleType: "1002",
        chassisNumber: "",
        engineNumber: "",
        acceptOverlap: true,
      }),
      null,
      new Date("2026-11-25T03:00:00Z"),
    );
    if (!r.ok) throw new Error(r.message);
    const [order] = await db
      .update(insuranceOrders)
      .set({ status: "awaiting_certificate" })
      .where(eq(insuranceOrders.id, r.id))
      .returning();
    const entered = async (minutesAgo: number) => {
      await db
        .delete(insuranceOrderEvents)
        .where(
          and(
            eq(insuranceOrderEvents.orderId, order.id),
            eq(insuranceOrderEvents.toStatus, "awaiting_certificate"),
          ),
        );
      await db.insert(insuranceOrderEvents).values({
        orderId: order.id,
        fromStatus: "creating",
        toStatus: "awaiting_certificate",
        createdAt: new Date(Date.now() - minutesAgo * 60_000),
      });
    };
    const mine = async () =>
      (await certificateAlerts()).filter((g) => g.codes.includes(order.code)).map((g) => g.mark);
    await entered(5);
    expect(await mine()).toEqual([]);
    await entered(12);
    expect(await mine()).toEqual([10]);
    expect(await mine()).toEqual([]);
    await entered(16);
    expect(await mine()).toEqual([15]);
    expect(await mine()).toEqual([]);
  });
});

describe("đơn cần làm tay lúc tạo", () => {
  test("đơn bảo hiểm học sinh vào thẳng Chờ làm tay: báo người có quyền Bảo hiểm; đơn xe máy thì không", async () => {
    const seller = await makeActor("ntf_creator", "staff", ["vouchers"]);
    const create = async (product: "student" | "motorbike", fullName: string) => {
      const c = await insertCustomer(p, {
        fullName,
        phone: "0987654321",
        status: "reviewed",
        banks: [{ key: "A", status: "passed" }],
      });
      const v = await insertVoucher(c.id);
      const r = await createOrder(
        seller,
        v.id,
        InsuranceOrderForm.parse(
          product === "student"
            ? {
                product,
                startDate: "2026-11-26",
                fullName,
                className: "11A3",
                dob: "2000-05-15",
                gender: "female",
              }
            : {
                product,
                startDate: "2026-11-26",
                fullName,
                phone: "0987654321",
                address: "12 Lê Lợi",
                licensePlate: "84B1-54321",
                vehicleType: "1002",
                chassisNumber: "",
                engineNumber: "",
                acceptOverlap: true,
              },
        ),
        null,
        new Date("2026-11-25T03:00:00Z"),
      );
      if (!r.ok) throw new Error(r.message);
      return (await db.select().from(insuranceOrders).where(eq(insuranceOrders.id, r.id)))[0];
    };
    const student = await create("student", "Ntf Phạm Gia Huy");
    const motorbike = await create("motorbike", "Ntf Đỗ Minh Khang");
    const got = async (u: SessionUser, id: string) =>
      (
        await db
          .select()
          .from(notifications)
          .where(and(eq(notifications.userId, u.id), eq(notifications.url, `/insurance/${id}`)))
      ).map((r) => [r.kind, r.title, r.body]);
    expect(student.status).toBe("manual_queued");
    expect(await got(insuranceStaff, student.id)).toEqual([
      ["order_manual", "Đơn cần làm tay", `${student.code} - Bảo hiểm tai nạn học sinh 1 năm`],
    ]);
    expect(
      [await got(admin, student.id), await got(seller, student.id)].map((r) => r.length),
    ).toEqual([1, 0]);
    expect(await got(admin, motorbike.id)).toEqual([]);
  });
});

describe("thông báo của worker", () => {
  test("worker PVI: Đơn cần làm tay tới người có quyền Bảo hiểm, Gọi PVI không được tới Quản trị", async () => {
    const lines = await notifyPviRound({
      manual: [
        { id: "00000000-0000-4000-8000-000000000001", code: "ZZNTF-1", note: "PVI từ chối: x" },
      ],
      callFailed: [
        {
          id: "00000000-0000-4000-8000-000000000002",
          code: "ZZNTF-2",
          note: "Gọi PVI hỏng lần 1/5: y",
        },
      ],
    });
    expect(lines).toHaveLength(2);
    const bodies = async (u: SessionUser) =>
      (await listNotifications(u.id, 1)).rows
        .filter((r) => r.body.startsWith("ZZNTF-"))
        .map((r) => [r.title, r.body, r.url]);
    expect(await bodies(insuranceStaff)).toEqual([
      [
        "Đơn cần làm tay",
        "ZZNTF-1 - PVI từ chối: x",
        "/insurance/00000000-0000-4000-8000-000000000001",
      ],
    ]);
    expect((await bodies(admin)).map((b) => b[0]).sort()).toEqual([
      "Gọi PVI không được",
      "Đơn cần làm tay",
    ]);
    expect((await bodies(mutedAdmin)).map((b) => b[0])).toEqual(["Đơn cần làm tay"]);
  });

  test("tin Zalo lỗi: chỉ người xem được hồ sơ đó; người đã tắt loại này không nhận", async () => {
    const c = await insertCustomer(p, {
      fullName: "Ntf Lê Thu Hà",
      phone: "0987654321",
      status: "reviewed",
      banks: [{ key: "A", status: "passed" }],
    });
    const [msg] = await db
      .insert(zaloMessages)
      .values({
        customerId: c.id,
        kind: "voucher",
        toPhone: "0987654321",
        status: "failed",
        attempts: 1,
        error: "SĐT không có tài khoản Zalo",
      })
      .returning();
    await setPref(p.manager.id, "zalo_failed", false);
    await notifyZaloFailed([msg.id]);
    const got = async (u: SessionUser) =>
      (await db.select().from(notifications).where(eq(notifications.userId, u.id)))
        .filter((r) => r.body.startsWith("Ntf Lê Thu Hà"))
        .map((r) => [r.title, r.body, r.url]);
    expect(await got(staffA)).toEqual([
      [
        "Tin Zalo mã voucher lỗi",
        "Ntf Lê Thu Hà - Tin Zalo lỗi: SĐT không có tài khoản Zalo",
        "/zalo?status=failed",
      ],
    ]);
    expect(await got(admin)).toHaveLength(1);
    expect([await got(staffB), await got(p.manager), await got(plainStaff)]).toEqual([[], [], []]);
    await db.delete(zaloMessages).where(inArray(zaloMessages.id, [msg.id]));
  });
});
