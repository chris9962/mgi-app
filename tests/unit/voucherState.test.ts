import { describe, expect, test } from "bun:test";
import { voucherState } from "../../src/lib/voucherState";
import { ConfirmPurchaseForm } from "../../src/lib/voucherForm";

const at = new Date("2026-11-20T03:00:00Z");
const good = {
  messageAt: "2026-11-25T14:30",
  messageSender: "  Nguyễn  Lan ",
  messageText: "Tôi mua\r\nMã ZZ ",
};
const fieldsOf = (raw: unknown) =>
  ConfirmPurchaseForm.safeParse(raw).error?.issues.map((i) => String(i.path[0]));

describe("trạng thái mã voucher", () => {
  test("chưa xác nhận là Đã cấp dù đã có đơn; đơn Hoàn thành mới là Đã có bảo hiểm", () => {
    expect(voucherState(null, "done")).toBe("issued");
    expect(voucherState(at, null)).toBe("confirmed");
    expect(voucherState(at, "awaiting_certificate")).toBe("confirmed");
    expect(voucherState(at, "done")).toBe("insured");
  });
});

describe("hộp Xác nhận mua", () => {
  test("giờ nhận tin hiểu theo giờ Việt Nam, giữ xuống dòng của nội dung tin", () => {
    expect(ConfirmPurchaseForm.parse(good)).toEqual({
      messageAt: new Date("2026-11-25T07:30:00Z"),
      messageSender: "Nguyễn Lan",
      messageText: "Tôi mua\nMã ZZ",
    });
  });

  test("thiếu ô hoặc giờ sai dạng thì báo đúng ô", () => {
    expect(fieldsOf({ messageAt: "", messageSender: " ", messageText: "" })).toEqual([
      "messageAt",
      "messageSender",
      "messageText",
    ]);
    for (const bad of ["2026-11-31T10:00", "2026-11-25T24:00", "2026-11-25 10:00", 5])
      expect([bad, fieldsOf({ ...good, messageAt: bad })]).toEqual([bad, ["messageAt"]]);
    expect(fieldsOf({ ...good, messageText: "a\u0000" })).toEqual(["messageText"]);
    expect(ConfirmPurchaseForm.safeParse(null).success).toBe(false);
  });
});
