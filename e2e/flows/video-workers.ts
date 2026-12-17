import { VIDEO_DB, VIDEO_SCHOOL } from "../../scripts/video-data";
import { formatDay } from "../../src/lib/dates";
import { pool } from "../../src/server/db/client";
import type { PviOrder } from "../../src/server/pvi/orders";
import { runPviRound } from "../../src/server/pvi/worker";
import { deleteImage, putImage } from "../../src/server/storage";
import { runZaloQueue } from "../../src/server/zalo/queue";
import { certificateScreen } from "../../tests/support/certificateScreen";

// Chạy một vòng worker Zalo và worker PVI với hàm giả: video không gửi tin thật, không tạo hợp đồng thật.
if (new URL(process.env.DATABASE_URL!).pathname !== `/${VIDEO_DB}`)
  throw new Error(`Worker giả của video chỉ chạy trên DB ${VIDEO_DB}.`);

const sent = new Map<string, PviOrder>();
const serial = (o: PviOrder) =>
  o.product === "student"
    ? `26/21/03/HSGV/${o.code.slice(-3).padStart(7, "0")}`
    : `26/11/XM/${o.code.slice(-3).padStart(6, "0")}`;
const period = (o: PviOrder): [string, string] => [
  "Thời hạn",
  `${formatDay(o.startDate)} - ${formatDay(o.endDate)}`,
];
const screenOf = (o: PviOrder) =>
  o.product === "student"
    ? certificateScreen("Tai nạn học sinh, sinh viên 24/24", [
        ["Số", serial(o)],
        ["Bên mua bảo hiểm", o.parentName || o.fullName],
        ["Người được bảo hiểm", o.fullName],
        ["Ngày sinh", formatDay(o.dob!)],
        ["Số tiền bảo hiểm", `${o.sumInsured.toLocaleString("vi-VN")} đồng`],
        period(o),
      ])
    : certificateScreen("Xe máy", [
        ["Số giấy chứng nhận", serial(o)],
        ["Chủ xe", o.fullName],
        ["Địa chỉ", o.address],
        ["Biển số xe", o.licensePlate],
        period(o),
      ]);

await runZaloQueue(async () => ({ ok: true, providerMessageId: null }), [VIDEO_SCHOOL.id]);
await runPviRound(
  {
    prepare: (o) => ({
      send: async () => {
        sent.set(o.id, o);
        return { prKey: 100001 };
      },
    }),
    findPolicy: async (id) => {
      const o = sent.get(id);
      return o
        ? { policyNumber: serial(o), policyGcn: "", serialNumber: serial(o), url: id }
        : null;
    },
    saveCertificate: async (id) => {
      const put = await putImage(await screenOf(sent.get(id)!), "certificates");
      return put.ok
        ? { ok: true, key: put.key }
        : { ok: false, pviFault: false, reason: put.message };
    },
    removeImage: deleteImage,
    now: () => new Date(),
    log: (line) => console.log(`[pvi-video] ${line}`),
  },
  [VIDEO_SCHOOL.id],
);
await pool.end();
