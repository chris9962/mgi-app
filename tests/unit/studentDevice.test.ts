import { describe, expect, test } from "bun:test";
import {
  decideLink,
  inChatAppBrowser,
  readDevice,
  saveProfile,
  saveCookieProfile,
  saveSchool,
  clearProfile,
  markThanksSeen,
  schoolIdInLink,
  thanksSeen,
} from "../../src/lib/studentDevice";

const A = "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const B = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";

describe("xử lý id trường trong link", () => {
  test("id không có trên máy chủ thì giữ trường đang lưu", () => {
    expect(decideLink({ linkId: B, linkFound: false, storedId: A, hasProfile: true })).toEqual({
      kind: "keep",
    });
    expect(
      decideLink({ linkId: "abc", linkFound: false, storedId: null, hasProfile: false }),
    ).toEqual({ kind: "keep" });
  });

  test("cùng trường đang lưu thì giữ", () => {
    expect(decideLink({ linkId: A, linkFound: true, storedId: A, hasProfile: true })).toEqual({
      kind: "keep",
    });
  });

  test("máy chưa có trường thì lưu trường trong link", () => {
    expect(decideLink({ linkId: B, linkFound: true, storedId: null, hasProfile: false })).toEqual({
      kind: "switch",
      schoolId: B,
    });
  });

  test("trường khác, máy chưa có hồ sơ thì đổi luôn", () => {
    expect(decideLink({ linkId: B, linkFound: true, storedId: A, hasProfile: false })).toEqual({
      kind: "switch",
      schoolId: B,
    });
  });

  test("trường khác, máy đã có hồ sơ thì hỏi", () => {
    expect(decideLink({ linkId: B, linkFound: true, storedId: A, hasProfile: true })).toEqual({
      kind: "ask",
      schoolId: B,
    });
  });
});

describe("đọc id trường từ chữ trong QR", () => {
  test("link của trường ra id, chữ viết hoa đổi thường", () => {
    expect(schoolIdInLink(`https://bank.mgst.com.vn/t/${A}`)).toBe(A);
    expect(schoolIdInLink(`http://bank.localhost:3100/t/${A.toUpperCase()}?x=1`)).toBe(A);
  });

  test("chữ không phải link trường thì null", () => {
    expect(schoolIdInLink("https://zalo.me/0900000000")).toBeNull();
    expect(schoolIdInLink(`https://x.vn/t/${A}abc`)).toBeNull();
    expect(schoolIdInLink("REF:ND-VPB-01")).toBeNull();
  });
});

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

describe("dữ liệu trên máy", () => {
  test("máy mới chưa có gì", () => {
    expect(readDevice(memory())).toEqual({
      schoolId: null,
      customerId: null,
      token: null,
      cookie: false,
    });
  });

  test("lưu hồ sơ rồi đổi trường thì mất hồ sơ cũ", () => {
    const s = memory();
    saveSchool(s, A);
    saveProfile(s, "c1", "tok");
    expect(readDevice(s)).toEqual({ schoolId: A, customerId: "c1", token: "tok", cookie: false });
    clearProfile(s);
    saveSchool(s, B);
    expect(readDevice(s)).toEqual({ schoolId: B, customerId: null, token: null, cookie: false });
  });

  test("máy mất localStorage mà cookie còn phiên: lưu lại trường và hồ sơ, đánh dấu phiên ở cookie", () => {
    const s = memory();
    saveCookieProfile(s, A, "c1");
    expect(readDevice(s)).toEqual({ schoolId: A, customerId: "c1", token: null, cookie: true });
    clearProfile(s);
    expect(readDevice(s)).toEqual({ schoolId: A, customerId: null, token: null, cookie: false });
  });

  test("mở link đăng nhập: token mới thay phiên ở cookie", () => {
    const s = memory();
    saveCookieProfile(s, A, "c1");
    saveProfile(s, "c1", "tok");
    expect(readDevice(s)).toEqual({ schoolId: A, customerId: "c1", token: "tok", cookie: false });
  });

  test("id trường lưu hỏng thì coi như chưa có", () => {
    const s = memory();
    s.setItem("mgi.schoolId", "../x");
    expect(readDevice(s).schoolId).toBeNull();
  });
});

describe("lời cảm ơn ở màn Kết quả", () => {
  test("máy chưa đóng lời cảm ơn của hồ sơ thì hiện", () => {
    expect(thanksSeen(memory(), "c1")).toBe(false);
  });

  test("đóng một lần thì hồ sơ đó không hiện lại", () => {
    const s = memory();
    markThanksSeen(s, "c1");
    expect(thanksSeen(s, "c1")).toBe(true);
  });

  test("đổi trường khai hồ sơ mới trên cùng máy thì hồ sơ mới vẫn hiện", () => {
    const s = memory();
    markThanksSeen(s, "c1");
    clearProfile(s);
    expect(thanksSeen(s, "c2")).toBe(false);
  });
});

describe("nhận diện trình duyệt trong Zalo, Messenger", () => {
  test("Zalo trên iPhone và Android", () => {
    expect(
      inChatAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/650 ZaloTheme/light ZaloLanguage/vn",
      ),
    ).toBe(true);
    expect(
      inChatAppBrowser(
        "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 Zalo android/12100625 ZaloTheme/light ZaloLanguage/vn",
      ),
    ).toBe(true);
  });

  test("Messenger trên iPhone và Android", () => {
    expect(
      inChatAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/489.0.0.36.109;FBBV/680123456;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBCR/;FBID/phone;FBLC/vi_VN;FBOP/5]",
      ),
    ).toBe(true);
    expect(
      inChatAppBrowser(
        "Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/489.0.0.36.109;]",
      ),
    ).toBe(true);
  });

  test("Safari, Chrome không phải Zalo, Messenger", () => {
    expect(
      inChatAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      ),
    ).toBe(false);
    expect(
      inChatAppBrowser(
        "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe(false);
  });
});
