import { describe, expect, test } from "bun:test";
import { VOUCHER_STATE_LABEL, voucherState } from "../../src/lib/voucherState";

describe("trạng thái mã voucher", () => {
  test("chưa có đơn là Chưa có bảo hiểm; có đơn là Đang tạo bảo hiểm; đơn Hoàn thành mới là Đã có bảo hiểm", () => {
    expect(VOUCHER_STATE_LABEL).toEqual({
      issued: "Chưa có bảo hiểm",
      ordered: "Đang tạo bảo hiểm",
      insured: "Đã có bảo hiểm",
    });
    expect(voucherState(null)).toBe("issued");
    expect(voucherState(undefined)).toBe("issued");
    expect(voucherState("queued")).toBe("ordered");
    expect(voucherState("awaiting_certificate")).toBe("ordered");
    expect(voucherState("done")).toBe("insured");
  });
});
