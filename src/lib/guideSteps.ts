import { z } from "zod";
import { isGuideClipKey } from "./imageKey";

// Dạng dữ liệu của hướng dẫn 4 bước cũ. Học sinh chỉ còn thấy 2 bước (ngân hàng chốt 2026-12-16, ví chốt 2026-12-23), màn hình chỉ đọc clip ở đây.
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

// Bước khoá không vào được bằng nút, số bước, vuốt ngang hay bước trình duyệt đã nhớ (chốt 2026-12-24).
export function reachableStep(locked: boolean[], index: number): number {
  let at = Math.min(Math.max(index, 0), locked.length - 1);
  while (at > 0 && locked[at]) at -= 1;
  return at;
}

export function clipClock(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.round(seconds) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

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
