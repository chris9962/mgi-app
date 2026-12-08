import { describe, expect, test } from "bun:test";
import { CodeForm } from "../../src/lib/codeForm";
import { BankForm, GuideItem } from "../../src/lib/bankForm";
import {
  ADMIN_FOLDERS,
  allowedExt,
  extForMime,
  isAdminImageKey,
  isImageKey,
} from "../../src/lib/imageKey";

const UUID = "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const BANK = "6c7d8e9f-1a2b-4c3d-8e4f-5a6b7c8d9e0f";
const code = (qrKey: unknown, codeText = "") =>
  CodeForm.safeParse({
    bankId: BANK,
    guideId: UUID,
    displayName: "x",
    code: codeText,
    qrKey,
    openUrl: "",
    monthlyQuota: "1",
    priority: "0",
    schoolIds: [],
  });

describe("người chuyển quà của mã", () => {
  const payer = (giftPayer?: unknown) =>
    CodeForm.safeParse({
      bankId: BANK,
      guideId: UUID,
      displayName: "x",
      code: "ND",
      qrKey: null,
      openUrl: "",
      monthlyQuota: "1",
      priority: "0",
      schoolIds: [],
      ...(giftPayer === undefined ? {} : { giftPayer }),
    });
  test("không gửi thì Công ty chuyển; nhận company, bank; giá trị khác bị từ chối", () => {
    expect(payer().data?.giftPayer).toBe("company");
    expect(payer("bank").data?.giftPayer).toBe("bank");
    expect(payer("company").data?.giftPayer).toBe("company");
    expect(payer("school").success).toBe(false);
  });
});

describe("khoá ảnh trong form", () => {
  test("mã chỉ có qrKey rỗng thì bị từ chối", () => expect(code("").success).toBe(false));
  test("qrKey phải nằm trong thư mục qr", () => {
    expect(code(`samples/2026-11-05/${UUID}.png`).success).toBe(false);
    expect(code(`qr/2026-11-05/${UUID}.png`).success).toBe(true);
    expect(code("../../.env.local").success).toBe(false);
  });
  test("ảnh mẫu phải nằm trong thư mục samples", () => {
    const g = (sampleKey: unknown) =>
      GuideItem.safeParse({
        name: "A",
        slots: [{ name: "A", sampleKey, checkName: false, checkCode: false }],
        seenSlotIds: [],
      }).success;
    expect(g(null)).toBe(true);
    expect(g(`samples/2026-11-05/${UUID}.jpg`)).toBe(true);
    expect(g(`qr/2026-11-05/${UUID}.jpg`)).toBe(false);
    expect(g("javascript:alert(1)")).toBe(false);
  });
  test("isImageKey kiểm cả thư mục", () => {
    expect(isImageKey(`qr/2026-11-05/${UUID}.webp`, "qr")).toBe(true);
    expect(isImageKey(`qr/2026-11-05/${UUID}.webp`, "samples")).toBe(false);
  });
});

describe("đuôi ảnh theo thư mục", () => {
  test("ảnh mẫu và ảnh QR không nhận HEIC vì Chrome, Android không hiện được", () => {
    expect(allowedExt("samples", "heic")).toBe(false);
    expect(allowedExt("qr", "heic")).toBe(false);
    expect(allowedExt("samples", "jpg")).toBe(true);
    expect(allowedExt("qr", "png")).toBe(true);
  });
});

