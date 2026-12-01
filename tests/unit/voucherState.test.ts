import { describe, expect, test } from "bun:test";
import { voucherState } from "../../src/lib/voucherState";

describe("trạng thái mã voucher", () => {
  test("chưa có đơn là Đã cấp; có đơn là Đang tạo bảo hiểm; đơn Hoàn thành mới là Đã có bảo hiểm", () => {
    expect(voucherState(null)).toBe("issued");
    expect(voucherState(undefined)).toBe("issued");
    expect(voucherState("queued")).toBe("ordered");
    expect(voucherState("awaiting_certificate")).toBe("ordered");
    expect(voucherState("done")).toBe("insured");
  });
});
