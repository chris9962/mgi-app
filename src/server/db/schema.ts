import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  inet,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { jsonb } from "./jsonb";

const id = () => uuid("id").primaryKey().defaultRandom();
const serialId = () => bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity();
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at("created_at").notNull().defaultNow();

export const customerStatus = pgEnum("customer_status", [
  "new",
  "banks_selected",
  "pending_review",
  "reviewed",
]);
export const customerBankStatus = pgEnum("customer_bank_status", [
  "selected",
  "pending",
  "passed",
  "failed",
]);
export const reviewResult = pgEnum("review_result", ["passed", "failed"]);
export const photoCheckStatus = pgEnum("photo_check_status", ["pending", "done", "failed"]);
export const userRole = pgEnum("user_role", ["admin", "manager", "staff"]);
export const zaloStatus = pgEnum("zalo_status", ["queued", "sent", "failed"]);
export const smsStatus = pgEnum("sms_status", ["queued", "sent", "failed"]);
export const permission = pgEnum("permission", [
  "manage_banks",
  "export_excel",
  "schools",
  "vouchers",
  "insurance",
  "insurance_status",
  "view_id_number",
]);
export const insuranceProduct = pgEnum("insurance_product", ["motorbike", "electric", "student"]);
export const gender = pgEnum("gender", ["male", "female"]);
export const insuredGroup = pgEnum("insured_group", ["0407", "0408"]);
export const bankKind = pgEnum("bank_kind", ["bank", "wallet"]);
// staff: nhân viên bấm Thêm lớp; profile: máy chủ tạo từ Đơn vị của hồ sơ (chốt 2026-12-21).
export const classSource = pgEnum("class_source", ["staff", "profile"]);
export const giftPayer = pgEnum("gift_payer", ["company", "bank"]);
export const insuranceOrderStatus = pgEnum("insurance_order_status", [
  "queued",
  "creating",
  "awaiting_certificate",
  "manual_queued",
  "manual_progress",
  "awaiting_approval",
  "done",
  "cancelled",
]);

/* Danh mục hành chính */

export const provinces = pgTable("provinces", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
});

export const wards = pgTable(
  "wards",
  {
    code: text("code").primaryKey(),
    provinceCode: text("province_code")
      .notNull()
      .references(() => provinces.code),
    name: text("name").notNull(),
  },
  (t) => [index("wards_province").on(t.provinceCode)],
);

/* Nhân viên và đăng nhập */

export const users = pgTable(
  "users",
  {
    id: id(),
    username: text("username").notNull().unique(),
    staffCode: text("staff_code").unique(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    role: userRole("role").notNull().default("staff"),
    title: text("title").notNull().default(""),
    active: boolean("active").notNull().default(true),
    failedAttempts: smallint("failed_attempts").notNull().default(0),
    lockedUntil: at("locked_until"),
    createdAt: createdAt(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [check("users_username_lower", sql`${t.username} = lower(${t.username})`)],
);

export const userPermissions = pgTable(
  "user_permissions",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    permission: permission("permission").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.permission] })],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: serialId(),
    userId: uuid("user_id").references(() => users.id),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    detail: jsonb("detail"),
    ip: inet("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_log_target").on(t.targetId, t.createdAt)],
);

// Mỗi bản cập nhật đã gửi, mỗi người một dòng. Nội dung bản nằm ở src/lib/releases.
export const releaseNotices = pgTable(
  "release_notices",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    releaseId: text("release_id").notNull(),
    readAt: at("read_at"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.releaseId] })],
);

/* Ngân hàng, mã giới thiệu, trường */

export const banks = pgTable("banks", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  // Ví điện tử (ShopeePay) không nhận chuyển khoản: quà 20.000 đồng của ví chuyển vào một ngân hàng Đạt khác (chốt 2026-12-04).
  kind: bankKind("kind").notNull().default("bank"),
  // Quà đi theo ngân hàng (chốt 2026-12-16): ngân hàng dùng gift_amount, ví dùng gift_coins.
  giftAmount: integer("gift_amount").notNull().default(30000),
  giftCoins: integer("gift_coins").notNull().default(80000),
  // Hướng dẫn CKEditor cũ: từ 2026-12-08 không màn nào đọc hay ghi, giữ cột để không mất dữ liệu.
  guide: jsonb("guide").notNull().default([]),
  // Từ 2026-12-08 chép sang bank_guides, không màn nào đọc; giữ cột để bản lùi vẫn chạy.
  guideSteps: jsonb("guide_steps"),
  sortOrder: smallint("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  logoKey: text("logo_key"),
  hotline: text("hotline"),
  overview: text("overview"),
  website: text("website"),
  appName: text("app_name"),
  foundedYear: smallint("founded_year"),
  headquarters: text("headquarters"),
});

