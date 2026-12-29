import { inArray, like, or } from "drizzle-orm";
import { escapeLike } from "../../src/server/search";

// Thiếu biến này thì pg tự nối localhost:5432, tức là một database khác.
if (!process.env.DATABASE_URL)
  throw new Error("DATABASE_URL chưa đặt. Chạy test DB bằng bun test:db.");

export const TEST_PREFIX = "zz_test_";
// Dữ liệu danh mục do test tạo mang tiền tố này để dọn được kể cả khi test hỏng giữa chừng.
export const TEST_NAME = "ZZTEST ";
// Mã giới thiệu bắt buộc ảnh QR từ 2026-12-10; test không đọc ảnh nên khoá này không cần có trên S3.
export const TEST_QR_KEY = "qr/2026-12-10/00000000-0000-4000-8000-000000000001.png";
export const TEST_OPEN_URL = "https://zz-test.example/open";
export const TEST_CLIP_KEY = "guides/2026-12-16/00000000-0000-4000-8000-000000000002.mp4";
// LIKE coi _ là ký tự đại diện: không thoát thì zz_test_% chọn cả zzxtestx... không phải dữ liệu test.
const startsWith = (prefix: string) => `${escapeLike(prefix)}%`;

// Ngân hàng tạo bằng createBank có sẵn một hướng dẫn; mã và khung ảnh của test gắn vào hướng dẫn đó.
export async function firstGuideId(bankId: string): Promise<string> {
  const { db } = await import("../../src/server/db/client");
  const { bankGuides } = await import("../../src/server/db/schema");
  const { asc, eq } = await import("drizzle-orm");
  const [row] = await db
    .select({ id: bankGuides.id })
    .from(bankGuides)
    .where(eq(bankGuides.bankId, bankId))
    .orderBy(asc(bankGuides.sortOrder));
  if (!row) throw new Error(`Ngân hàng ${bankId} chưa có hướng dẫn.`);
  return row.id;
}

export async function cleanTestUsers() {
  const { db } = await import("../../src/server/db/client");
  const s = await import("../../src/server/db/schema");
  const banks = (
    await db
      .select({ id: s.banks.id })
      .from(s.banks)
      .where(like(s.banks.name, startsWith(TEST_NAME)))
  ).map((r) => r.id);
  const codes = (
    await db
      .select({ id: s.referralCodes.id })
      .from(s.referralCodes)
      .where(
        or(
          like(s.referralCodes.displayName, startsWith(TEST_NAME)),
          banks.length ? inArray(s.referralCodes.bankId, banks) : undefined,
        ),
      )
  ).map((r) => r.id);
  const schools = (
    await db
      .select({ id: s.schools.id })
      .from(s.schools)
      .where(like(s.schools.name, startsWith(TEST_NAME)))
  ).map((r) => r.id);
  const testCustomers = schools.length
    ? (
        await db
          .select({ id: s.customers.id })
          .from(s.customers)
          .where(inArray(s.customers.schoolId, schools))
      ).map((r) => r.id)
    : [];
  if (testCustomers.length) {
    const rows = (
      await db
        .select({ id: s.customerBanks.id })
        .from(s.customerBanks)
        .where(inArray(s.customerBanks.customerId, testCustomers))
    ).map((r) => r.id);
    if (rows.length)
      await db.delete(s.reviewEvents).where(inArray(s.reviewEvents.customerBankId, rows));
    const orderUrls = (
      await db
        .select({ id: s.insuranceOrders.id })
        .from(s.insuranceOrders)
        .where(inArray(s.insuranceOrders.customerId, testCustomers))
    ).map((r) => `/insurance/${r.id}`);
    // Đơn học sinh của test gửi thông báo cho cả Quản trị thật của DB local.
    if (orderUrls.length)
      await db.delete(s.notifications).where(inArray(s.notifications.url, orderUrls));
    await db.delete(s.insuranceOrders).where(inArray(s.insuranceOrders.customerId, testCustomers));
    await db.delete(s.zaloMessages).where(inArray(s.zaloMessages.customerId, testCustomers));
    await db.delete(s.vouchers).where(inArray(s.vouchers.customerId, testCustomers));
    await db.delete(s.customerBanks).where(inArray(s.customerBanks.customerId, testCustomers));
  }
  if (codes.length) {
    await db.delete(s.customerBanks).where(inArray(s.customerBanks.referralCodeId, codes));
    await db
      .delete(s.referralCodeSchools)
      .where(inArray(s.referralCodeSchools.referralCodeId, codes));
    await db
      .delete(s.referralCodeMonths)
      .where(inArray(s.referralCodeMonths.referralCodeId, codes));
    await db.delete(s.referralCodes).where(inArray(s.referralCodes.id, codes));
  }
  if (schools.length) {
    await db.delete(s.customers).where(inArray(s.customers.schoolId, schools));
    await db.delete(s.schoolClasses).where(inArray(s.schoolClasses.schoolId, schools));
    await db.delete(s.schools).where(inArray(s.schools.id, schools));
  }
  // Sau trường: trường của test trỏ vào bộ câu của test.
  await db.delete(s.bankDoneTexts).where(like(s.bankDoneTexts.name, startsWith(TEST_NAME)));
  if (banks.length) {
    await db.delete(s.userManagedBanks).where(inArray(s.userManagedBanks.bankId, banks));
    await db.delete(s.bankPhotoSlots).where(inArray(s.bankPhotoSlots.bankId, banks));
    await db.delete(s.bankGuides).where(inArray(s.bankGuides.bankId, banks));
    await db.delete(s.banks).where(inArray(s.banks.id, banks));
  }
  await db.delete(s.settings).where(like(s.settings.key, startsWith(TEST_PREFIX)));
  const ids = (
    await db
      .select({ id: s.users.id })
      .from(s.users)
      .where(like(s.users.username, startsWith(TEST_PREFIX)))
  ).map((r) => r.id);
  if (ids.length) {
    await db.delete(s.auditLog).where(inArray(s.auditLog.userId, ids));
    await db.delete(s.users).where(inArray(s.users.id, ids));
  }
}

