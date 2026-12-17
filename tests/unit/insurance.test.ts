import { describe, expect, test } from "bun:test";
import {
  certificateNo,
  hasPviApi,
  valueOnProductChange,
  orderActions,
  ORDER_STATUSES,
  policyEndDate,
} from "../../src/lib/insurance";
import { CancelOrderForm, FinishOrderForm, InsuranceOrderForm } from "../../src/lib/insuranceForm";
import { vietnamDay } from "../../src/lib/dates";

const base = { startDate: "2026-12-01", fullName: "Trần Minh Anh" };
const motorbike = {
  ...base,
  product: "motorbike",
  phone: "0987 654 321",
  address: "  12  Lê Lợi ",
  licensePlate: " 84b1-12345 ",
  vehicleType: "1002",
  chassisNumber: "",
  engineNumber: "",
};
const electric = {
  ...base,
  product: "electric",
  phone: "0987654321",
  address: "12 Lê Lợi",
  dob: "2009-05-01",
  householdSize: "4",
};
const student = {
  ...base,
  product: "student",
  className: "11a3",
  dob: "2000-05-15",
  gender: "female",
};
const fieldsOf = (raw: unknown) =>
  InsuranceOrderForm.safeParse(raw).error?.issues.map((i) => String(i.path[0]));

describe("ô nhập của đơn bảo hiểm", () => {
  test("xe máy: chuẩn hoá SĐT, địa chỉ, biển số", () => {
    expect(InsuranceOrderForm.parse(motorbike)).toMatchObject({
      phone: "0987654321",
      address: "12 Lê Lợi",
      licensePlate: "84B1-12345",
    });
  });

  test("xe máy thiếu địa chỉ, biển số thì báo đúng ô; biển số có dấu nháy bị từ chối", () => {
    expect(fieldsOf({ ...motorbike, address: "", licensePlate: "" })).toEqual([
      "address",
      "licensePlate",
    ]);
    expect(fieldsOf({ ...motorbike, licensePlate: "84B1'12345" })).toEqual(["licensePlate"]);
    expect(
      InsuranceOrderForm.parse({ ...motorbike, licensePlate: "84 b1 - 123 45" }),
    ).toMatchObject({ licensePlate: "84B1-12345" });
    expect(fieldsOf({ ...motorbike, vehicleType: "1001" })).toEqual(["vehicleType"]);
    expect(fieldsOf({ ...motorbike, vehicleType: "9999" })).toEqual(["vehicleType"]);
  });

  test("tai nạn điện: ngày sinh ở quá khứ, hộ từ 1 tới 50 người", () => {
    expect(InsuranceOrderForm.parse(electric)).toMatchObject({ householdSize: 4 });
    expect(fieldsOf({ ...electric, dob: "" })).toContain("dob");
    expect(fieldsOf({ ...electric, dob: vietnamDay() })).toEqual(["dob"]);
    for (const n of ["", "0", "51", "1.5", "abc"])
      expect([n, fieldsOf({ ...electric, householdSize: n })]).toEqual([n, ["householdSize"]]);
  });

  test("tai nạn học sinh: đơn vị được để trống; không nhận ô của loại khác", () => {
    expect(InsuranceOrderForm.parse({ ...student, address: "x", licensePlate: "y" })).toEqual({
      ...base,
      product: "student",
      className: "11a3",
      dob: "2000-05-15",
      gender: "female",
      parentName: "",
    });
    expect(InsuranceOrderForm.parse({ ...student, className: "" })).toMatchObject({
      className: "",
    });
  });

  test("tai nạn học sinh bắt buộc ngày sinh và giới tính, báo đúng ô", () => {
    expect(fieldsOf({ ...student, dob: "", gender: "" })).toEqual(["dob", "gender"]);
    expect(fieldsOf({ ...student, dob: vietnamDay() })).toContain("dob");
    expect(fieldsOf({ ...student, gender: "Nam" })).toEqual(["gender"]);
  });

  test("dưới 18 tuổi phải có họ tên phụ huynh; đủ 18 tuổi thì bỏ họ tên phụ huynh gửi kèm", () => {
    const today = vietnamDay();
    const birthday = (age: number) => `${Number(today.slice(0, 4)) - age}${today.slice(4)}`;
    const young = { ...student, dob: birthday(17) };
    expect(fieldsOf(young)).toEqual(["parentName"]);
    expect(fieldsOf({ ...young, parentName: "  ", gender: "" })?.sort()).toEqual([
      "gender",
      "parentName",
    ]);
    expect(InsuranceOrderForm.parse({ ...young, parentName: " Trần  Văn Hùng " })).toMatchObject({
      parentName: "Trần Văn Hùng",
    });
    expect(
      InsuranceOrderForm.parse({ ...student, dob: birthday(18), parentName: "Trần Văn Hùng" }),
    ).toMatchObject({ parentName: "" });
  });

  test("loại lạ, ngày sai dạng bị từ chối", () => {
    expect(InsuranceOrderForm.safeParse({ ...student, product: "travel" }).success).toBe(false);
    expect(fieldsOf({ ...student, startDate: "2026-02-30" })).toEqual(["startDate"]);
  });

  test("huỷ đơn phải có lý do, hoàn thành phải có số giấy chứng nhận", () => {
    expect(CancelOrderForm.safeParse({ reason: "  " }).success).toBe(false);
    expect(CancelOrderForm.safeParse(null).success).toBe(false);
    expect(FinishOrderForm.safeParse({ policyNumber: null }).success).toBe(false);
    expect(FinishOrderForm.parse({ policyNumber: " 26/09 " }).policyNumber).toBe("26/09");
  });
});

