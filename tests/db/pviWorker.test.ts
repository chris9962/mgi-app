import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { desc, eq, inArray } from "drizzle-orm";
import { ALL_API, cleanTestUsers, makeActor, setPviRoutes } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import { customers, insuranceOrderEvents, insuranceOrders } from "../../src/server/db/schema";
import { cancelOrder, createOrder, toManual } from "../../src/server/insuranceOrders";
import { PviError } from "../../src/server/pvi/client";
import type { Policy } from "../../src/server/pvi/orders";
import {
  CANCELLED_MAX_ATTEMPTS,
  MAX_CREATE_ATTEMPTS,
  runPviRound,
  type PviDeps,
} from "../../src/server/pvi/worker";
import { InsuranceOrderForm } from "../../src/lib/insuranceForm";
import type { SessionUser } from "../../src/lib/types";

// PVI thật là hệ ngoài: mọi lệnh gọi trong file này là hàm giả, không lệnh nào ra mạng.
let p: Program;
let seller: SessionUser;
let restoreRoutes: () => Promise<void>;
const start = new Date("2026-11-25T03:00:00Z");
const policy: Policy = {
  policyNumber: "P-1",
  policyGcn: "G-1",
  serialNumber: "S-1",
  url: "https://pvi.test/gcn.pdf",
};

function fakePvi(patch: Partial<PviDeps> = {}) {
  let at = start;
  const sent: { id: string; address: string; startDate: string }[] = [];
  const removed: string[] = [];
  const deps: PviDeps = {
    prepare: (o) => ({
      send: async () => {
        sent.push({ id: o.id, address: o.address, startDate: o.startDate });
        return { prKey: 77 };
      },
    }),
    findPolicy: async () => null,
    saveCertificate: async () => ({ ok: true, key: "certificates/2026-11-25/gcn.webp" }),
    removeImage: async (key) => void removed.push(key),
    now: () => at,
    log: () => {},
    ...patch,
  };
  return { deps, sent, removed, tick: (ms: number) => (at = new Date(at.getTime() + ms)) };
}
const failing =
  (e: unknown): PviDeps["prepare"] =>
  () => ({ send: () => Promise.reject(e) });

async function queuedOrder() {
  const c = await insertCustomer(p, {
    fullName: "Pviwk Trần Minh Anh",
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
      fullName: "Pviwk Trần Minh Anh",
      phone: "0987654321",
      address: "12 Lê Lợi",
      licensePlate: "84B1-12345",
      vehicleType: "1002",
      chassisNumber: "",
      engineNumber: "",
      acceptOverlap: true,
    }),
    null,
    start,
  );
  if (!r.ok) throw new Error(r.message);
  return r.id;
}
const row = async (id: string) =>
  (await db.select().from(insuranceOrders).where(eq(insuranceOrders.id, id)))[0];
const set = (id: string, values: Partial<typeof insuranceOrders.$inferInsert>) =>
  db.update(insuranceOrders).set(values).where(eq(insuranceOrders.id, id));
const lastNote = async (id: string) =>
  (
    await db
      .select()
      .from(insuranceOrderEvents)
      .where(eq(insuranceOrderEvents.orderId, id))
      .orderBy(desc(insuranceOrderEvents.id))
      .limit(1)
  )[0].note;
const round = (deps: PviDeps) => runPviRound(deps, [p.schoolId]);
const NONE = { manual: [], callFailed: [] };

beforeAll(async () => {
  await cleanTestUsers();
  restoreRoutes = await setPviRoutes(ALL_API);
  p = await setupProgram("pviwk", ["A"]);
  seller = await makeActor("pviwk_seller", "staff", ["vouchers", "insurance"]);
});
// Mỗi ca chỉ có đơn của ca đó trong hàng chờ.
beforeEach(async () => {
  await db
    .delete(insuranceOrders)
    .where(
      inArray(
        insuranceOrders.customerId,
        db.select({ id: customers.id }).from(customers).where(eq(customers.schoolId, p.schoolId)),
      ),
    );
});
afterAll(async () => {
  await restoreRoutes();
  await cleanTestUsers();
});

