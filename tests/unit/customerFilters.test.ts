import { describe, expect, test } from "bun:test";
import {
  CUSTOMER_STATUS_LABEL,
  CUSTOMER_STATUSES,
  customerFilterQuery,
  dayRange,
  parseCustomerFilters,
} from "../../src/lib/customerFilters";

describe("bộ lọc hồ sơ trên URL", () => {
  test("giá trị lạ bị bỏ, giá trị đúng giữ nguyên", () => {
    expect(
      parseCustomerFilters({
        q: " anh ",
        status: "pending_review",
        from: "2026-11-01",
        to: "2026-11-04",
        passed: "2",
        check: "missing",
      }),
    ).toEqual({
      q: "anh",
      school: [],
      class: [],
      status: "pending_review",
      from: "2026-11-01",
      to: "2026-11-04",
      passed: "2",
      check: "missing",
    });
    expect(
      parseCustomerFilters({
        status: "deleted",
        from: "2026-02-30",
        to: "04/11/2026",
        passed: "9",
        check: "x",
      }),
    ).toEqual({
      q: "",
      school: [],
      class: [],
      status: "",
      from: "",
      to: "",
      passed: "",
      check: "",
    });
  });

  test("lớp chỉ đọc khi có trường; id lạ bị bỏ, id lặp chỉ giữ một", () => {
    const A = "11111111-1111-4111-8111-111111111111";
    const B = "22222222-2222-4222-8222-222222222222";
    expect(parseCustomerFilters({ class: A }).class).toEqual([]);
    expect(parseCustomerFilters({ school: "x", class: A })).toMatchObject({
      school: [],
      class: [],
    });
    const f = parseCustomerFilters({ school: `${A},${A},x`, class: `none,${B},x` });
    expect(f).toMatchObject({ school: [A], class: ["none", B] });
    expect(parseCustomerFilters(new URLSearchParams(customerFilterQuery(f)))).toEqual(f);
  });

  test("nhận URLSearchParams và mảng giá trị", () => {
    expect(parseCustomerFilters(new URLSearchParams("status=reviewed&q=nam")).status).toBe(
      "reviewed",
    );
    expect(parseCustomerFilters({ status: ["reviewed", "new"] }).status).toBe("reviewed");
  });

  test("hồ sơ chưa chọn ngân hàng không có nhãn Mới và không lọc được", () => {
    expect(parseCustomerFilters({ status: "new" }).status).toBe("");
    expect(CUSTOMER_STATUSES).not.toContain("new");
    expect(CUSTOMER_STATUS_LABEL.new).toBe("");
  });

  test("chuỗi query chỉ ghi bộ lọc đang bật", () => {
    expect(
      customerFilterQuery(
        { ...parseCustomerFilters({}), q: "anh", from: "2026-11-01" },
        { page: "2" },
      ),
    ).toBe("q=anh&from=2026-11-01&page=2");
  });

  test("ngày tính theo giờ Việt Nam", () => {
    expect(dayRange("2026-11-04", "2026-11-04")).toEqual({
      start: new Date("2026-11-03T17:00:00Z"),
      end: new Date("2026-11-04T17:00:00Z"),
    });
    expect(dayRange("", "")).toEqual({ start: null, end: null });
  });
});