// Một ngân hàng có nhiều hướng dẫn 4 bước, mỗi mã giới thiệu chọn một (chốt 2026-12-08).
export const bankGuides = pgTable(
  "bank_guides",
  {
    id: id(),
    bankId: uuid("bank_id")
      .notNull()
      .references(() => banks.id),
    name: text("name").notNull(),
    // null thì web học sinh hiện 4 bước với nội dung trống.
    steps: jsonb("steps"),
    sortOrder: smallint("sort_order").notNull().default(0),
    removedAt: at("removed_at"),
  },
  (t) => [index("bank_guides_bank").on(t.bankId)],
);

export const userManagedBanks = pgTable(
  "user_managed_banks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bankId: uuid("bank_id")
      .notNull()
      .references(() => banks.id),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.bankId] }),
    index("user_managed_banks_bank").on(t.bankId),
  ],
);

export const bankPhotoSlots = pgTable(
  "bank_photo_slots",
  {
    id: id(),
    bankId: uuid("bank_id")
      .notNull()
      .references(() => banks.id),
    guideId: uuid("guide_id")
      .notNull()
      .references(() => bankGuides.id),
    name: text("name").notNull(),
    sampleKey: text("sample_key"),
    checkName: boolean("check_name").notNull().default(false),
    checkCode: boolean("check_code").notNull().default(false),
    sortOrder: smallint("sort_order").notNull().default(0),
    removedAt: at("removed_at"),
  },
  (t) => [
    index("bank_photo_slots_bank").on(t.bankId),
    index("bank_photo_slots_guide").on(t.guideId),
  ],
);

// Bộ câu nhắc quỹ ở hộp Hoàn thành của web học sinh; mỗi trường chọn một bộ (chốt 2026-12-29).
export const bankDoneTexts = pgTable(
  "bank_done_texts",
  {
    id: id(),
    name: text("name").notNull(),
    invite: text("invite").notNull(),
    giftLine: text("gift_line").notNull(),
    thanks: text("thanks").notNull(),
    rewardLine: text("reward_line").notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("bank_done_texts_name").on(sql`lower(${t.name})`)],
);

export const schools = pgTable("schools", {
  id: id(),
  name: text("name").notNull(),
  // Mặc định 0407: mọi trường tạo trước khi có cột này là THPT (chốt 2026-12-22).
  insuredGroup: insuredGroup("insured_group").notNull().default("0407"),
  wardCode: text("ward_code")
    .notNull()
    .references(() => wards.code),
  contactName: text("contact_name").notNull(),
  contactPhone: text("contact_phone").notNull(),
  // Để trống được: migration chỉ thêm cột, script db:seed-bank-done-texts gán bộ Quỹ khuyến học cho trường đã có.
  bankDoneTextId: uuid("bank_done_text_id").references(() => bankDoneTexts.id),
  active: boolean("active").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
});

export const schoolClasses = pgTable(
  "school_classes",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    name: text("name").notNull(),
    active: boolean("active").notNull().default(true),
    source: classSource("source").notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    // 10a1 và 10A1 là một lớp.
    uniqueIndex("school_classes_school_name").on(t.schoolId, sql`lower(${t.name})`),
    // Khoá ngoại (class_id, school_id) của customers trỏ vào chỉ mục này: lớp của hồ sơ luôn thuộc trường của hồ sơ.
    uniqueIndex("school_classes_id_school").on(t.id, t.schoolId),
  ],
);

