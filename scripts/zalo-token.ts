import { pool } from "../src/server/db/client";
import { readZaloConfig, requestToken } from "../src/server/zalo/api";
import { storeToken } from "../src/server/zalo/token";

// Nạp token lần đầu cho Zalo OA: dán refresh token lấy ở trang quản lý ứng dụng Zalo. Đọc từ stdin để token không nằm trong lịch sử shell.
//   bun run zalo:token
const config = readZaloConfig();
if (!config) throw new Error("Thiếu ZALO_APP_ID hoặc ZALO_APP_SECRET trong .env.local.");
console.log("Dán refresh token của Zalo OA rồi bấm Enter:");
const [line] = (
  await new Promise<string>((resolve) => {
    process.stdin.once("data", (d) => resolve(String(d)));
  })
).split("\n");
const refreshToken = line.trim();
if (!refreshToken) throw new Error("Chưa dán refresh token.");
const token = await requestToken(config, refreshToken);
await storeToken(token);
console.log(
  `Đã lưu token. Access token hết hạn ${token.expiresAt.toISOString()}, worker tự làm mới.`,
);
await pool.end();
process.exit(0);