// Công tắc API PVI nằm ở bảng settings của DB local: test đặt giá trị cần dùng, hàm trả về trả lại mọi khoá cài đặt như cũ.
// Trả lại cả người sửa: test gọi saveSettings ghi tài khoản test vào mọi khoá, còn giữ thì không xoá được tài khoản test.
export async function setPviRoutes(
  routes: Record<"motorbike" | "electric" | "student", "api" | "manual">,
): Promise<() => Promise<void>> {
  const { db } = await import("../../src/server/db/client");
  const { settings } = await import("../../src/server/db/schema");
  const { KEY } = await import("../../src/server/settings");
  const { PVI_ROUTE_FIELD } = await import("../../src/lib/settingsForm");
  const all = Object.values(KEY);
  const keys = Object.values(PVI_ROUTE_FIELD).map((f) => KEY[f]);
  const saved = await db.select().from(settings).where(inArray(settings.key, all));
  await db.delete(settings).where(inArray(settings.key, keys));
  await db.insert(settings).values(
    (Object.keys(routes) as (keyof typeof routes)[]).map((p) => ({
      key: KEY[PVI_ROUTE_FIELD[p]],
      value: routes[p],
    })),
  );
  return async () => {
    await db.delete(settings).where(inArray(settings.key, all));
    if (saved.length) await db.insert(settings).values(saved);
  };
}
export const ALL_API = { motorbike: "api", electric: "api", student: "api" } as const;

export async function makeActor(
  name: string,
  role: "admin" | "manager" | "staff",
  permissions: string[] = [],
  bankIds: string[] = [],
) {
  const { db } = await import("../../src/server/db/client");
  const { users, userManagedBanks, userPermissions } = await import("../../src/server/db/schema");
  const { loadSessionUser } = await import("../../src/server/auth/session");
  const [row] = await db
    .insert(users)
    .values({ username: TEST_PREFIX + name, fullName: "Test " + name, passwordHash: "x", role })
    .returning({ id: users.id });
  if (permissions.length)
    await db
      .insert(userPermissions)
      .values(permissions.map((p) => ({ userId: row.id, permission: p as "schools" })));
  if (bankIds.length)
    await db.insert(userManagedBanks).values(bankIds.map((bankId) => ({ userId: row.id, bankId })));
  return (await loadSessionUser(row.id))!;
}

// S3 là hệ ngoài: test DB dùng kho ảnh giả trong bộ nhớ, test S3 ghi ảnh thật. Kho giả nhận theo chữ ký file như putImage, không đổi WebP.
export const FAKE_WEBP = new Uint8Array([
  0x52,
  0x49,
  0x46,
  0x46,
  0,
  0,
  0,
  0,
  0x57,
  0x45,
  0x42,
  0x50,
  ...new Array(988).fill(7),
]);
export function fakeStore() {
  const objects = new Map<string, number>();
  const removed: string[] = [];
  let puts = 0;
  const store = {
    put: async (
      bytes: Uint8Array,
    ): Promise<{ ok: true; key: string; size: number } | { ok: false; message: string }> => {
      const { imageExtOf, newKey } = await import("../../src/server/storage");
      puts += 1;
      if (!imageExtOf(bytes))
        return { ok: false, message: "Chỉ nhận ảnh jpg, png, webp hoặc heic." };
      const key = newKey("proofs", "webp");
      objects.set(key, bytes.length);
      return { ok: true, key, size: bytes.length };
    },
    remove: async (key: string) => {
      objects.delete(key);
      removed.push(key);
    },
    signGet: async (key: string) => `https://s3.test/${key}?get`,
  };
  return { objects, removed, store, puts: () => puts };
}