export const referralCodes = pgTable(
  "referral_codes",
  {
    id: id(),
    bankId: uuid("bank_id")
      .notNull()
      .references(() => banks.id),
    guideId: uuid("guide_id")
      .notNull()
      .references(() => bankGuides.id),
    displayName: text("display_name").notNull(),
    code: text("code"),
    // Chỉ VPBank, VPBank NEO có; xem hasDaoSale.
    daoSale: text("dao_sale"),
    qrKey: text("qr_key"),
    openUrl: text("open_url"),
    monthlyQuota: integer("monthly_quota").notNull(),
    priority: smallint("priority").notNull().default(0),
    // bank: ngân hàng tự chuyển quà vào tài khoản vừa mở, học sinh không khai số tài khoản (chốt 2026-12-08).
    giftPayer: giftPayer("gift_payer").notNull().default("company"),
    // Từ 2026-12-16 số tiền đi theo ngân hàng, không màn nào đọc; giữ cột để bản lùi vẫn chạy.
    giftAmount: integer("gift_amount").notNull().default(30000),
    active: boolean("active").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("referral_codes_bank_display_name").on(t.bankId, t.displayName),
    check("referral_codes_monthly_quota_positive", sql`${t.monthlyQuota} > 0`),
    check("referral_codes_code_or_qr", sql`${t.code} is not null or ${t.qrKey} is not null`),
    check("referral_codes_gift_amount_range", sql`${t.giftAmount} between 10000 and 50000`),
  ],
);

export const referralCodeMonths = pgTable(
  "referral_code_months",
  {
    referralCodeId: uuid("referral_code_id")
      .notNull()
      .references(() => referralCodes.id),
    yearMonth: text("year_month").notNull(),
    quota: integer("quota").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.referralCodeId, t.yearMonth] }),
    check("referral_code_months_year_month_format", sql`${t.yearMonth} ~ '^[0-9]{4}-[0-9]{2}$'`),
    check("referral_code_months_quota_positive", sql`${t.quota} > 0`),
  ],
);

export const referralCodeSchools = pgTable(
  "referral_code_schools",
  {
    referralCodeId: uuid("referral_code_id")
      .notNull()
      .references(() => referralCodes.id),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
  },
  (t) => [
    primaryKey({ columns: [t.referralCodeId, t.schoolId] }),
    index("referral_code_schools_school").on(t.schoolId),
  ],
);

/* Học sinh */

export const customers = pgTable(
  "customers",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    fullName: text("full_name").notNull(),
    nameSearch: text("name_search").notNull(),
    className: text("class_name").notNull(),
    // Trống khi Đơn vị để trống; class_name vẫn giữ tên lớp để tin Zalo, đơn bảo hiểm, Excel đọc như cũ.
    classId: uuid("class_id"),
    phone: text("phone").notNull(),
    // Chỉ học sinh dưới 18 tuổi lúc khai mới có (chốt 2026-12-10).
    parentPhone: text("parent_phone"),
    // Học sinh không khai địa chỉ ở B1; nhân viên nhập lúc tặng bảo hiểm.
    address: text("address").notNull().default(""),
    dob: date("dob"),
    // Ghi chú nội bộ của cả hồ sơ, học sinh không thấy; ghi chú của từng ngân hàng ở customer_banks.note.
    note: text("note").notNull().default(""),
    status: customerStatus("status").notNull().default("new"),
    // Cột cũ, phiên đăng nhập nằm ở customer_sessions từ migration 0024; giữ để container cũ lùi được, lượt deploy sau mới xoá.
    tokenHash: text("token_hash").unique(),
    submittedAt: at("submitted_at"),
    firstPassedAt: at("first_passed_at"),
    createdIp: inet("created_ip"),
    consentAt: at("consent_at"),
    consentVersion: text("consent_version"),
    lastSeenAt: at("last_seen_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("customers_school_created").on(t.schoolId, t.createdAt.desc()),
    index("customers_class").on(t.classId),
    foreignKey({
      name: "customers_class_school_fk",
      columns: [t.classId, t.schoolId],
      foreignColumns: [schoolClasses.id, schoolClasses.schoolId],
    }),
    index("customers_phone").on(t.phone),
    index("customers_name_search_trgm").using("gin", t.nameSearch.op("gin_trgm_ops")),
    check("customers_phone_format", sql`${t.phone} ~ '^0[0-9]{9}$'`),
    check(
      "customers_parent_phone_format",
      sql`${t.parentPhone} is null or ${t.parentPhone} ~ '^0[0-9]{9}$'`,
    ),
  ],
);

