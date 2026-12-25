import { describe, expect, test } from "bun:test";
import { GuideForm, GuideItem, GuideSteps } from "../../src/lib/bankForm";
import { isGuideClipKey, isImageKey } from "../../src/lib/imageKey";
import {
  CODE_DISPLAYS,
  CODE_DISPLAY_LABELS,
  clipClock,
  codeDisplayOf,
  guideCodes,
  legacyCodeDisplay,
  newBankGuide,
  openAppTitle,
  photoStepLocked,
  reachableStep,
  storedGuideSteps,
} from "../../src/lib/guideSteps";
import { isMp4 } from "../../src/server/storage";

const DATE = "2026-12-08";
const UUID = "0b9f3f7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const CLIP = `guides/${DATE}/${UUID}.mp4`;
const ONELINK = "https://tpb-ebankx.onelink.me/As35/F";
const APP_STORE = "https://apps.apple.com/vn/app/bidv-smartbanking/id1061867449";
const PLAY = "https://play.google.com/store/apps/details?id=com.vnpay.bidv";

const steps = (over: { download?: object; code?: object; clip?: object } = {}) => ({
  download: {
    title: "Tải ứng dụng TPBank Mobile",
    description: "<p>Cài app.</p>",
    linkKind: "one",
    url: ONELINK,
    appStoreUrl: "",
    googlePlayUrl: "",
    ...over.download,
  },
  code: { title: "Sao chép mã giới thiệu", description: "", showCode: true, ...over.code },
  clip: { title: "Đăng ký", description: "", clipKey: CLIP, clipName: "a.mp4", ...over.clip },
});
const issues = (over: Parameters<typeof steps>[0]) =>
  GuideSteps.safeParse(steps(over)).error?.issues.map((i) => [i.path.join("."), i.message]);

describe("3 bước cố định trong form", () => {
  test("tiêu đề mỗi bước bắt buộc; mô tả chỉ có thẻ rỗng thành chuỗi rỗng", () => {
    expect(issues({ code: { title: "  " } })).toEqual([["code.title", "Nhập tiêu đề bước"]]);
    expect(
      GuideSteps.parse(steps({ clip: { description: "<p>&nbsp;</p>" } })).clip.description,
    ).toBe("");
  });

  test("Một link: phải có link https; 2 ô store không dùng thì bỏ trống khi lưu", () => {
    expect(issues({ download: { url: " " } })).toEqual([["download.url", "Nhập link tải app"]]);
    expect(issues({ download: { url: "tpb-ebankx.onelink.me/As35/F" } })).toEqual([
      ["download.url", "Link bắt đầu bằng https://"],
    ]);
    const one = GuideSteps.parse(
      steps({ download: { url: ` ${ONELINK} `, appStoreUrl: "chữ sai", googlePlayUrl: PLAY } }),
    ).download;
    expect([one.url, one.appStoreUrl, one.googlePlayUrl]).toEqual([ONELINK, "", ""]);
  });

  test("Hai link: phải đủ link App Store và Google Play; ô Link tải app không dùng thì bỏ trống khi lưu", () => {
    const two = (download: object) => steps({ download: { linkKind: "two", ...download } });
    expect(
      GuideSteps.safeParse(
        two({ appStoreUrl: "", googlePlayUrl: "play.google.com/x" }),
      ).error?.issues.map((i) => [i.path.join("."), i.message]),
    ).toEqual([
      ["download.appStoreUrl", "Nhập link App Store"],
      ["download.googlePlayUrl", "Link bắt đầu bằng https://"],
    ]);
    const ok = GuideSteps.parse(
      two({ url: "chữ sai", appStoreUrl: APP_STORE, googlePlayUrl: PLAY }),
    ).download;
    expect([ok.linkKind, ok.url, ok.appStoreUrl, ok.googlePlayUrl]).toEqual([
      "two",
      "",
      APP_STORE,
      PLAY,
    ]);
    expect(issues({ download: { linkKind: "ba" } })?.[0]?.[0]).toBe("download.linkKind");
  });

  test("bước 3 chỉ nhận clip mp4 trong thư mục guides, chưa có clip thì null", () => {
    expect(
      GuideSteps.parse(steps({ clip: { clipKey: null, clipName: null } })).clip.clipKey,
    ).toBeNull();
    for (const clipKey of [`guides/${DATE}/${UUID}.webp`, `samples/${DATE}/${UUID}.mp4`])
      expect([clipKey, issues({ clip: { clipKey } })]).toEqual([
        clipKey,
        [["clip.clipKey", "Clip không hợp lệ"]],
      ]);
  });

  test("mô tả giữ thẻ định dạng, bỏ khoảng trắng hai đầu; tab và xuống dòng dán từ Word thành dấu cách", () => {
    const html = '<p><strong>Tải</strong> <span style="color:#991b1b">app</span></p>';
    const description = (v: string) =>
      GuideSteps.parse(steps({ download: { description: v } })).download.description;
    expect(description(` ${html} `)).toBe(html);
    expect(description("<p>•\tTải\r\napp</p>")).toBe("<p>• Tải  app</p>");
  });

  test("mô tả tối đa 5.000 ký tự; ký tự điều khiển báo lỗi ở ô mô tả", () => {
    expect(GuideSteps.safeParse(steps({ code: { description: "a".repeat(5000) } })).success).toBe(
      true,
    );
    expect(issues({ code: { description: "a".repeat(5001) } })).toEqual([
      ["code.description", "Mô tả tối đa 5.000 ký tự"],
    ]);
    expect(issues({ clip: { description: "<p>Tải\u0001app</p>" } })).toEqual([
      ["clip.description", "Có ký tự không hợp lệ"],
    ]);
  });

  test("form không gửi steps thì steps là undefined", () => {
    const form = GuideItem.parse({
      name: "Nhập mã trong app",
      slots: [{ name: "Ảnh", sampleKey: null, checkName: false, checkCode: false }],
      seenSlotIds: [],
    });
    expect(form.steps).toBeUndefined();
  });
});

