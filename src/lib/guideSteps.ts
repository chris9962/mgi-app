import { z } from "zod";
import { isGuideClipKey } from "./imageKey";

// Ví giữ hướng dẫn 4 bước (chốt 2026-12-08, 2026-12-16): 1 Tải app, 2 Mã giới thiệu, 3 Clip; bước 4 Gửi ảnh chụp màn hình lấy từ khung ảnh. Ngân hàng chỉ còn 2 bước và chỉ đọc clip ở đây.
const StoredGuide = z.object({
  download: z.object({
    title: z.string().min(1),
    description: z.string(),
    linkKind: z.enum(["one", "two"]),
    url: z.string(),
    appStoreUrl: z.string(),
    googlePlayUrl: z.string(),
  }),
  code: z.object({ title: z.string().min(1), description: z.string(), showCode: z.boolean() }),
  clip: z.object({
    title: z.string().min(1),
    description: z.string(),
    clipKey: z.string().refine(isGuideClipKey).nullable(),
    clipName: z.string().nullable(),
  }),
});
export type StoredGuideSteps = z.output<typeof StoredGuide>;

// Cột jsonb không có ràng buộc kiểu: dữ liệu hỏng thì coi như chưa nhập.
export function storedGuideSteps(stored: unknown): StoredGuideSteps | null {
  const r = StoredGuide.safeParse(stored);
  return r.success ? r.data : null;
}

// one: link chung của ngân hàng tự chọn store theo máy. two: ngân hàng không có link chung (BIDV, SHB, VPBank), web học sinh tự chọn store.
export type AppLinks =
  { kind: "one"; url: string } | { kind: "two"; appStoreUrl: string; googlePlayUrl: string };

export function appLinksOf(
  download: Pick<
    StoredGuideSteps["download"],
    "linkKind" | "url" | "appStoreUrl" | "googlePlayUrl"
  >,
): AppLinks {
  return download.linkKind === "two"
    ? { kind: "two", appStoreUrl: download.appStoreUrl, googlePlayUrl: download.googlePlayUrl }
    : { kind: "one", url: download.url };
}

// iPadOS báo mình là Macintosh; máy Mac không có màn cảm ứng nên maxTouchPoints là 0.
export function appLinkFor(links: AppLinks, userAgent: string, maxTouchPoints: number) {
  if (links.kind === "one") return links.url;
  const apple =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return apple ? links.appStoreUrl : links.googlePlayUrl;
}

// Bản gửi cho học sinh: link clip đã ký sẵn. links null: ngân hàng chưa nhập hướng dẫn, không có nút Tải app.
export type StudentGuideSteps = {
  download: { title: string; description: string; links: AppLinks | null };
  code: { title: string; description: string; showCode: boolean };
  clip: { title: string; description: string; clipUrl: string | null };
};

// Hướng dẫn mặc định là Không nhập mã (chốt 2026-12-08): ngân hàng mới, seed và migration 0030 dùng chung tên và bước 2 này.
// Tiêu đề bước 2 đổi từ "Quét QR mở tài khoản" (migration 0030) ngày 2026-12-08: học sinh mở trang trên chính điện thoại nên bấm nút, không quét được QR.
export const DEFAULT_GUIDE_NAME = "Không nhập mã";
export const DEFAULT_CODE_STEP = {
  title: "Mở app bằng nút Mở link QR",
  description: "",
  showCode: false,
};

// Bước 1 của ngân hàng: link của mã giới thiệu cũng là link tải app (chốt 2026-12-16).
export const openAppTitle = (appName: string | null) =>
  appName ? `Mở link QR để tải app ${appName}` : "Mở link QR để tải app";

// Tiêu đề mẫu chép từ phác thảo 2026-12-07: ô Tiêu đề điền sẵn ở trang quản lý, và là tiêu đề học sinh thấy khi ngân hàng chưa nhập hướng dẫn.
export const STEP_TITLES = {
  download: (appName: string | null) => (appName ? `Tải ứng dụng ${appName}` : "Tải ứng dụng"),
  code: "Sao chép mã giới thiệu",
  clip: "Đăng ký tài khoản trong app",
};

export const newBankGuide = (appName: string | null) => ({
  name: DEFAULT_GUIDE_NAME,
  steps: {
    download: {
      title: STEP_TITLES.download(appName),
      description: "",
      linkKind: "one",
      url: "",
      appStoreUrl: "",
      googlePlayUrl: "",
    },
    code: { ...DEFAULT_CODE_STEP },
    clip: { title: STEP_TITLES.clip, description: "", clipKey: null, clipName: null },
  } satisfies StoredGuideSteps,
});

// Chỉ có một kiểu hướng dẫn (chốt 2026-12-08): ngân hàng chưa nhập thì học sinh vẫn thấy 4 bước, nội dung để trống.
export const emptyGuideSteps = (appName: string | null): StudentGuideSteps => ({
  download: { title: STEP_TITLES.download(appName), description: "", links: null },
  code: { title: STEP_TITLES.code, description: "", showCode: true },
  clip: { title: STEP_TITLES.clip, description: "", clipUrl: null },
});