describe("gửi đơn", () => {
  test("PVI nhận: sang Đợi GCN, khoá sửa; vòng sau không gửi lần hai", async () => {
    const id = await queuedOrder();
    const f = fakePvi();
    expect(await round(f.deps)).toEqual({ more: false, stop: false, notices: NONE });
    const r = await row(id);
    expect([r.status, r.pviSentAt !== null]).toEqual(["awaiting_certificate", true]);
    expect(await lastNote(id)).toBe("PVI nhận đơn, Pr_key 77");
    await round(f.deps);
    expect(f.sent).toHaveLength(1);
  });

  test("hai worker cùng lúc: PVI chỉ nhận một lệnh", async () => {
    await queuedOrder();
    const f = fakePvi();
    await Promise.all([round(f.deps), round(f.deps)]);
    expect(f.sent).toHaveLength(1);
  });

  test("PVI từ chối rõ: sang Chờ làm tay, mở lại việc sửa", async () => {
    const id = await queuedOrder();
    await round(
      fakePvi({ prepare: failing(new PviError("business", "Dữ liệu không hợp lệ", "-404")) }).deps,
    );
    const r = await row(id);
    expect([r.status, r.pviSentAt]).toEqual(["manual_queued", null]);
    expect(await lastNote(id)).toContain("PVI từ chối");
  });

  test("lượt trước không rõ kết quả rồi PVI từ chối hoặc thiếu cấu hình: vẫn khoá sửa", async () => {
    for (const [prepare, to] of [
      [failing(new PviError("business", "Dữ liệu không hợp lệ", "-404")), "manual_queued"],
      [
        () => {
          throw new PviError("config", "thiếu cấu hình");
        },
        "queued",
      ],
      [
        () => {
          throw new Error("thiếu địa chỉ");
        },
        "manual_queued",
      ],
    ] as [PviDeps["prepare"], string][]) {
      const id = await queuedOrder();
      await set(id, { pviSentAt: start });
      await round(fakePvi({ prepare }).deps);
      const r = await row(id);
      expect([r.status, r.pviSentAt]).toEqual([to as typeof r.status, start]);
      await set(id, { status: "cancelled", pviSentAt: null });
    }
  });

  test("lượt trước không rõ kết quả: PVI trả -555 thì giữ ngày cũ, PVI nhận ở lượt này thì ghi ngày đã dời", async () => {
    const past = { pviSentAt: start, startDate: "2026-11-20", endDate: "2027-11-20" };
    const kept = await queuedOrder();
    await set(kept, past);
    await round(fakePvi({ prepare: failing(new PviError("business", "trùng", "-555")) }).deps);
    expect((await row(kept)).startDate).toBe("2026-11-20");
    const moved = await queuedOrder();
    await set(moved, past);
    const f = fakePvi();
    await round(f.deps);
    expect(f.sent[0].startDate).toBe("2026-11-25");
    expect((await row(moved)).startDate).toBe("2026-11-25");
    expect(await lastNote(moved)).toContain("ngày bắt đầu dời sang 25/11/2026");
  });

  test("nhận lệnh dừng giữa vòng: làm xong đơn đang gửi, đơn sau ở lại hàng chờ", async () => {
    const first = await queuedOrder();
    const second = await queuedOrder();
    const f = fakePvi();
    await runPviRound(f.deps, [p.schoolId], () => f.sent.length > 0);
    expect([(await row(first)).status, (await row(second)).status]).toEqual([
      "awaiting_certificate",
      "queued",
    ]);
  });

  test("đơn cần báo của vòng: PVI từ chối và dữ liệu sai vào Đơn cần làm tay, -555 không báo", async () => {
    const refused = await queuedOrder();
    const refusedRound = await round(
      fakePvi({ prepare: failing(new PviError("business", "Biển số không hợp lệ", "-404")) }).deps,
    );
    const { code } = await row(refused);
    expect(refusedRound.notices).toEqual({
      manual: [{ id: refused, code, note: "PVI từ chối: business -404 - Biển số không hợp lệ" }],
      callFailed: [],
    });
    await set(refused, { status: "cancelled" });
    const invalid = await queuedOrder();
    const invalidRound = await round(
      fakePvi({
        prepare: () => {
          throw new Error("thiếu địa chỉ");
        },
      }).deps,
    );
    expect(invalidRound.notices.manual.map((n) => [n.id, n.note])).toEqual([
      [invalid, "Dữ liệu đơn không hợp lệ: thiếu địa chỉ"],
    ]);
    await set(invalid, { status: "cancelled" });
    await queuedOrder();
    expect(
      (await round(fakePvi({ prepare: failing(new PviError("business", "trùng", "-555")) }).deps))
        .notices,
    ).toEqual(NONE);
  });

  test("PVI trả -555: đơn đã có từ lượt trước, sang Đợi GCN", async () => {
    const id = await queuedOrder();
    await round(fakePvi({ prepare: failing(new PviError("business", "trùng", "-555")) }).deps);
    expect((await row(id)).status).toBe("awaiting_certificate");
  });

  test("lỗi mạng: về hàng chờ, mỗi vòng một lượt; đủ 5 lượt thì làm tay và vẫn khoá sửa", async () => {
    const id = await queuedOrder();
    const { deps } = fakePvi({ prepare: failing(new PviError("network", "hết giờ")) });
    for (let i = 1; i < MAX_CREATE_ATTEMPTS; i++) {
      const { more, stop, notices } = await round(deps);
      // Chỉ lần hỏng đầu báo Gọi PVI không được, các lần sau không báo lại.
      expect([more, stop, notices.manual, notices.callFailed.map((n) => n.note)]).toEqual([
        false,
        false,
        [],
        i === 1 ? ["Gọi PVI hỏng lần 1/5: network - hết giờ"] : [],
      ]);
      expect([(await row(id)).status, (await row(id)).pviAttempts]).toEqual(["queued", i]);
    }
    const { notices } = await round(deps);
    expect([notices.manual.map((n) => n.id), notices.callFailed]).toEqual([[id], []]);
    const r = await row(id);
    expect([r.status, r.pviSentAt !== null]).toEqual(["manual_queued", true]);
    expect(await lastNote(id)).toContain("CÓ THỂ đã có trên PVI");
  });

  test("tai nạn học sinh: PVI báo trùng mã bằng -503 thì sang Đợi GCN; xe máy nhận -503 thì làm tay", async () => {
    const duplicate = failing(new PviError("business", "ma giao dich da ton tai", "-503"));
    const id = await queuedOrder();
    await set(id, { product: "student" });
    await round(fakePvi({ prepare: duplicate }).deps);
    expect((await row(id)).status).toBe("awaiting_certificate");
    expect(await lastNote(id)).toBe("PVI trả -503: đơn đã có từ lượt gửi trước");
    const motorbike = await queuedOrder();
    await round(fakePvi({ prepare: duplicate }).deps);
    expect((await row(motorbike)).status).toBe("manual_queued");
  });

  test("dữ liệu đơn sai: sang làm tay, không gọi PVI; thiếu cấu hình: đơn về hàng chờ, worker dừng", async () => {
    const id = await queuedOrder();
    await round(
      fakePvi({
        prepare: () => {
          throw new Error("thiếu địa chỉ");
        },
      }).deps,
    );
    expect([(await row(id)).status, (await row(id)).pviSentAt]).toEqual(["manual_queued", null]);
    await set(id, { status: "queued" });
    expect(
      await round(
        fakePvi({
          prepare: () => {
            throw new PviError("config", "thiếu cấu hình");
          },
        }).deps,
      ),
    ).toEqual({ more: false, stop: true, notices: NONE });
    expect([(await row(id)).status, (await row(id)).pviSentAt]).toEqual(["queued", null]);
  });

  test("worker chết lúc đang gửi: đơn mắc Đang tạo quá 2 phút về hàng chờ, chưa quá thì để yên", async () => {
    const id = await queuedOrder();
    await set(id, { status: "creating", updatedAt: new Date(start.getTime() - 60_000) });
    const f = fakePvi();
    await round(f.deps);
    expect((await row(id)).status).toBe("creating");
    f.tick(61_000);
    await round(f.deps);
    expect((await row(id)).status).toBe("awaiting_certificate");
  });

  test("gửi bản dữ liệu đọc sau khi khoá đơn; ngày bắt đầu đã qua thì dời sang ngày gửi, ngày kết thúc giữ nguyên", async () => {
    const id = await queuedOrder();
    await set(id, { address: "20 Trần Phú", startDate: "2026-11-20", endDate: "2027-11-20" });
    const f = fakePvi();
    await round(f.deps);
    expect(f.sent).toEqual([{ id, address: "20 Trần Phú", startDate: "2026-11-25" }]);
    expect([(await row(id)).startDate, (await row(id)).endDate]).toEqual([
      "2026-11-25",
      "2027-11-20",
    ]);
  });
});