describe("thao tác theo trạng thái đơn", () => {
  const actions = (
    status: (typeof ORDER_STATUSES)[number],
    product: "motorbike" | "student" = "motorbike",
    pviSent = false,
    isHandler = true,
  ) => orderActions({ status, product, pviSent, isHandler });

  test("đơn đang gửi PVI không có thao tác; đơn đã huỷ chỉ có Cấp lại", () => {
    expect(actions("creating")).toEqual([]);
    expect(actions("cancelled")).toEqual(["recreate"]);
  });

  test("PVI đã nhận hoặc có thể đã nhận thì không sửa được", () => {
    for (const status of ORDER_STATUSES)
      expect([status, actions(status, "motorbike", true).includes("edit")]).toEqual([
        status,
        false,
      ]);
    expect(actions("queued")).toContain("edit");
    expect(actions("manual_progress")).toContain("edit");
  });

  test("PVI đã nhận đơn thì chỉ huỷ được, không chuyển làm tay", () => {
    expect(actions("awaiting_certificate", "motorbike", true)).toEqual(["cancel"]);
  });

  test("đơn đang làm tay chỉ người giữ đơn gửi lại PVI được", () => {
    expect(actions("manual_progress")).toContain("resend");
    expect(actions("manual_progress", "motorbike", false, false)).toEqual([
      "edit",
      "finish",
      "cancel",
    ]);
    expect(actions("manual_queued", "motorbike", false, false)).toContain("resend");
  });

  test("tai nạn học sinh chỉ gửi PVI khi đã có mã điều khoản và phí", () => {
    const policy = {
      sumInsured: 10_000_000,
      fee: 100_000,
      terms: [{ code: "DK1", sumInsured: 10_000_000, fee: 100_000, vatRate: 0, vat: 0 }],
    };
    expect([hasPviApi("student", null), hasPviApi("student", policy)]).toEqual([false, true]);
    expect([hasPviApi("motorbike", null), hasPviApi("electric", null)]).toEqual([true, true]);
  });

  test("tai nạn học sinh chưa có mã điều khoản thì không có Gửi lại PVI", () => {
    expect(actions("manual_queued", "student")).toEqual(["edit", "take", "cancel"]);
    expect(actions("manual_progress", "student")).toEqual(["edit", "finish", "cancel"]);
    expect(actions("manual_queued")).toContain("resend");
  });

  test("chỉ đơn đang làm tay mới hoàn thành bằng tay được", () => {
    expect(ORDER_STATUSES.filter((s) => actions(s).includes("finish"))).toEqual([
      "manual_progress",
    ]);
  });
});

describe("số giấy chứng nhận và ngày kết thúc", () => {
  const numbers = { policyNumber: "P1", policyGcn: "G1", serialNumber: "S1" };
  test("xe máy in số seri, tai nạn điện in số GCN, đơn làm tay in số nhân viên nhập", () => {
    expect(certificateNo({ product: "motorbike", ...numbers })).toBe("S1");
    expect(certificateNo({ product: "electric", ...numbers })).toBe("G1");
    expect(certificateNo({ product: "student", ...numbers })).toBe("P1");
    expect(
      certificateNo({ product: "motorbike", policyNumber: "P1", policyGcn: "", serialNumber: "" }),
    ).toBe("P1");
  });

  test("cộng năm giữ ngày; 29/02 về 28/02", () => {
    expect(policyEndDate("2026-12-01")).toBe("2027-12-01");
    expect(policyEndDate("2028-02-29")).toBe("2029-02-28");
  });
});

describe("họ tên và ngày sinh khi đổi loại bảo hiểm", () => {
  test("hộ sử dụng điện để trống Họ tên chủ hộ: học sinh không là chủ hộ", () => {
    expect(valueOnProductChange("motorbike", "electric", "Trần Minh Anh", "Trần Minh Anh")).toBe(
      "",
    );
    expect(valueOnProductChange("student", "electric", "Lê Văn Bình", "Trần Minh Anh")).toBe("");
  });

  test("rời hộ sử dụng điện thì điền lại họ tên học sinh", () => {
    expect(
      valueOnProductChange("electric", "motorbike", "Nguyễn Văn Chủ Hộ", "Trần Minh Anh"),
    ).toBe("Trần Minh Anh");
    expect(valueOnProductChange("electric", "student", "", "Trần Minh Anh")).toBe("Trần Minh Anh");
  });

  test("đổi giữa xe máy và tai nạn học sinh giữ họ tên đang nhập", () => {
    expect(valueOnProductChange("motorbike", "student", "Lê Văn Bình", "Trần Minh Anh")).toBe(
      "Lê Văn Bình",
    );
    expect(valueOnProductChange("student", "motorbike", "", "Trần Minh Anh")).toBe("");
  });

  test("ngày sinh của học sinh không điền vào ô Ngày sinh của chủ hộ", () => {
    expect(valueOnProductChange("student", "electric", "2010-05-15", "2010-05-15")).toBe("");
    expect(valueOnProductChange("electric", "student", "1980-01-01", "2010-05-15")).toBe(
      "2010-05-15",
    );
  });
});
