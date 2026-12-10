import { eq } from "drizzle-orm";
import { VIDEO_DB } from "../../../scripts/video-data";
import { db, pool } from "../../../src/server/db/client";
import { customers } from "../../../src/server/db/schema";

// Không có API nào ghi bản điều khoản cũ: clip đồng ý lại đặt thẳng vào DB video.
if (new URL(process.env.DATABASE_URL!).pathname !== `/${VIDEO_DB}`)
  throw new Error(`Script này chỉ chạy trên DB ${VIDEO_DB}.`);

const [customerId] = process.argv.slice(2);
await db
  .update(customers)
  .set({ consentVersion: "2026-11-01" })
  .where(eq(customers.id, customerId));
await pool.end();
