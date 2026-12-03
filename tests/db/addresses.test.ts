import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanTestUsers, makeActor } from "./helpers";
import { ADDRESS_SUGGESTION_LIMIT, addressSuggestions } from "../../src/server/addresses";
import type { SessionUser } from "../../src/lib/types";

let seller: SessionUser;
let voucherOnly: SessionUser;
let nobody: SessionUser;

beforeAll(async () => {
  await cleanTestUsers();
  seller = await makeActor("diachi_seller", "staff", ["insurance"]);
  voucherOnly = await makeActor("diachi_voucher", "staff", ["vouchers"]);
  nobody = await makeActor("diachi_nobody", "staff", ["schools"]);
});
afterAll(cleanTestUsers);

const rows = async (actor: SessionUser, q: string) => {
  const r = await addressSuggestions(actor, q);
  if (!r.ok) throw new Error(r.message);
  return r.rows;
};

describe("gợi ý địa chỉ ở hộp Tặng bảo hiểm", () => {
  test("ghép Xã, Tỉnh từ danh mục; gõ không dấu, có dấu phẩy, không theo thứ tự đều ra", async () => {
    for (const q of ["tan phu dong nai", "Xã Tân Phú, Tỉnh Đồng Nai", "dong nai tan phu"])
      expect([q, await rows(seller, q)]).toEqual([
        q,
        expect.arrayContaining(["Xã Tân Phú, Tỉnh Đồng Nai"]),
      ]);
    expect(await rows(seller, "Xã Tân Phú, Tỉnh Đồng Nai")).toEqual(["Xã Tân Phú, Tỉnh Đồng Nai"]);
  });

  test("xã khớp nhiều từ gõ hơn đứng trước: chữ thanh của Thành phố không đẩy Bến Thành xuống", async () => {
    expect((await rows(seller, "ben thanh"))[0]).toBe("Phường Bến Thành, Thành phố Hồ Chí Minh");
  });

  test("ô trống không gợi ý; tối đa 20 dòng", async () => {
    expect(await rows(seller, "   ")).toEqual([]);
    expect(await rows(seller, "xa")).toHaveLength(ADDRESS_SUGGESTION_LIMIT);
  });

  test("người có quyền Quản lý voucher cũng tặng được bảo hiểm nên cũng có gợi ý; người không có hai quyền đó nhận 403", async () => {
    expect(await rows(voucherOnly, "xa tan phu, tinh dong nai")).toEqual([
      "Xã Tân Phú, Tỉnh Đồng Nai",
    ]);
    expect(await addressSuggestions(nobody, "tan phu")).toMatchObject({ ok: false, status: 403 });
  });
});
