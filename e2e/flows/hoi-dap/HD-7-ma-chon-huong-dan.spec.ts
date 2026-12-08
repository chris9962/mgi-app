import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { APIRequestContext, Cookie } from "@playwright/test";
import { VIDEO_CODES, VIDEO_SCHOOL } from "../../../scripts/video-data";
import {
  ADMIN,
  PHONE,
  STUDENT,
  apiReview,
  apiStudent,
  bankOf,
  expect,
  note,
  test,
  type Student,
} from "../support";
import { GUIDE_WITH_CODE, MB, TPB, adminRequest, look, show } from "./support";

const CODE = VIDEO_CODES.find((c) => c.bank === "MB")!;
const OPENING = { fullName: "Võ Ngọc Trâm", className: "10A4", parentPhone: "0938456123" };
const PASSED = { fullName: "Đỗ Minh Quân", className: "11A1", parentPhone: "0947321654" };
const OUT = "e2e/videos/hoi-dap/HD-7-ma-chon-huong-dan.webm";
const DESKTOP = { width: 1366, height: 768 };
const ACTIONS = { position: "bottom-right", fontSize: 12 } as const;

let adminCookies: Cookie[] = [];
let opening: Student;
let passed: Student;

type GuideRow = {
  id: string;
  name: string;
  steps: { code: { title: string; description: string; showCode: boolean } } & object;
  slots: {
    id: string;
    name: string;
    sampleKey: string | null;
    checkName: boolean;
    checkCode: boolean;
  }[];
};

// Chạy riêng HD-7 thì MB chưa có hướng dẫn của HD-6: tạo qua API như hộp Hướng dẫn gửi.
async function ensureGuideWithCode(request: APIRequestContext, bankId: string) {
  const url = `${ADMIN}/api/admin/banks/${bankId}/guide`;
  const { guides }: { guides: GuideRow[] } = await (await request.get(url)).json();
  if (guides.some((g) => g.name === GUIDE_WITH_CODE.name)) return;
  const [first] = guides;
  const slot = ({ name, sampleKey, checkName, checkCode }: GuideRow["slots"][number]) => ({
    name,
    sampleKey,
    checkName,
    checkCode,
  });
  const res = await request.put(url, {
    headers: { Origin: ADMIN },
    data: {
      guides: [
        ...guides.map((g) => ({
          id: g.id,
          name: g.name,
          slots: g.slots.map((s) => ({ id: s.id, ...slot(s) })),
          seenSlotIds: g.slots.map((s) => s.id),
        })),
        {
          name: GUIDE_WITH_CODE.name,
          steps: {
            ...first.steps,
            code: { ...first.steps.code, title: GUIDE_WITH_CODE.codeTitle, showCode: true },
          },
          slots: first.slots.map(slot),
          seenSlotIds: [],
        },
      ],
      seenGuideIds: guides.map((g) => g.id),
    },
  });
  expect(res.status(), await res.text()).toBe(204);
}

// Hồ sơ dựng trước khi quay: một học sinh đang mở tài khoản MB, một học sinh có MB là ngân hàng Đạt thứ 2 nên MB có quà.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  adminCookies = (await request.storageState()).cookies;
  opening = await apiStudent({ request }, OPENING, [MB], {
    schoolId: VIDEO_SCHOOL.id,
    submit: false,
  });
  passed = await apiStudent({ request }, PASSED, [TPB, MB], { schoolId: VIDEO_SCHOOL.id });
  await apiReview({ request }, bankOf(passed, TPB).id, "passed");
  await apiReview({ request }, bankOf(passed, MB).id, "passed");
  const mb = bankOf(opening, MB) as unknown as { bankId: string };
  await ensureGuideWithCode(request, mb.bankId);
  await request.dispose();
});

const deviceOf = (s: Student) => ({
  "mgi.schoolId": VIDEO_SCHOOL.id,
  "mgi.profiles": JSON.stringify([{ id: s.id, schoolId: VIDEO_SCHOOL.id, token: s.token }]),
  "mgi.thanksSeen": s.id,
});

