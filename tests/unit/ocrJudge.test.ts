import { describe, expect, test } from "bun:test";
import { judgeSlot, partsOf } from "../../src/server/ocr/judge";

const values = { fullName: "Trần Minh Anh", referralCode: "ND-TPB-01", daoSale: "" };
const slot = (checkName: boolean, checkCode: boolean) => ({
  slotId: "s1",
  slotName: "Ảnh màn hình chính",
  checkName,
  checkCode,
});

describe("khung cần kiểm gì", () => {
  test("theo check_name, check_code của khung", () => {
    expect(partsOf(slot(true, true), values)).toEqual({ name: true, code: true, dao: false });
    expect(partsOf(slot(true, false), values)).toEqual({ name: true, code: false, dao: false });
    expect(partsOf(slot(false, false), values)).toEqual({ name: false, code: false, dao: false });
  });

  test("dòng ngân hàng không có mã chữ thì không so mã", () => {
    expect(partsOf(slot(true, true), { ...values, referralCode: "" })).toEqual({
      name: true,
      code: false,
      dao: false,
    });
    expect(partsOf(slot(false, true), { ...values, referralCode: " " })).toEqual({
      name: false,
      code: false,
      dao: false,
    });
  });
});

describe("kết quả một khung", () => {
  test("thấy đủ họ tên và mã: Đạt, câu lý do nêu cái đã kiểm, giá trị hệ thống ghép bằng gạch nối", () => {
    expect(
      judgeSlot(
        slot(true, true),
        ["Họ và tên", "TRẦN MINH ANH", "Mã giới thiệu ND-TPB-01"],
        values,
      ),
    ).toEqual({
      slotId: "s1",
      slotName: "Ảnh màn hình chính",
      expected: "Trần Minh Anh - ND-TPB-01",
      passed: true,
      reason: "Họ tên và mã giới thiệu",
    });
    expect(judgeSlot(slot(true, false), ["TRAN MINH ANH"], values)).toMatchObject({
      expected: "Trần Minh Anh",
      passed: true,
      reason: "Họ tên",
    });
    expect(judgeSlot(slot(false, true), ["ND-TPB-01"], values)).toMatchObject({
      expected: "ND-TPB-01",
      passed: true,
      reason: "Mã giới thiệu",
    });
  });

  test("không thấy mã: Không tìm thấy kèm giá trị hệ thống, không trích chữ trên ảnh", () => {
    const item = judgeSlot(slot(true, true), ["TRAN MINH ANH", "ND-TPB-O1"], values);
    expect(item).toMatchObject({
      passed: false,
      reason: "Không tìm thấy mã giới thiệu ND-TPB-01 trong ảnh.",
    });
    expect(item.reason).not.toContain("O1");
  });

  test("không thấy họ tên, hoặc cả hai", () => {
    expect(judgeSlot(slot(true, true), ["TRAN MINH", "ND-TPB-01"], values).reason).toBe(
      "Không tìm thấy họ tên Trần Minh Anh trong ảnh.",
    );
    expect(judgeSlot(slot(true, true), [], values).reason).toBe(
      "Không tìm thấy họ tên Trần Minh Anh và mã giới thiệu ND-TPB-01 trong ảnh.",
    );
  });

  test("khung chưa có ảnh: Không đạt", () => {
    expect(judgeSlot(slot(true, true), null, values)).toMatchObject({
      passed: false,
      reason: "Chưa có ảnh.",
      expected: "Trần Minh Anh - ND-TPB-01",
    });
  });
});

describe("Mã DAO SALE của VPBank", () => {
  const vpbank = { fullName: "Trần Minh Anh", referralCode: "MINHAP", daoSale: "12345" };
  const screen = ["Mã nhân viên tư vấn VPBank", "12345", "Mã đối tác", "MINHAP"];

  test("khung bật kiểm mã so cả hai mã; trống mã nào thì không so mã đó", () => {
    expect(partsOf(slot(false, true), vpbank)).toEqual({ name: false, code: true, dao: true });
    expect(partsOf(slot(false, true), { ...vpbank, referralCode: "" })).toEqual({
      name: false,
      code: false,
      dao: true,
    });
    expect(partsOf(slot(true, false), vpbank)).toEqual({ name: true, code: false, dao: false });
  });

  test("thấy đủ: Đạt", () => {
    expect(judgeSlot(slot(false, true), screen, vpbank)).toMatchObject({
      expected: "MINHAP - 12345",
      passed: true,
      reason: "Mã giới thiệu và mã DAO SALE",
    });
    expect(judgeSlot(slot(true, true), ["TRAN MINH ANH", ...screen], vpbank).reason).toBe(
      "Họ tên, mã giới thiệu và mã DAO SALE",
    );
    expect(judgeSlot(slot(false, true), screen, { ...vpbank, referralCode: "" }).reason).toBe(
      "Mã DAO SALE",
    );
  });

  test("thiếu mã nào thì nêu mã đó, số khác một chữ số không tính", () => {
    expect(judgeSlot(slot(false, true), ["12346", "MINHAP"], vpbank)).toMatchObject({
      passed: false,
      reason: "Không tìm thấy mã DAO SALE 12345 trong ảnh.",
    });
    expect(judgeSlot(slot(true, true), [], vpbank).reason).toBe(
      "Không tìm thấy họ tên Trần Minh Anh, mã giới thiệu MINHAP và mã DAO SALE 12345 trong ảnh.",
    );
  });
});