describe("lấy giấy chứng nhận", () => {
  async function waiting() {
    const id = await queuedOrder();
    await set(id, { status: "awaiting_certificate", pviSentAt: start });
    return id;
  }

  test("PVI cấp xong: lưu số, ảnh, sang Hoàn thành", async () => {
    const id = await waiting();
    await round(fakePvi({ findPolicy: async () => policy }).deps);
    const r = await row(id);
    expect([r.status, r.policyNumber, r.policyGcn, r.serialNumber, r.certificateKey]).toEqual([
      "done",
      "P-1",
      "G-1",
      "S-1",
      "certificates/2026-11-25/gcn.webp",
    ]);
  });

  test("chưa cấp thì 30 giây sau mới hỏi lại; sau 60 lần thì 5 phút hỏi một lần", async () => {
    const id = await waiting();
    let asked = 0;
    const f = fakePvi({ findPolicy: async () => ((asked += 1), null) });
    await round(f.deps);
    await round(f.deps);
    expect(asked).toBe(1);
    f.tick(31_000);
    await round(f.deps);
    expect(asked).toBe(2);
    await set(id, { certificateAttempts: 60 });
    f.tick(31_000);
    await round(f.deps);
    expect(asked).toBe(2);
    f.tick(300_000);
    await round(f.deps);
    expect(asked).toBe(3);
  });

  test("lỗi ở máy mình không cộng số lần; lỗi phía PVI thì cộng", async () => {
    const id = await waiting();
    const save = (pviFault: boolean) =>
      fakePvi({
        findPolicy: async () => policy,
        saveCertificate: async () => ({ ok: false, pviFault, reason: "lỗi" }),
      });
    await round(save(false).deps);
    expect([(await row(id)).status, (await row(id)).certificateAttempts]).toEqual([
      "awaiting_certificate",
      0,
    ]);
    await set(id, { certificateCheckedAt: null });
    await round(save(true).deps);
    expect((await row(id)).certificateAttempts).toBe(1);
  });

  test("PVI đã nhận đơn thì không chuyển làm tay được", async () => {
    expect(await toManual(seller, await waiting(), null)).toMatchObject({ status: 409 });
  });

  test("nhân viên huỷ đúng lúc worker đang tải ảnh: worker không ghi đè, xoá ảnh vừa lưu", async () => {
    const id = await waiting();
    const f = fakePvi({
      findPolicy: async () => policy,
      saveCertificate: async () => {
        await cancelOrder(seller, id, "Phụ huynh đổi ý", null);
        return { ok: true, key: "certificates/2026-11-25/thua.webp" };
      },
    });
    await round(f.deps);
    const r = await row(id);
    expect([r.status, r.certificateKey]).toEqual(["cancelled", null]);
    expect(f.removed).toEqual(["certificates/2026-11-25/thua.webp"]);
  });

  test("đơn huỷ sau khi gửi PVI vẫn lấy số để đối soát, giữ trạng thái Huỷ; đơn huỷ chưa gửi và quá 120 lần thì thôi", async () => {
    const sent = await waiting();
    await cancelOrder(seller, sent, "Phụ huynh đổi ý", null);
    const unsent = await queuedOrder();
    await cancelOrder(seller, unsent, "Nhầm", null);
    const worn = await waiting();
    await cancelOrder(seller, worn, "x", null);
    await set(worn, { certificateAttempts: CANCELLED_MAX_ATTEMPTS });
    const late = await waiting();
    await set(late, { certificateAttempts: CANCELLED_MAX_ATTEMPTS + 5 });
    await cancelOrder(seller, late, "Huỷ sau nhiều lượt hỏi", null);
    const asked: string[] = [];
    await round(fakePvi({ findPolicy: async (id) => (asked.push(id), policy) }).deps);
    expect(asked.toSorted()).toEqual([sent, late].toSorted());
    const r = await row(sent);
    expect([r.status, r.policyNumber]).toEqual(["cancelled", "P-1"]);
  });
});