// Mỗi hồ sơ chỉ một phiên đăng nhập còn hiệu lực: mở phiên mới thì phiên cũ bị đăng xuất.
export const customerSessions = pgTable(
  "customer_sessions",
  {
    id: id(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    // null: học sinh tự khai ở bước 1; có giá trị: nhân viên đã tạo link đăng nhập.
    createdBy: uuid("created_by").references(() => users.id),
    lastSeenAt: at("last_seen_at"),
    revokedAt: at("revoked_at"),
    revokedBy: uuid("revoked_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("customer_sessions_one_active")
      .on(t.customerId)
      .where(sql`${t.revokedAt} is null`),
  ],
);

export const customerLoginLinks = pgTable(
  "customer_login_links",
  {
    id: id(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    expiresAt: at("expires_at").notNull(),
    usedAt: at("used_at"),
    createdAt: createdAt(),
  },
  (t) => [index("customer_login_links_customer").on(t.customerId)],
);

export const customerBanks = pgTable(
  "customer_banks",
  {
    id: id(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    bankId: uuid("bank_id")
      .notNull()
      .references(() => banks.id),
    slot: smallint("slot").notNull(),
    referralCodeId: uuid("referral_code_id")
      .notNull()
      .references(() => referralCodes.id),
    referralCode: text("referral_code").notNull().default(""),
    // Chép lúc chia mã như referral_code: sửa Mã DAO SALE của mã thì ảnh đã chụp vẫn so với số học sinh đã nhập.
    daoSale: text("dao_sale").notNull().default(""),
    // Hướng dẫn của mã lúc chia mã: mã đổi hướng dẫn thì dòng đã có ảnh giữ bộ khung ảnh cũ.
    guideId: uuid("guide_id")
      .notNull()
      .references(() => bankGuides.id),
    yearMonth: text("year_month").notNull(),
    status: customerBankStatus("status").notNull().default("selected"),
    // Chọn từ màn Kết quả sau khi đã gửi kiểm tra: web mở dòng này trong hộp Mở thêm ngân hàng, không về thanh 3 bước.
    added: boolean("added").notNull().default(false),
    // Bước 1 của hướng dẫn (chốt 2026-12-24): chưa xem hết video thì màn video tự mở, chưa bấm Mở link QR thì bước Gửi ảnh khoá.
    videoWatchedAt: at("video_watched_at"),
    linkOpenedAt: at("link_opened_at"),
    // Hướng dẫn chọn Hiện, bắt buộc sao chép (chốt 2026-12-25): học sinh bấm sao chép đủ các mã thì bước Gửi ảnh mới mở.
    referralCodeCopiedAt: at("referral_code_copied_at"),
    daoSaleCopiedAt: at("dao_sale_copied_at"),
    submittedAt: at("submitted_at"),
    reviewedAt: at("reviewed_at"),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    note: text("note").notNull().default(""),
    // Học sinh đọc được trên web, khác note là ghi chú nội bộ.
    failReason: text("fail_reason").notNull().default(""),
    // Mã Ngân hàng tự chuyển: nhân viên tra trang của đối tác rồi đánh dấu ngân hàng đã chuyển quà.
    giftPaidAt: at("gift_paid_at"),
    giftPaidBy: uuid("gift_paid_by").references(() => users.id),
  },
  (t) => [
    uniqueIndex("customer_banks_customer_bank").on(t.customerId, t.bankId),
    uniqueIndex("customer_banks_customer_slot").on(t.customerId, t.slot),
    index("customer_banks_queue").on(t.bankId, t.status, t.submittedAt),
    index("customer_banks_code_month").on(t.referralCodeId, t.yearMonth),
    check("customer_banks_slot_range", sql`${t.slot} >= 1`),
    check("customer_banks_year_month_format", sql`${t.yearMonth} ~ '^[0-9]{4}-[0-9]{2}$'`),
  ],
);

export const proofPhotos = pgTable(
  "proof_photos",
  {
    id: id(),
    // Quay lại từ B3 xoá dòng ngân hàng, ảnh của dòng đó đi theo.
    customerBankId: uuid("customer_bank_id")
      .notNull()
      .references(() => customerBanks.id, { onDelete: "cascade" }),
    slotId: uuid("slot_id")
      .notNull()
      .references(() => bankPhotoSlots.id),
    s3Key: text("s3_key").notNull().unique(),
    sizeBytes: integer("size_bytes"),
    uploadedBy: uuid("uploaded_by").references(() => users.id),
    replacedAt: at("replaced_at"),
    createdAt: createdAt(),
  },
  (t) => [
    // Chỉ mục riêng phần trên không dùng được cho cascade khi xoá dòng ngân hàng.
    index("proof_photos_customer_bank").on(t.customerBankId),
    uniqueIndex("proof_photos_one_per_slot")
      .on(t.customerBankId, t.slotId)
      .where(sql`${t.replacedAt} is null`),
  ],
);

/* Hậu kiểm, voucher, tin Zalo */

export const reviewEvents = pgTable(
  "review_events",
  {
    id: serialId(),
    customerBankId: uuid("customer_bank_id")
      .notNull()
      .references(() => customerBanks.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    result: reviewResult("result").notNull(),
    previousResult: reviewResult("previous_result"),
    createdAt: createdAt(),
  },
  (t) => [index("review_events_customer_bank").on(t.customerBankId)],
);

export const photoChecks = pgTable(
  "photo_checks",
  {
    id: id(),
    customerBankId: uuid("customer_bank_id")
      .notNull()
      .references(() => customerBanks.id, { onDelete: "cascade" }),
    status: photoCheckStatus("status").notNull().default("pending"),
    result: jsonb("result"),
    passed: smallint("passed").notNull().default(0),
    total: smallint("total").notNull().default(0),
    error: text("error").notNull().default(""),
    createdAt: createdAt(),
    checkedAt: at("checked_at"),
    // Lúc worker nhận lượt; worker khác bỏ qua lượt đang được giữ, worker chết giữa chừng thì quá hạn giữ là lấy lại được.
    claimedAt: at("claimed_at"),
    // Số lần worker nhận lượt: worker chết giữa chừng (hết RAM với ảnh HEIC lớn) thì lượt không được nhận lại mãi.
    claims: smallint("claims").notNull().default(0),
  },
  (t) => [
    index("photo_checks_queue")
      .on(t.createdAt)
      .where(sql`${t.status} = 'pending'`),
    index("photo_checks_latest").on(t.customerBankId, t.createdAt.desc()),
    uniqueIndex("photo_checks_one_pending")
      .on(t.customerBankId)
      .where(sql`${t.status} = 'pending'`),
  ],
);

// Code không đọc bảng này từ migration 0018. Bảng ở lại để container cũ chạy được khi deploy.sh tự lùi; lượt deploy sau mới xoá.
export const smsMessages = pgTable(
  "sms_messages",
  {
    id: id(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    toPhone: text("to_phone").notNull(),
    body: text("body").notNull(),
    status: smsStatus("status").notNull().default("queued"),
    attempts: smallint("attempts").notNull().default(0),
    providerMessageId: text("provider_message_id"),
    error: text("error").notNull().default(""),
    sentAt: at("sent_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("sms_messages_customer_kind").on(t.customerId, t.kind),
    index("sms_messages_queue").on(t.status, t.createdAt),
    check("sms_messages_attempts_range", sql`${t.attempts} between 0 and 3`),
    check("sms_messages_kind", sql`${t.kind} in ('voucher')`),
  ],
);

export const zaloMessages = pgTable(
  "zalo_messages",
  {
    id: id(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    kind: text("kind").notNull(),
    toPhone: text("to_phone").notNull(),
    status: zaloStatus("status").notNull().default("queued"),
    attempts: smallint("attempts").notNull().default(0),
    providerMessageId: text("provider_message_id"),
    error: text("error").notNull().default(""),
    triedAt: at("tried_at"),
    sentAt: at("sent_at"),
    createdAt: createdAt(),
    // Mỗi lần gửi mã voucher một dòng (chốt 2026-12-14). Null: tin xếp trước đó, khi mỗi học sinh chỉ có một mã.
    voucherId: uuid("voucher_id").references(() => vouchers.id),
  },
  (t) => [
    // Hai tab cùng bấm Gửi mã voucher thì chỉ một tin Đang gửi.
    uniqueIndex("zalo_messages_voucher_queued")
      .on(t.voucherId)
      .where(sql`${t.status} = 'queued'`),
    index("zalo_messages_voucher").on(t.voucherId, t.createdAt),
    index("zalo_messages_customer").on(t.customerId),
    index("zalo_messages_queue").on(t.status, t.createdAt),
    check("zalo_messages_attempts_range", sql`${t.attempts} between 0 and 3`),
    check("zalo_messages_kind", sql`${t.kind} in ('voucher')`),
  ],
);

// Zalo đổi refresh token sau mỗi lượt làm mới, nên token phải nằm trong DB, không nằm trong .env. Bảng chỉ có một dòng.
export const zaloTokens = pgTable(
  "zalo_tokens",
  {
    id: smallint("id").primaryKey().default(1),
    accessToken: text("access_token").notNull(),
    refreshToken: text("refresh_token").notNull(),
    expiresAt: at("expires_at").notNull(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [check("zalo_tokens_single_row", sql`${t.id} = 1`)],
);

// Từ 2026-12-10 mỗi ngân hàng Đạt từ thứ 2 một mã. customer_bank_id null: mã cấp trước đó; hồ sơ đã có mã thì không xoá được ngân hàng Đạt.
export const vouchers = pgTable(
  "vouchers",
  {
    id: id(),
    code: text("code").notNull().unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    customerBankId: uuid("customer_bank_id").references(() => customerBanks.id, {
      onDelete: "set null",
    }),
    issuedAt: at("issued_at").notNull().defaultNow(),
  },
  (t) => [
    index("vouchers_customer").on(t.customerId),
    uniqueIndex("vouchers_customer_bank").on(t.customerBankId),
  ],
);

/* Bảo hiểm PVI tặng học sinh */

export const insuranceOrders = pgTable(
  "insurance_orders",
  {
    id: id(),
    code: text("code").notNull().unique(),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => vouchers.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    product: insuranceProduct("product").notNull(),
    // Chép phí và hồ sơ lúc tạo: đổi phí hay sửa hồ sơ sau đó không viết lại đơn đã gửi PVI.
    fee: integer("fee").notNull(),
    sumInsured: integer("sum_insured").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    status: insuranceOrderStatus("status").notNull().default("queued"),
    fullName: text("full_name").notNull(),
    className: text("class_name").notNull(),
    schoolName: text("school_name").notNull(),
    insuredGroup: insuredGroup("insured_group").notNull().default("0407"),
    phone: text("phone").notNull(),
    address: text("address").notNull().default(""),
    dob: date("dob"),
    gender: gender("gender"),
    // Trống: học sinh đủ 18 tuổi tự đứng tên mua bảo hiểm.
    parentName: text("parent_name").notNull().default(""),
    // CCCD của học sinh.
    idNumber: text("id_number").notNull().default(""),
    licensePlate: text("license_plate").notNull().default(""),
    vehicleType: text("vehicle_type").notNull().default(""),
    chassisNumber: text("chassis_number").notNull().default(""),
    engineNumber: text("engine_number").notNull().default(""),
    householdSize: smallint("household_size").notNull().default(0),
    policyNumber: text("policy_number").notNull().default(""),
    // Số in trên giấy của đơn điện, khác policy_number; đơn xe máy in serial_number.
    policyGcn: text("policy_gcn").notNull().default(""),
    serialNumber: text("serial_number").notNull().default(""),
    certificateKey: text("certificate_key"),
    // Khác null: PVI đã nhận hoặc có thể đã nhận đơn, nên không sửa được dữ liệu của đơn nữa.
    pviSentAt: at("pvi_sent_at"),
    pviAttempts: smallint("pvi_attempts").notNull().default(0),
    certificateAttempts: integer("certificate_attempts").notNull().default(0),
    certificateCheckedAt: at("certificate_checked_at"),
    // Null: học sinh tự lấy bảo hiểm ở web học sinh bằng mã voucher nhận qua Zalo.
    createdBy: uuid("created_by").references(() => users.id),
    handledBy: uuid("handled_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // Một mã voucher một đơn còn hiệu lực; huỷ đơn rồi mới tạo đơn khác.
    uniqueIndex("insurance_orders_one_per_voucher")
      .on(t.voucherId)
      .where(sql`${t.status} <> 'cancelled'`),
    index("insurance_orders_customer").on(t.customerId),
    index("insurance_orders_status").on(t.status, t.createdAt),
    index("insurance_orders_newest").on(t.createdAt, t.id),
    check("insurance_orders_dates", sql`${t.endDate} > ${t.startDate}`),
  ],
);

// Lấy số lớn nhất từ bảng đơn thì xoá hồ sơ có đơn mới nhất là số đó bị cấp lần hai.
export const insuranceOrderCounters = pgTable("insurance_order_counters", {
  month: text("month").primaryKey(),
  last: integer("last").notNull(),
});

export const insuranceOrderEvents = pgTable(
  "insurance_order_events",
  {
    id: serialId(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => insuranceOrders.id, { onDelete: "cascade" }),
    fromStatus: insuranceOrderStatus("from_status"),
    toStatus: insuranceOrderStatus("to_status").notNull(),
    // null: worker tự chuyển.
    userId: uuid("user_id").references(() => users.id),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("insurance_order_events_order").on(t.orderId, t.createdAt)],
);

/* Hệ thống */

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

export const hostMetrics = pgTable(
  "host_metrics",
  {
    id: serialId(),
    at: at("at").notNull().defaultNow(),
    cpuPercent: numeric("cpu_percent", { precision: 5, scale: 2 }).notNull(),
    ramUsed: bigint("ram_used", { mode: "number" }).notNull(),
    ramTotal: bigint("ram_total", { mode: "number" }).notNull(),
    diskUsed: bigint("disk_used", { mode: "number" }).notNull(),
    diskTotal: bigint("disk_total", { mode: "number" }).notNull(),
    s3Bytes: bigint("s3_bytes", { mode: "number" }),
    s3Objects: bigint("s3_objects", { mode: "number" }),
    s3At: at("s3_at"),
  },
  (t) => [index("host_metrics_at").on(t.at.desc())],
);

/* Quà 20.000 đồng từ ngân hàng thứ hai: học sinh khai tài khoản nhận, nhân viên đánh dấu đã chuyển */

export const giftClaims = pgTable(
  "gift_claims",
  {
    id: id(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    bankId: uuid("bank_id")
      .notNull()
      .references(() => banks.id),
    // Quà của ví chuyển vào ngân hàng học sinh chọn; null ở dòng khai trước 2026-12-04 là chuyển vào chính bank_id.
    receiveBankId: uuid("receive_bank_id").references(() => banks.id),
    accountNumber: text("account_number").notNull(),
    accountName: text("account_name").notNull(),
    createdAt: createdAt(),
    paidAt: at("paid_at"),
    paidBy: uuid("paid_by").references(() => users.id),
  },
  (t) => [
    uniqueIndex("gift_claims_customer_bank").on(t.customerId, t.bankId),
    check("gift_claims_account_number_format", sql`${t.accountNumber} ~ '^[0-9]{6,20}$'`),
  ],
);

/* Thông báo cho nhân viên, chép mgst-app */

export const notificationKind = pgEnum("notification_kind", [
  "order_manual",
  "pvi_call_failed",
  "certificate_overdue",
  "worker_down",
  "zalo_failed",
]);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    // Rỗng: dòng chỉ để đọc, bấm không mở trang nào.
    url: text("url").notNull().default(""),
    readAt: at("read_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_user").on(t.userId, t.createdAt.desc()),
    // Chuông đếm chưa đọc mỗi phút trên mọi trang: chỉ mục một phần nhỏ dần khi người dùng đọc.
    index("notifications_unread")
      .on(t.userId)
      .where(sql`${t.readAt} is null`),
  ],
);

// Chỉ lưu loại người dùng đã đụng vào; không có dòng là bật, thêm loại mới thì mọi người nhận ngay.
export const notificationPrefs = pgTable(
  "notification_prefs",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    enabled: boolean("enabled").notNull(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent").notNull().default(""),
    createdAt: createdAt(),
    lastSeenAt: at("last_seen_at"),
  },
  (t) => [
    uniqueIndex("push_subscriptions_endpoint").on(t.endpoint),
    index("push_subscriptions_user").on(t.userId),
  ],
);

// Mốc cảnh báo của ops-watch đã gửi, để vòng 60 giây sau không gửi lại cùng sự việc.
export const opsAlerts = pgTable("ops_alerts", {
  key: text("key").primaryKey(),
  at: at("at").notNull().defaultNow(),
});