describe("bộ hướng dẫn của một ngân hàng", () => {
  const guide = (name: string) => ({
    name,
    slots: [{ name: "Ảnh", sampleKey: null, checkName: false, checkCode: false }],
    seenSlotIds: [],
  });
  const guideIssues = (guides: object[]) =>
    GuideForm.safeParse({ guides, seenGuideIds: [] }).error?.issues.map((i) => [
      i.path.join("."),
      i.message,
    ]);

  test("tên hướng dẫn bắt buộc, không trùng trong ngân hàng, kể cả khác hoa thường", () => {
    expect(guideIssues([guide("Nhập mã trong app"), guide("Không nhập mã")])).toBeUndefined();
    expect(guideIssues([guide(" ")])).toEqual([["guides.0.name", "Nhập tên hướng dẫn"]]);
    expect(guideIssues([guide("Không nhập mã"), guide("không nhập MÃ ")])).toEqual([
      ["guides.1.name", "Tên hướng dẫn bị trùng"],
    ]);
  });

  test("ngân hàng phải còn ít nhất 1 hướng dẫn", () => {
    expect(guideIssues([])).toEqual([["guides", "Cần ít nhất 1 hướng dẫn"]]);
  });
});

describe("khoá clip của bước 3", () => {
  test("chỉ nhận đuôi mp4 trong thư mục guides", () => {
    expect(isGuideClipKey(CLIP)).toBe(true);
    for (const key of [
      `guides/${DATE}/${UUID}.webp`,
      `guides/${DATE}/${UUID}.gif`,
      `samples/${DATE}/${UUID}.mp4`,
      `guides/${DATE}/../${UUID}.mp4`,
    ])
      expect([key, isGuideClipKey(key)]).toEqual([key, false]);
    expect(isImageKey(`samples/${DATE}/${UUID}.mp4`)).toBe(false);
  });

  test("mp4 nhận các brand isom, mp42, avc1; HEIC và MOV không phải mp4", () => {
    const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
    const ftyp = (brand: string) =>
      bytes(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, ...[...brand].map((c) => c.charCodeAt(0)));
    for (const brand of ["isom", "mp41", "mp42", "avc1", "iso2"])
      expect([brand, isMp4(ftyp(brand))]).toEqual([brand, true]);
    for (const brand of ["heic", "mif1", "qt  "])
      expect([brand, isMp4(ftyp(brand))]).toEqual([brand, false]);
    expect(isMp4(bytes(0xff, 0xd8, 0xff))).toBe(false);
  });
});

describe("các bước đang lưu trong banks.guide_steps", () => {
  test("null, mảng hay dữ liệu thiếu bước thì coi như chưa nhập", () => {
    for (const v of [null, undefined, [], {}, "x", { download: steps().download }])
      expect([v, storedGuideSteps(v)]).toEqual([v, null]);
    const good = GuideSteps.parse(steps());
    expect(storedGuideSteps(good)).toEqual(good);
  });
});