describe("công tắc Gửi đơn qua API PVI", () => {
  test("loại tắt API: worker chuyển đơn Chờ tạo của loại đó sang Chờ làm tay và báo, không gửi PVI; vẫn hỏi giấy của đơn Đợi GCN; bật lại không gửi đơn đã chuyển", async () => {
    const fresh = await queuedOrder();
    const retried = await queuedOrder();
    await set(retried, { pviSentAt: start, pviAttempts: 1 });
    const waiting = await queuedOrder();
    await set(waiting, { status: "awaiting_certificate", pviSentAt: start });
    await setPviRoutes({ ...ALL_API, motorbike: "manual" });
    const f = fakePvi({ findPolicy: async () => policy });
    const { notices } = await round(f.deps);
    expect(f.sent).toEqual([]);
    expect([
      (await row(fresh)).status,
      (await row(retried)).status,
      (await row(waiting)).status,
    ]).toEqual(["manual_queued", "manual_queued", "done"]);
    expect([await lastNote(fresh), await lastNote(retried)]).toEqual([
      "Tắt API PVI, chuyển sang làm tay",
      "Tắt API PVI, chuyển sang làm tay. Đơn CÓ THỂ đã có trên PVI từ lượt gửi trước, tra PVI trước khi làm tay.",
    ]);
    expect(notices.manual.map((n) => n.id).toSorted()).toEqual([fresh, retried].toSorted());
    await setPviRoutes(ALL_API);
    await round(f.deps);
    expect(f.sent).toEqual([]);
    expect((await row(fresh)).status).toBe("manual_queued");
  });
});
