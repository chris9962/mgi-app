import { Client } from "pg";
import { pool } from "../src/server/db/client";
import { PVI_CHANNEL } from "../src/server/insuranceOrders";
import { PVI_PREFIX, readPviConfig } from "../src/server/pvi/config";
import { realDeps, runPviRound } from "../src/server/pvi/worker";
import { schoolsFlag } from "../src/server/workerFlags";
import { notifyPviRound } from "../src/server/workerNotices";
import { checkPviAccess, describeError } from "../src/server/pvi/client";

// Worker PVI: gửi đơn bảo hiểm sang API PVI rồi lấy ảnh giấy chứng nhận. PVI_API_ENV=prod thì tạo HỢP ĐỒNG THẬT.
// PVI chặn theo IP nên worker chỉ chạy được trên máy đã whitelist.
// Cờ --check: chỉ kiểm cấu hình và kết nối, dùng lúc deploy; --mot-vong: chạy một vòng rồi thoát; --truong=<id>[,<id>]: chỉ xử lý đơn của các trường đó.
const SLEEP_MS = 10_000;
const HEARTBEAT_MS = 30_000;
const { log } = realDeps;

async function listen(onNotify: () => void, onLost: () => void) {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  // Mất kết nối LISTEN thì làm xong đơn đang gửi rồi thoát để trình quản lý tiến trình chạy lại, không chạy tiếp mà không nhận thông báo.
  const lost = (e: unknown) => {
    console.error("[pvi-worker] mất kết nối LISTEN:", e);
    process.exitCode = 1;
    onLost();
  };
  client.on("error", lost);
  await client.connect();
  await client.query(`LISTEN ${PVI_CHANNEL}`);
  client.on("notification", onNotify);
  // Đứt câm thì socket vẫn mở mà không có sự kiện error.
  const heartbeat = setInterval(() => void client.query("select 1").catch(lost), HEARTBEAT_MS);
  return async () => {
    clearInterval(heartbeat);
    client.removeAllListeners("error");
    client.on("error", () => undefined);
    await client.end().catch(() => undefined);
  };
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const schoolIds = schoolsFlag(process.argv);
  const config = readPviConfig();
  log(config ? `PVI ${config.env}, ${PVI_PREFIX[config.env]}` : "chưa cấu hình PVI_API_*");

  // Sai cấu hình mà chạy tiếp thì từng đơn một bị đẩy sang làm tay. Lỗi mạng thì vẫn chạy, đơn tự thử lại.
  const access = await checkPviAccess();
  if (!access.ok) {
    log(`kiểm PVI không qua: ${access.message}`);
    if (access.fatal || checkOnly) process.exit(1);
  } else log("kiểm PVI: kết nối và chữ ký đúng");
  if (checkOnly) return;

  let stopping = false;
  const round = async (): Promise<boolean> => {
    try {
      const r = await runPviRound(realDeps, schoolIds, () => stopping);
      // Báo hỏng không làm hỏng vòng: đơn đã ghi xong, người xử lý vẫn thấy đơn trong danh sách.
      await notifyPviRound(r.notices).then(
        (lines) => lines.forEach(log),
        (e) => log(`không gửi được thông báo: ${describeError(e)}`),
      );
      if (r.stop) {
        log("thiếu cấu hình PVI, worker dừng");
        process.exit(1);
      }
      return r.more;
    } catch (e) {
      // Một vòng hỏng không được làm chết worker: vòng sau thử lại.
      console.error("[pvi-worker] vòng chạy lỗi:", e);
      return false;
    }
  };
  if (process.argv.includes("--mot-vong")) {
    await round();
    return;
  }

  let notified = false;
  let wake: (() => void) | null = null;
  const stop = () => {
    stopping = true;
    wake?.();
  };
  const close = await listen(() => {
    notified = true;
    wake?.();
  }, stop);
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  log("đang chạy");
  while (!stopping) {
    notified = false;
    const more = await round();
    if (stopping || more || notified) continue;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, SLEEP_MS);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    wake = null;
  }
  await close();
}

main()
  .then(async () => {
    await pool.end().catch(() => undefined);
    process.exit();
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