describe("form Hướng dẫn của ngân hàng chỉ có tên, video và ảnh cần nộp", () => {
  const item = (video: unknown) =>
    GuideItem.safeParse({
      name: "Không nhập mã",
      video,
      slots: [{ name: "A", sampleKey: null, checkName: false, checkCode: false }],
      seenSlotIds: [],
    });
  test("nhận video không kèm các bước; video sai thư mục thì từ chối", () => {
    const ok = item({ clipKey: CLIP, clipName: "a.mp4" });
    expect(ok.data?.video).toEqual({ clipKey: CLIP, clipName: "a.mp4" });
    expect(ok.data?.steps).toBeUndefined();
    expect(item({ clipKey: null, clipName: null }).success).toBe(true);
    expect(item({ clipKey: "samples/a.mp4", clipName: null }).success).toBe(false);
  });
  test("tiêu đề bước 1 tự ghi tên app của ngân hàng", () => {
    expect(openAppTitle("MB Bank")).toBe("Mở link QR để tải app MB Bank");
    expect(openAppTitle(null)).toBe("Mở link QR để tải app");
  });
});

describe("bước 1 phải xem hết video và bấm Mở link QR", () => {
  test("bước khoá không vào được: bước đã nhớ lùi về bước mở gần nhất phía trước", () => {
    expect(reachableStep([false, true], 1)).toBe(0);
    expect(reachableStep([false, false], 1)).toBe(1);
    expect(reachableStep([false, true, true], 2)).toBe(0);
  });
  test("bước đã nhớ nằm ngoài danh sách thì về bước gần nhất còn có", () => {
    expect(reachableStep([false, false], 7)).toBe(1);
    expect(reachableStep([false, false], -1)).toBe(0);
    expect(reachableStep([false, true], 7)).toBe(0);
  });
  test("đồng hồ của video ghi phút:giây, chưa biết độ dài thì ghi 0:00", () => {
    expect(clipClock(18.4)).toBe("0:18");
    expect(clipClock(56.83)).toBe("0:57");
    expect(clipClock(75)).toBe("1:15");
    expect(clipClock(NaN)).toBe("0:00");
    expect(clipClock(Infinity)).toBe("0:00");
  });
});

describe("ô Mã giới thiệu trên web học sinh của form Hướng dẫn", () => {
  const item = (codeDisplay: unknown) =>
    GuideItem.safeParse({
      name: "Nhập mã trong app",
      video: { clipKey: null, clipName: null },
      codeDisplay,
      slots: [{ name: "A", sampleKey: null, checkName: false, checkCode: false }],
      seenSlotIds: [],
    });
  test("3 lựa chọn theo thứ tự: Không hiện, Hiện, Hiện bắt buộc sao chép", () => {
    expect(CODE_DISPLAYS.map((d) => [d, CODE_DISPLAY_LABELS[d]])).toEqual([
      ["hidden", "Không hiện"],
      ["shown", "Hiện"],
      ["required", "Hiện, bắt buộc sao chép"],
    ]);
  });
  test("form gửi lựa chọn cùng video; lựa chọn lạ thì từ chối; không gửi thì giữ bản đang lưu", () => {
    for (const d of CODE_DISPLAYS) expect(item(d).data?.codeDisplay).toBe(d);
    expect(item("always").success).toBe(false);
    expect(item(undefined).data?.codeDisplay).toBeUndefined();
  });
  test("hướng dẫn lưu trước 2026-12-25 chưa có lựa chọn: coi là Không hiện, kể cả khi trường cũ showCode đang bật", () => {
    expect(codeDisplayOf(storedGuideSteps(steps({ code: { showCode: true } })))).toBe("hidden");
    expect(codeDisplayOf(null)).toBe("hidden");
  });
  test("lựa chọn đã lưu thì đọc lại đúng", () => {
    for (const display of CODE_DISPLAYS)
      expect(codeDisplayOf(storedGuideSteps(steps({ code: { display } })))).toBe(display);
    expect(GuideSteps.parse(steps({ code: { display: "required" } })).code.display).toBe(
      "required",
    );
  });
  test("luật cũ cho script đặt lựa chọn: VPBank và VPBank NEO bắt buộc sao chép, ví hiện mã, ngân hàng khác không hiện", () => {
    expect(
      [
        { code: "VPB", kind: "bank" as const },
        { code: "VPA", kind: "bank" as const },
        { code: "SHOPEEPAY", kind: "wallet" as const },
        { code: "MB", kind: "bank" as const },
      ].map(legacyCodeDisplay),
    ).toEqual(["required", "required", "shown", "hidden"]);
  });
  test("hướng dẫn mới dùng lựa chọn Không hiện", () => {
    expect(newBankGuide("VPBank NEO").steps.code.display).toBe("hidden");
  });
});

