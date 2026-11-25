import { pool } from "../../src/server/db/client";
import { runZaloQueue } from "../../src/server/zalo/queue";
import type { ZaloSender } from "../../src/server/zalo/send";
import { E2E_STUDENT_SCHOOL_ID } from "../../scripts/e2e-data";

// E2E không gọi Zalo thật: hàm gửi giả từ chối một SĐT, số khác báo đã gửi. Không truyền SĐT thì gửi được mọi tin.
const [phone = "", rounds = "1"] = process.argv.slice(2);
const send: ZaloSender = async (m) => {
  if (m.toPhone === phone) return { ok: false, scope: "temporary", error: "Zalo từ chối số này" };
  console.log(`[zalo-e2e] tới ${m.toPhone}, mã ${m.code}`);
  return { ok: true, providerMessageId: null };
};
for (let i = 1; i <= Number(rounds); i++) {
  const t = await runZaloQueue(send, [E2E_STUDENT_SCHOOL_ID]);
  console.log(`[zalo-e2e] vòng ${i}: gửi ${t.sent}, chờ thử lại ${t.retry}, lỗi ${t.failed}`);
}
await pool.end();
