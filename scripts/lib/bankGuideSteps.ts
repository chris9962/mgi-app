import { GuideSteps, type GuideStepsValues } from "../../src/lib/bankForm";
import { DEFAULT_CODE_STEP, STEP_TITLES, type CodeDisplay } from "../../src/lib/guideSteps";
import data from "../data/bank-guide-steps.json";

// Link tải app lấy từ docs/2026-12-07-app-download-link-plan.html. Clip đã tải sẵn lên bucket mgi-bank-dev và mgi-bank-images ở đúng khoá này.
export type BankGuideSeed = {
  code: string;
  linkKind: "one" | "two";
  url?: string;
  appStoreUrl?: string;
  googlePlayUrl?: string;
  clip?: { key: string; name: string };
  // Bỏ trống là Không hiện. VPBank, VPBank NEO và ShopeePay giữ cách hiện mã của bản trước 2026-12-25.
  codeDisplay?: CodeDisplay;
};

export const guideSeeds = data as BankGuideSeed[];

// Parse bằng schema của trang quản lý: link hay khoá clip sai thì seed dừng, không ghi hướng dẫn mà trang quản lý không lưu được.
export function seedGuideSteps(seed: BankGuideSeed, appName: string | null): GuideStepsValues {
  return GuideSteps.parse({
    download: {
      title: STEP_TITLES.download(appName),
      description: "",
      linkKind: seed.linkKind,
      url: seed.url ?? "",
      appStoreUrl: seed.appStoreUrl ?? "",
      googlePlayUrl: seed.googlePlayUrl ?? "",
    },
    code: { ...DEFAULT_CODE_STEP, display: seed.codeDisplay ?? "hidden" },
    clip: {
      title: STEP_TITLES.clip,
      description: "",
      clipKey: seed.clip?.key ?? null,
      clipName: seed.clip?.name ?? null,
    },
  });
}
