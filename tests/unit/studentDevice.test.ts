import { describe, expect, test } from "bun:test";
import {
  MAX_PROFILES,
  inChatAppBrowser,
  closeSupportHint,
  markThanksSeen,
  migrateLegacy,
  profileStage,
  readProfiles,
  linkInQr,
  readClass,
  readSchool,
  readTab,
  removeProfile,
  saveSchool,
  supportHintClosed,
  thanksSeen,
  touchProfile,
  upsertProfile,
  writeProfiles,
  writeTab,
} from "../../src/lib/studentDevice";

const A = "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const B = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const C3 = "33333333-3333-4333-8333-333333333333";
const tok = (c: string) => c.repeat(43);

describe("đọc link trường, link lớp từ chữ trong QR", () => {
  test("link của trường ra id trường, chữ viết hoa đổi thường", () => {
    expect(linkInQr(`https://bank.mgst.com.vn/t/${A}`)).toEqual({ kind: "school", id: A });
    expect(linkInQr(`http://bank.localhost:3100/t/${A.toUpperCase()}?x=1`)).toEqual({
      kind: "school",
      id: A,
    });
  });

  test("link của lớp ra id lớp", () => {
    expect(linkInQr(`https://bank.mgst.com.vn/c/${B}`)).toEqual({ kind: "class", id: B });
    expect(linkInQr(`https://bank.mgst.com.vn/c/${B.toUpperCase()}#x`)).toEqual({
      kind: "class",
      id: B,
    });
  });

  test("chữ không phải link trường hay lớp thì null", () => {
    expect(linkInQr("https://zalo.me/0900000000")).toBeNull();
    expect(linkInQr(`https://x.vn/t/${A}abc`)).toBeNull();
    expect(linkInQr(`https://x.vn/r/${A}`)).toBeNull();
    expect(linkInQr("REF:ND-VPB-01")).toBeNull();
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

describe("danh sách hồ sơ trên máy", () => {
  test("máy mới chưa có hồ sơ, chưa có trường", () => {
    expect(readProfiles(memory())).toEqual([]);
    expect(readSchool(memory())).toBeNull();
  });

  test("thêm hồ sơ: hồ sơ mới đứng đầu, hồ sơ cũ giữ nguyên", () => {
    const s = memory();
    upsertProfile(s, { id: C1, schoolId: A, token: tok("a") });
    upsertProfile(s, { id: C2, schoolId: B, token: tok("b") });
    expect(readProfiles(s).map((p) => p.id)).toEqual([C2, C1]);
  });

  test("link đăng nhập cho hồ sơ đã có: token mới thay token cũ, không thêm dòng", () => {
    const s = memory();
    upsertProfile(s, { id: C1, schoolId: A, token: tok("a") });
    upsertProfile(s, { id: C2, schoolId: A, token: tok("b") });
    upsertProfile(s, { id: C1, schoolId: A, token: tok("c") });
    expect(readProfiles(s)).toEqual([
      { id: C1, schoolId: A, token: tok("c") },
      { id: C2, schoolId: A, token: tok("b") },
    ]);
  });

  test("mở một hồ sơ thì hồ sơ đó lên đầu; xoá thì chỉ mất hồ sơ đó", () => {
    const s = memory();
    for (const [id, t] of [
      [C1, "a"],
      [C2, "b"],
      [C3, "c"],
    ])
      upsertProfile(s, { id, schoolId: A, token: tok(t) });
    touchProfile(s, C1);
    expect(readProfiles(s).map((p) => p.id)).toEqual([C1, C3, C2]);
    removeProfile(s, C3);
    expect(readProfiles(s).map((p) => p.id)).toEqual([C1, C2]);
  });

  test(`giữ tối đa ${MAX_PROFILES} hồ sơ: hồ sơ mở lâu nhất bị đẩy ra`, () => {
    const s = memory();
    const ids = Array.from(
      { length: MAX_PROFILES + 1 },
      (_, i) => `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`,
    );
    writeProfiles(
      s,
      ids.map((id) => ({ id, schoolId: A, token: tok("a") })),
    );
    expect(readProfiles(s)).toHaveLength(MAX_PROFILES);
    expect(readProfiles(s).at(-1)?.id).toBe(ids[MAX_PROFILES - 1]);
  });

  test("dòng hỏng trong danh sách thì bỏ, danh sách không đọc được thì coi như rỗng", () => {
    const s = memory();
    s.setItem(
      "mgi.profiles",
      JSON.stringify([
        { id: C1, schoolId: A, token: "ngan" },
        { id: C2, schoolId: A, token: tok("b") },
      ]),
    );
    expect(readProfiles(s).map((p) => p.id)).toEqual([C2]);
    s.setItem("mgi.profiles", "{hỏng");
    expect(readProfiles(s)).toEqual([]);
  });
});

describe("chuyển khoá cũ sang danh sách", () => {
  test("máy đang giữ một hồ sơ theo khoá cũ: chuyển vào danh sách, bỏ khoá cũ, giữ trường", () => {
    const s = memory();
    s.setItem("mgi.schoolId", A);
    s.setItem("mgi.customerId", C1);
    s.setItem("mgi.token", tok("a"));
    s.setItem("mgi.cookie", "1");
    migrateLegacy(s);
    expect(readProfiles(s)).toEqual([{ id: C1, schoolId: A, token: tok("a") }]);
    for (const k of ["mgi.customerId", "mgi.token", "mgi.cookie"]) expect(s.getItem(k)).toBeNull();
    expect(readSchool(s)).toBe(A);
  });

  test("chạy lại không thêm dòng; hồ sơ đã có trong danh sách thì giữ token của danh sách", () => {
    const s = memory();
    upsertProfile(s, { id: C1, schoolId: A, token: tok("n") });
    s.setItem("mgi.schoolId", A);
    s.setItem("mgi.customerId", C1);
    s.setItem("mgi.token", tok("a"));
    migrateLegacy(s);
    migrateLegacy(s);
    expect(readProfiles(s)).toEqual([{ id: C1, schoolId: A, token: tok("n") }]);
  });

  test("chỉ còn dấu cookie hoặc token sai dạng thì không thêm dòng: máy chủ trả lại token từ cookie", () => {
    const s = memory();
    s.setItem("mgi.schoolId", A);
    s.setItem("mgi.customerId", C1);
    s.setItem("mgi.cookie", "1");
    migrateLegacy(s);
    expect(readProfiles(s)).toEqual([]);
    expect(s.getItem("mgi.cookie")).toBeNull();
  });
});

describe("hồ sơ của tab", () => {
  test("tab mới chưa mở hồ sơ nào", () => {
    expect(readTab(memory())).toEqual({});
  });

  test("tab giữ hồ sơ đang mở, hoặc trường của hồ sơ mới", () => {
    const s = memory();
    writeTab(s, { customerId: C1 });
    expect(readTab(s)).toEqual({ customerId: C1 });
    writeTab(s, { schoolId: A });
    expect(readTab(s)).toEqual({ schoolId: A });
  });

  test("tab ở bước 1 của QR lớp giữ cả lớp", () => {
    const s = memory();
    writeTab(s, { schoolId: A, classId: B });
    expect(readTab(s)).toEqual({ schoolId: A, classId: B });
    s.setItem("mgi.tab", JSON.stringify({ schoolId: A, classId: "../x" }));
    expect(readTab(s)).toEqual({ schoolId: A });
    s.setItem("mgi.tab", JSON.stringify({ classId: B }));
    expect(readTab(s)).toEqual({});
  });

  test("id sai dạng thì coi như tab chưa mở gì", () => {
    const s = memory();
    s.setItem("mgi.tab", JSON.stringify({ customerId: "../x", schoolId: "" }));
    expect(readTab(s)).toEqual({});
    s.setItem("mgi.tab", "hỏng");
    expect(readTab(s)).toEqual({});
  });

  test("id trường lưu hỏng thì coi như chưa có", () => {
    const s = memory();
    s.setItem("mgi.schoolId", "../x");
    expect(readSchool(s)).toBeNull();
  });
});

describe("lớp nhớ trên máy", () => {
  test("lưu trường kèm lớp thì máy nhớ cả hai, khoá trường giữ dạng cũ", () => {
    const s = memory();
    saveSchool(s, A, B);
    expect(readSchool(s)).toBe(A);
    expect(readClass(s)).toBe(B);
    expect(s.getItem("mgi.schoolId")).toBe(A);
  });

  test("lưu trường không kèm lớp thì máy bỏ lớp đang nhớ", () => {
    const s = memory();
    saveSchool(s, A, B);
    saveSchool(s, A);
    expect(readSchool(s)).toBe(A);
    expect(readClass(s)).toBeNull();
  });

  test("id lớp lưu hỏng thì coi như chưa có", () => {
    const s = memory();
    s.setItem("mgi.classId", "../x");
    expect(readClass(s)).toBeNull();
  });
});

describe("lời cảm ơn ở màn Kết quả", () => {
  test("máy chưa đóng lời cảm ơn của hồ sơ thì hiện", () => {
    expect(thanksSeen(memory(), C1)).toBe(false);
  });

  test("mỗi hồ sơ trên máy thấy lời cảm ơn một lần", () => {
    const s = memory();
    markThanksSeen(s, C1);
    markThanksSeen(s, C2);
    expect(thanksSeen(s, C1)).toBe(true);
    expect(thanksSeen(s, C2)).toBe(true);
    expect(thanksSeen(s, C3)).toBe(false);
  });

  test("khoá cũ giữ một id vẫn đọc được", () => {
    const s = memory();
    s.setItem("mgi.thanksSeen", C1);
    expect(thanksSeen(s, C1)).toBe(true);
  });
});

describe("lời nhắc cạnh nút Zalo", () => {
  test("máy chưa bấm × thì lời nhắc còn hiện", () => {
    expect(supportHintClosed(memory())).toBe(false);
  });

  test("bấm × thì máy nhớ, kể cả lượt mở web sau", () => {
    const s = memory();
    closeSupportHint(s);
    expect(supportHintClosed(s)).toBe(true);
  });
});

describe("bước của hồ sơ ở hộp Hồ sơ trên máy này", () => {
  const bank = (status: "selected" | "pending" | "passed" | "failed", added = false) => ({
    status,
    added,
  });

  test("chưa chọn ngân hàng", () => {
    expect(profileStage("new", [])).toBe("choose");
  });

  test("đã chọn ngân hàng, hay còn ngân hàng chọn ở bước 2 ban đầu chưa gửi", () => {
    expect(profileStage("banks_selected", [bank("selected")])).toBe("open");
    expect(profileStage("pending_review", [bank("pending"), bank("selected")])).toBe("open");
  });

  test("ngân hàng mở thêm chưa gửi không kéo hồ sơ về Mở tài khoản", () => {
    expect(profileStage("pending_review", [bank("pending"), bank("selected", true)])).toBe(
      "pending",
    );
  });

  test("đã kiểm tra: có ngân hàng Đạt thì Đạt, không có thì Không đạt", () => {
    expect(profileStage("reviewed", [bank("failed"), bank("passed")])).toBe("passed");
    expect(profileStage("reviewed", [bank("failed")])).toBe("failed");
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