// Trang quản lý quay khổ máy tính, web học sinh quay khổ điện thoại: hai video ghép thành một clip.
test("Làm sao chọn hướng dẫn và người chuyển quà cho mã giới thiệu?", async ({ browser }, info) => {
  const adminContext = await browser.newContext({
    viewport: DESKTOP,
    recordVideo: { dir: info.outputPath("admin"), size: DESKTOP, showActions: ACTIONS },
  });
  await adminContext.addCookies(adminCookies);
  const page = await adminContext.newPage();
  const adminStart = Date.now();
  const dialog = page.getByRole("dialog", { name: "Sửa mã giới thiệu" });

  await test.step("Mở Mã giới thiệu, bấm icon bút", async () => {
    await page.goto(`${ADMIN}/banks/codes`);
    await page.waitForLoadState("networkidle");
    await look(page);
    await page.getByRole("button", { name: `Sửa mã ${CODE.displayName}` }).click();
    await expect(dialog).toBeVisible();
    await look(page);
    await note(page, ["Thêm mã cũng có 2 ô này."], 2500);
  });

  await test.step("Chọn Hướng dẫn", async () => {
    await dialog.getByLabel("Hướng dẫn", { exact: true }).selectOption({
      label: GUIDE_WITH_CODE.name,
    });
    await look(page);
    await note(
      page,
      ["Học sinh chưa nộp ảnh chuyển sang hướng dẫn mới.", "Học sinh đã nộp ảnh giữ bộ ảnh cũ."],
      4000,
    );
  });

  await test.step("Chọn Người chuyển quà", async () => {
    await dialog.getByLabel("Người chuyển quà").selectOption({ label: "Ngân hàng tự chuyển" });
    await look(page);
    await note(
      page,
      [
        "Công ty chuyển: học sinh nhập tài khoản nhận quà như cũ.",
        "Ngân hàng tự chuyển: học sinh không nhập tài khoản, tab Quà tặng của hồ sơ ghi Ngân hàng tự chuyển.",
      ],
      5500,
    );
  });

  await test.step("Bấm Lưu", async () => {
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await look(page);
    await note(page, ["Học sinh được chia mã này thấy hướng dẫn mới ở lần mở trang sau."], 3000);
    await look(page, 3000);
  });

  // Video ghi tới lúc đóng context xong: ghép chỉ lấy đoạn tới hết thao tác, bỏ phần đứng yên lúc đóng.
  const adminSeconds = (Date.now() - adminStart) / 1000;
  const desktopVideo = page.video()!;
  await adminContext.close();

  const studentContext = await browser.newContext({
    ...PHONE,
    recordVideo: { dir: info.outputPath("phone"), size: PHONE.viewport, showActions: ACTIONS },
  });
  // Chỉ đặt khi máy chưa có hồ sơ: lúc đổi sang hồ sơ thứ hai, tải lại trang không ghi đè hồ sơ đó.
  await studentContext.addInitScript(
    ({ origin, store }) => {
      if (location.origin === origin && !localStorage.getItem("mgi.profiles"))
        for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
    },
    { origin: STUDENT, store: deviceOf(opening) },
  );
  const phone = await studentContext.newPage();
  const phoneStart = Date.now();

  await test.step("Màn học sinh", async () => {
    await phone.goto(STUDENT);
    await phone.waitForLoadState("networkidle");
    await note(phone, ["Kết quả trên màn học sinh."], 2500);
    await phone.getByRole("button", { name: "Tiếp tục" }).click();
    const code = phone.getByText(CODE.code, { exact: true });
    await expect(code).toBeVisible();
    await show(code);
    await look(phone, 2500);

    // Máy chủ gộp token của cookie với localStorage: bỏ cookie và tab của hồ sơ trước thì trang mở hồ sơ thứ hai.
    await studentContext.clearCookies();
    await phone.evaluate((store) => {
      localStorage.clear();
      sessionStorage.clear();
      for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
    }, deviceOf(passed));
    await phone.reload();
    await phone.waitForLoadState("networkidle");
    const bankPays = phone.getByText("Ngân hàng chuyển trong 2-5 ngày làm việc");
    await expect(bankPays).toBeVisible();
    await expect(phone.getByRole("button", { name: `Nhận quà ${MB}` })).toHaveCount(0);
    await show(bankPays);
    await note(phone, ["Học sinh có MB Đạt: quà MB do ngân hàng chuyển."], 3500);
    await look(phone, 3500);
  });

  const phoneSeconds = (Date.now() - phoneStart) / 1000;
  const phoneVideo = phone.video()!;
  await studentContext.close();
  mkdirSync(dirname(OUT), { recursive: true });
  const { width: w, height: h } = DESKTOP;
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-t",
    adminSeconds.toFixed(2),
    "-i",
    await desktopVideo.path(),
    "-t",
    phoneSeconds.toFixed(2),
    "-i",
    await phoneVideo.path(),
    "-filter_complex",
    `[0:v]fps=25,setsar=1[a];[1:v]fps=25,scale=-2:${h},pad=${w}:${h}:(ow-iw)/2:0:color=0x0f172a,setsar=1[b];[a][b]concat=n=2:v=1:a=0[v]`,
    "-map",
    "[v]",
    "-c:v",
    "libvpx-vp9",
    "-crf",
    "30",
    "-b:v",
    "0",
    "-row-mt",
    "1",
    OUT,
  ]);
});
