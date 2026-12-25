import { z } from "zod";
import { hasDaoSale } from "./daoSale";
import { isGuideClipKey } from "./imageKey";

// Ô Mã giới thiệu trên web học sinh của form Hướng dẫn (chốt 2026-12-25). required: học sinh bấm sao chép đủ các mã thì bước Gửi ảnh mới mở.
export const CODE_DISPLAYS = ["hidden", "shown", "required"] as const;
export type CodeDisplay = (typeof CODE_DISPLAYS)[number];
export const CODE_DISPLAY_LABELS: Record<CodeDisplay, string> = {
  hidden: "Không hiện",
  shown: "Hiện",
  required: "Hiện, bắt buộc sao chép",
};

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
  // showCode là trường của hướng dẫn 4 bước cũ, không màn nào đọc. Hướng dẫn lưu trước 2026-12-25 chưa có display.
  code: z.object({
    title: z.string().min(1),
    description: z.string(),
    showCode: z.boolean(),
    display: z.enum(CODE_DISPLAYS).optional(),
  }),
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
  code: { title: string; description: string; showCode: boolean; display?: CodeDisplay };
  clip: { title: string; description: string; clipUrl: string | null };
};

// Luật hiện mã cố định trong code trước 2026-12-25: VPBank và VPBank NEO hiện 2 mã, ví hiện mã giới thiệu. Chỉ còn script đặt lựa chọn cho hướng dẫn cũ dùng.
export const legacyCodeDisplay = (bank: { code: string; kind: "bank" | "wallet" }): CodeDisplay =>
  hasDaoSale(bank.code) ? "required" : bank.kind === "wallet" ? "shown" : "hidden";

export const codeDisplayOf = (steps: { code: { display?: CodeDisplay } } | null): CodeDisplay =>
  steps?.code.display ?? "hidden";

// Hướng dẫn mặc định là Không nhập mã (chốt 2026-12-08): ngân hàng mới, seed và migration 0030 dùng chung tên và bước 2 này.
// Tiêu đề bước 2 đổi từ "Quét QR mở tài khoản" (migration 0030) ngày 2026-12-08: học sinh mở trang trên chính điện thoại nên bấm nút, không quét được QR.
export const DEFAULT_GUIDE_NAME = "Không nhập mã";
export const DEFAULT_CODE_STEP: StoredGuideSteps["code"] = {
  title: "Mở app bằng nút Mở link QR",
  description: "",
  showCode: false,
  display: "hidden",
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

export type GuideCode = {
  step: "daoSale" | "referralCode";
  label: string;
  copyLabel: string;
  value: string;
};

// Mã học sinh thấy ở bước 1. Tên 2 mã của VPBank ghi đúng chữ trên app VPBank NEO (chốt 2026-12-17). Ô mã để trống thì không hiện mã đó.
export function guideCodes(bank: {
  display: CodeDisplay;
  bankCode: string;
  referralCode: string;
  daoSale: string;
}): GuideCode[] {
  if (bank.display === "hidden") return [];
  const vpbank = hasDaoSale(bank.bankCode);
  const codes: GuideCode[] = [];
  if (vpbank && bank.daoSale)
    codes.push({
      step: "daoSale",
      label: "Mã nhân viên tư vấn VPBank",
      copyLabel: "mã nhân viên tư vấn VPBank",
      value: bank.daoSale,
    });
  if (bank.referralCode)
    codes.push({
      step: "referralCode",
      label: vpbank ? "Mã đối tác" : "Mã giới thiệu",
      copyLabel: vpbank ? "mã đối tác" : "mã giới thiệu",
      value: bank.referralCode,
    });
  return codes;
}

// Mã không có link thì không có nút Mở link QR để bấm: không khoá theo link.
export function photoStepLocked(s: {
  hasLink: boolean;
  linkOpened: boolean;
  display: CodeDisplay;
  codes: { copied: boolean }[];
}): boolean {
  return (
    (s.hasLink && !s.linkOpened) || (s.display === "required" && s.codes.some((c) => !c.copied))
  );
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
