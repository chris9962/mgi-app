import { readFileSync } from "node:fs";
import type { APIRequestContext } from "@playwright/test";
import QRCode from "qrcode";
import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { ADMIN, STUDENT, expect } from "../support";

export const VPB = "Ngân hàng TMCP Việt Nam Thịnh Vượng (VPBank NEO)";
export const CODE = { displayName: "VPBank NEO Lê Quý Đôn 2 mã", code: "MGHS01", daoSale: "12345" };
export const DISPLAY_FIELD = "Mã giới thiệu trên web học sinh";
export const OPEN_URL = "https://www.vpbank.com.vn/vpbank-neo";

type GuideRow = {
  id: string;
  name: string;
  slots: {
    id: string;
    name: string;
    sampleKey: string | null;
    checkName: boolean;
    checkCode: boolean;
  }[];
};

// Hồ sơ chưa chọn ngân hàng: chỉ để đọc id ngân hàng của trường, vì mã phải có trước khi học sinh chọn ngân hàng.
export async function bankIdOf(request: APIRequestContext, name: string, phone: string) {
  const headers = { Origin: STUDENT };
  const created = await request.post(`${STUDENT}/api/customers`, {
    headers,
    data: {
      schoolId: VIDEO_SCHOOL.id,
      dob: "2000-01-01",
      fullName: "Đỗ Minh Khang",
      className: "10A1",
      phone,
      consent: true,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { token } = await created.json();
  const me = await request.get(`${STUDENT}/api/customers/me`, {
    headers: { ...headers, Authorization: `Bearer ${token}` },
  });
  const eligible: { id: string; name: string }[] = (await me.json()).eligibleBanks;
  return eligible.find((b) => b.name === name)!.id;
}

type CodeDisplay = "hidden" | "shown" | "required";
type FirstGuideChange = {
  codeDisplay: CodeDisplay;
  video?: { clipKey: string; clipName: string };
};

// Như form Hướng dẫn gửi: chỉ đổi hướng dẫn đầu, không gửi video thì máy chủ giữ video đang lưu.
async function putFirstGuide(request: APIRequestContext, bankId: string, change: FirstGuideChange) {
  const url = `${ADMIN}/api/admin/banks/${bankId}/guide`;
  const { guides }: { guides: GuideRow[] } = await (await request.get(url)).json();
  const res = await request.put(url, {
    headers: { Origin: ADMIN },
    data: {
      guides: guides.map((g, i) => ({
        id: g.id,
        name: g.name,
        slots: g.slots.map(({ id, name, sampleKey, checkName, checkCode }) => ({
          id,
          name,
          sampleKey,
          checkName,
          checkCode,
        })),
        seenSlotIds: g.slots.map((s) => s.id),
        ...(i === 0 ? change : {}),
      })),
      seenGuideIds: guides.map((g) => g.id),
    },
  });
  expect(res.status(), await res.text()).toBe(204);
  return guides[0].id;
}

export const setCodeDisplay = (
  request: APIRequestContext,
  bankId: string,
  codeDisplay: CodeDisplay,
) => putFirstGuide(request, bankId, { codeDisplay });

// Video mượn clip của MB Bank có sẵn trên bucket dev.
export async function setFirstGuide(
  request: APIRequestContext,
  bankId: string,
  codeDisplay: CodeDisplay,
) {
  const seeds: { code: string; clip?: { key: string; name: string } }[] = JSON.parse(
    readFileSync("scripts/data/bank-guide-steps.json", "utf8"),
  );
  const clip = seeds.find((g) => g.code === "MB")!.clip!;
  return putFirstGuide(request, bankId, {
    video: { clipKey: clip.key, clipName: "vpbank-neo.mp4" },
    codeDisplay,
  });
}

// Mã có cả Mã DAO SALE, độ ưu tiên cao hơn mã seed để học sinh của trường nhận mã này.
export async function createTwoCodeReferral(
  request: APIRequestContext,
  bankId: string,
  guideId: string,
) {
  const headers = { Origin: ADMIN };
  const qr = await request.post(`${ADMIN}/api/admin/uploads?folder=qr`, {
    headers,
    multipart: {
      file: {
        name: "qr.png",
        mimeType: "image/png",
        buffer: await QRCode.toBuffer(OPEN_URL, { width: 400, margin: 2 }),
      },
    },
  });
  expect(qr.ok(), await qr.text()).toBe(true);
  const res = await request.post(`${ADMIN}/api/admin/referral-codes`, {
    headers,
    data: {
      bankId,
      guideId,
      displayName: CODE.displayName,
      code: CODE.code,
      daoSale: CODE.daoSale,
      qrKey: (await qr.json()).key,
      openUrl: OPEN_URL,
      monthlyQuota: "1000",
      priority: "50",
      schoolIds: [VIDEO_SCHOOL.id],
    },
  });
  expect(res.status(), await res.text()).toBe(201);
}