describe("ảnh học sinh", () => {
  test("thư mục proofs nhận cả HEIC của iPhone", () => {
    expect(isImageKey(`proofs/2026-11-05/${UUID}.heic`, "proofs")).toBe(true);
    expect(allowedExt("proofs", "heic")).toBe(true);
    expect(allowedExt("proofs", "webp")).toBe(true);
    expect(allowedExt("proofs", "gif")).toBe(false);
  });
  test("đuôi theo loại ảnh trình duyệt khai, loại lạ thì null", () => {
    expect(extForMime("image/webp")).toBe("webp");
    expect(extForMime("image/jpeg")).toBe("jpg");
    expect(extForMime("image/heif")).toBe("heic");
    expect(extForMime("text/html")).toBeNull();
  });
  test("logo ngân hàng chỉ nhận khoá ảnh trong thư mục logos hoặc null; không gửi thì để trống", () => {
    const bank = (extra: object) =>
      BankForm.safeParse({ code: "MB", name: "MB Bank", sortOrder: "1", managerIds: [], ...extra });
    expect(bank({ logoKey: `logos/2026-11-05/${UUID}.webp` }).success).toBe(true);
    expect(bank({ logoKey: null }).success).toBe(true);
    expect(bank({}).success).toBe(true);
    expect(bank({ logoKey: `samples/2026-11-05/${UUID}.webp` }).success).toBe(false);
    expect(bank({ logoKey: "/banks/mb.webp" }).success).toBe(false);
    expect(bank({ logoKey: "" }).success).toBe(false);
  });
  test("số tổng đài và thông tin tổng quan: trống thì null, không gửi thì để trống, tổng đài chỉ gồm số, tổng quan giữ xuống dòng", () => {
    const bank = (extra: object) =>
      BankForm.safeParse({ code: "MB", name: "MB Bank", sortOrder: "1", managerIds: [], ...extra });
    expect(bank({ hotline: " 1900 545426 ", overview: "Dòng 1\r\nDòng 2 " }).data).toMatchObject({
      hotline: "1900 545426",
      overview: "Dòng 1\nDòng 2",
    });
    expect(bank({ hotline: "  ", overview: " " }).data).toMatchObject({
      hotline: null,
      overview: null,
    });
    expect(bank({}).data?.hotline).toBeUndefined();
    expect(bank({}).data?.overview).toBeUndefined();
    expect(bank({ hotline: "tổng đài" }).success).toBe(false);
    expect(bank({ hotline: "1".repeat(21) }).success).toBe(false);
    expect(bank({ overview: "x\u0000" }).success).toBe(false);
    expect(bank({ overview: "x".repeat(2001) }).success).toBe(false);
  });
  test("hồ sơ ngân hàng: website phải có https, năm thành lập 4 chữ số trong 1900 tới 2100, trống thì null", () => {
    const bank = (extra: object) =>
      BankForm.safeParse({ code: "MB", name: "MB Bank", sortOrder: "1", managerIds: [], ...extra });
    expect(
      bank({
        website: "https://www.mbbank.com.vn",
        appName: " MB Bank ",
        foundedYear: "1994",
        headquarters: "Hà Nội",
      }).data,
    ).toMatchObject({
      website: "https://www.mbbank.com.vn",
      appName: "MB Bank",
      foundedYear: 1994,
      headquarters: "Hà Nội",
    });
    expect(
      bank({ website: "", appName: "", foundedYear: "", headquarters: "" }).data,
    ).toMatchObject({ website: null, appName: null, foundedYear: null, headquarters: null });
    expect(bank({ website: "mbbank.com.vn" }).success).toBe(false);
    expect(bank({ foundedYear: "94" }).success).toBe(false);
    expect(bank({ foundedYear: "1850" }).success).toBe(false);
    expect(bank({ appName: "x".repeat(101) }).success).toBe(false);
  });
  test("trang quản lý không tải ảnh vào thư mục proofs và releases", () => {
    expect(ADMIN_FOLDERS).not.toContain("proofs");
    expect(ADMIN_FOLDERS).not.toContain("releases");
  });
  test("route đọc ảnh của trang quản lý chỉ đọc ảnh mẫu, ảnh QR, logo và ảnh bản cập nhật, ảnh học sinh chờ kiểm quyền theo ngân hàng", () => {
    expect(isAdminImageKey(`samples/2026-11-05/${UUID}.jpg`)).toBe(true);
    expect(isAdminImageKey(`qr/2026-11-05/${UUID}.png`)).toBe(true);
    expect(isAdminImageKey(`logos/2026-11-05/${UUID}.webp`)).toBe(true);
    expect(isAdminImageKey(`releases/2026-11-05/${UUID}.webp`)).toBe(true);
    expect(isAdminImageKey(`proofs/2026-11-05/${UUID}.webp`)).toBe(false);
    expect(isAdminImageKey("../x")).toBe(false);
  });
});

test("tên ảnh cần nộp có tab thì báo lỗi ở ô tên ảnh", () => {
  expect(
    GuideItem.safeParse({
      name: "A",
      slots: [{ name: "Ảnh\tmột", sampleKey: null, checkName: false, checkCode: false }],
      seenSlotIds: [],
    }).error?.issues.map((i) => [i.path.join("."), i.message]),
  ).toEqual([["slots.0.name", "Có ký tự không hợp lệ"]]);
});
