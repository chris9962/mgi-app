import { Client } from "pg";
import { pool } from "../src/server/db/client";
import {
  clearZaloStop,
  inSendingHours,
  recordZaloStop,
  runZaloQueue,
  ZALO_CHANNEL,
} from "../src/server/zalo/queue";
import { prepareZalo } from "../src/server/zalo/send";
import { schoolsFlag } from "../src/server/workerFlags";
import { notifyZaloFailed } from "../src/server/workerNotices";

// Worker Zalo: nghe kênh zalo_messages, quét lại mỗi 30 giây để bắt tin bỏ lỡ lúc worker tắt, tin chờ thử lại và tin chờ tới 06:00.
// Cờ --mot-vong: gửi một vòng rồi thoát; --truong=<id>[,<id>]: chỉ gửi tin của hồ sơ thuộc các trường đó.
const SCAN_MS = 30_000;
const schoolIds = schoolsFlag(process.argv);

let running: Promise<void> | null = null;
let again = false;
let stopping = false;
// null: chưa biết trạng thái trong DB, vòng đầu sau khi khởi động luôn ghi hoặc xoá lý do dừng.
let lastReason: string | null = null;

// Quét 30 giây một lần: chỉ ghi lý do khi nó đổi, không ghi lặp vào log và DB.
async function report(reason: string) {
  if (reason === lastReason) return;
  if (reason) {
    console.error(`[zalo-worker] chưa gửi được: ${reason}`);
    await recordZaloStop(reason);
  } else await clearZaloStop();
  lastReason = reason;
}

async function round() {
  if (!inSendingHours(new Date())) return;
  const ready = await prepareZalo();
  if (!ready.ok) return report(ready.reason);
  const t = await runZaloQueue(ready.send, schoolIds, () => stopping);
  await report(t.pausedBy);
  // Báo hỏng không làm dừng vòng gửi: tin đã ghi Lỗi, trang Tin Zalo vẫn hiện.
  await notifyZaloFailed(t.failedIds).catch((e: unknown) =>
    console.error("[zalo-worker] không gửi được thông báo tin lỗi:", e),
  );
  if (t.sent || t.retry || t.failed || t.paused)
    console.log(
      `[zalo-worker] gửi ${t.sent}, chờ thử lại ${t.retry}, lỗi ${t.failed}, Zalo đang chặn ${t.paused}`,
    );
}

async function rounds() {
  try {
    do {
      again = false;
      await round();
    } while (again && !stopping);
  } catch (e) {
    console.error("[zalo-worker] vòng gửi lỗi:", e);
  } finally {
    running = null;
  }
}

function tick(): Promise<void> {
  if (stopping) return running ?? Promise.resolve();
  if (running) again = true;
  else running = rounds();
  return running;
}

async function main() {
  if (process.argv.includes("--mot-vong")) {
    await tick();
    await pool.end();
    return;
  }
  const listener = new Client({ connectionString: process.env.DATABASE_URL });
  const timer = setInterval(() => void tick(), SCAN_MS);
  // Đợi tin đang gửi xong rồi mới đóng DB: dừng giữa lúc đổi refresh token dùng một lần thì mất token.
  const stop = async (code: number) => {
    stopping = true;
    clearInterval(timer);
    await running;
    await listener.end().catch(() => undefined);
    await pool.end().catch(() => undefined);
    process.exit(code);
  };
  // Mất kết nối LISTEN thì thoát để trình quản lý tiến trình chạy lại, không chạy tiếp mà không nhận thông báo.
  listener.on("error", (e) => {
    console.error("[zalo-worker] mất kết nối LISTEN:", e);
    void stop(1);
  });
  await listener.connect();
  await listener.query(`LISTEN ${ZALO_CHANNEL}`);
  listener.on("notification", () => void tick());
  process.on("SIGTERM", () => void stop(0));
  process.on("SIGINT", () => void stop(0));
  console.log("[zalo-worker] đang chạy");
  await tick();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