describe("mã hiện ở bước 1 theo lựa chọn của hướng dẫn", () => {
  const vpbank = { bankCode: "VPB", referralCode: "MGHS01", daoSale: "12345" };
  const DAO = {
    step: "daoSale" as const,
    label: "Mã nhân viên tư vấn VPBank",
    copyLabel: "mã nhân viên tư vấn VPBank",
    value: "12345",
  };
  const PARTNER = {
    step: "referralCode" as const,
    label: "Mã đối tác",
    copyLabel: "mã đối tác",
    value: "MGHS01",
  };
  test("Không hiện: không có mã nào, kể cả VPBank và ví", () => {
    expect(guideCodes({ ...vpbank, display: "hidden" })).toEqual([]);
    expect(
      guideCodes({ bankCode: "SPP", referralCode: "LQD-SPP-01", daoSale: "", display: "hidden" }),
    ).toEqual([]);
  });
  test("VPBank và VPBank NEO: 2 mã, tên mã giữ như bản 2026-12-17, mã nhân viên tư vấn đứng trước", () => {
    for (const bankCode of ["VPB", "VPA"])
      for (const display of ["shown", "required"] as const)
        expect(guideCodes({ ...vpbank, bankCode, display })).toEqual([DAO, PARTNER]);
  });
  test("ngân hàng khác và ví: một mã tên Mã giới thiệu", () => {
    expect(
      guideCodes({ bankCode: "SPP", referralCode: "LQD-SPP-01", daoSale: "", display: "shown" }),
    ).toEqual([
      {
        step: "referralCode",
        label: "Mã giới thiệu",
        copyLabel: "mã giới thiệu",
        value: "LQD-SPP-01",
      },
    ]);
  });
  test("ô mã để trống thì không hiện mã đó", () => {
    expect(guideCodes({ ...vpbank, daoSale: "", display: "required" })).toEqual([PARTNER]);
    expect(guideCodes({ ...vpbank, referralCode: "", display: "required" })).toEqual([DAO]);
    expect(
      guideCodes({ bankCode: "MB", referralCode: "", daoSale: "", display: "required" }),
    ).toEqual([]);
  });
});

describe("bước Gửi ảnh khoá tới khi bấm Mở link QR và sao chép đủ mã bắt buộc", () => {
  const state = (over: Partial<Parameters<typeof photoStepLocked>[0]> = {}) => ({
    hasLink: true,
    linkOpened: true,
    display: "required" as const,
    codes: [{ copied: true }, { copied: true }],
    ...over,
  });
  test("đủ 2 điều kiện thì mở", () => {
    expect(photoStepLocked(state())).toBe(false);
  });
  test("còn 1 mã chưa sao chép thì khoá, dù đã bấm Mở link QR", () => {
    expect(photoStepLocked(state({ codes: [{ copied: true }, { copied: false }] }))).toBe(true);
  });
  test("đã sao chép đủ mà chưa bấm Mở link QR thì khoá", () => {
    expect(photoStepLocked(state({ linkOpened: false }))).toBe(true);
  });
  test("lựa chọn Hiện và Không hiện: không khoá theo mã", () => {
    for (const display of ["shown", "hidden"] as const)
      expect(photoStepLocked(state({ display, codes: [{ copied: false }] }))).toBe(false);
  });
  test("bắt buộc sao chép mà mã để trống hết: không khoá theo mã", () => {
    expect(photoStepLocked(state({ codes: [] }))).toBe(false);
  });
  test("mã không có link: không khoá theo link, vẫn khoá theo mã bắt buộc", () => {
    expect(photoStepLocked(state({ hasLink: false, linkOpened: false }))).toBe(false);
    expect(
      photoStepLocked(state({ hasLink: false, linkOpened: false, codes: [{ copied: false }] })),
    ).toBe(true);
  });
});
