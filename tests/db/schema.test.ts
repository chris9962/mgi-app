import { afterAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";

import "./helpers";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

const TABLES = [
  "audit_log",
  "bank_done_texts",
  "bank_guides",
  "bank_photo_slots",
  "banks",
  "customer_banks",
  "customer_login_links",
  "customer_sessions",
  "customers",
  "gift_claims",
  "host_metrics",
  "insurance_order_counters",
  "insurance_order_events",
  "insurance_orders",
  "notification_prefs",
  "notifications",
  "ops_alerts",
  "photo_checks",
  "proof_photos",
  "provinces",
  "push_subscriptions",
  "referral_code_months",
  "referral_code_schools",
  "referral_codes",
  "release_notices",
  "review_events",
  "school_classes",
  "schools",
  "sessions",
  "settings",
  "sms_messages",
  "user_managed_banks",
  "user_permissions",
  "users",
  "vouchers",
  "wards",
  "zalo_messages",
  "zalo_tokens",
];

describe("schema", () => {
  test("có đúng 38 bảng trong public", async () => {
    const { rows } = await pool.query(
      "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1",
    );
    expect(rows.map((r) => r.table_name)).toEqual(TABLES);
  });

  test("có extension pg_trgm", async () => {
    const { rowCount } = await pool.query("select 1 from pg_extension where extname = 'pg_trgm'");
    expect(rowCount).toBe(1);
  });

  test("mỗi khung ngân hàng chỉ một ảnh đang dùng", async () => {
    const { rows } = await pool.query(
      "select indexdef from pg_indexes where tablename = 'proof_photos' and indexdef like '%UNIQUE%slot_id%'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].indexdef).toContain("replaced_at IS NULL");
  });

  test("proof_photos không còn cột và chỉ mục hàng chờ nén: máy chủ đổi WebP lúc nhận", async () => {
    const cols = await pool.query(
      "select column_name from information_schema.columns where table_name = 'proof_photos' and column_name like 'compress%'",
    );
    expect(cols.rows).toEqual([]);
    const idx = await pool.query(
      "select indexname from pg_indexes where tablename = 'proof_photos' and indexname like '%compress%'",
    );
    expect(idx.rows).toEqual([]);
  });

  test("ảnh tra được theo dòng ngân hàng bằng chỉ mục đầy đủ", async () => {
    const { rows } = await pool.query(
      "select indexdef from pg_indexes where tablename = 'proof_photos' and indexdef like '%(customer_bank_id)' and indexdef not like '%WHERE%'",
    );
    expect(rows).toHaveLength(1);
  });

  test("tìm tên dùng GIN trigram", async () => {
    const { rows } = await pool.query(
      "select indexdef from pg_indexes where tablename = 'customers' and indexdef like '%gin%name_search%'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].indexdef).toContain("gin_trgm_ops");
  });

  test("số lượt mỗi tháng phải lớn hơn 0", async () => {
    const { rows } = await pool.query(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'referral_codes'::regclass and contype = 'c'",
    );
    expect(rows.map((r) => r.def).join(" ")).toContain("monthly_quota > 0");
  });

  test("loại tin Zalo chỉ nhận voucher", async () => {
    const { rows } = await pool.query(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'zalo_messages'::regclass and contype = 'c'",
    );
    expect(rows.map((r) => r.def).join(" ")).toContain("'voucher'");
  });

  test("mỗi mã voucher tối đa một tin Zalo Đang gửi, nhiều lần gửi khác", async () => {
    const { rows } = await pool.query(
      "select indexdef from pg_indexes where tablename = 'zalo_messages' and indexdef like '%UNIQUE%voucher_id%'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].indexdef).toContain("WHERE (status = 'queued'");
  });

  test("có extension unaccent cho ô tìm không dấu", async () => {
    const { rowCount } = await pool.query("select 1 from pg_extension where extname = 'unaccent'");
    expect(rowCount).toBe(1);
  });
});
