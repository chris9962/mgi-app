import { sql } from "drizzle-orm";
import { zaloMessages } from "../db/schema";

// Trạng thái của mã là lần gửi mới nhất (chốt 2026-12-14); ghi rõ tên bảng vì Drizzle bỏ tên bảng ở truy vấn một bảng.
export const latestZaloSend = sql`not exists (select 1 from ${zaloMessages} newer where newer.voucher_id = ${sql.raw('"zalo_messages"."voucher_id"')} and (newer.created_at, newer.id) > (${sql.raw('"zalo_messages"."created_at"')}, ${sql.raw('"zalo_messages"."id"')}))`;
