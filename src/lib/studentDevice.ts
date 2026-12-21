import type { CustomerBankStatus, CustomerStatus } from "./studentState";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = {
  profiles: "mgi.profiles",
  schoolId: "mgi.schoolId",
  // Khoá riêng, không gộp vào mgi.schoolId: migrateLegacy đọc khoá trường theo dạng cũ.
  classId: "mgi.classId",
  supportHintClosed: "mgi.supportHintClosed",
  thanksSeen: "mgi.thanksSeen",
  tab: "mgi.tab",
} as const;
// Bản web trước khi có nhiều hồ sơ: máy giữ một hồ sơ trong các khoá này.
const LEGACY = { customerId: "mgi.customerId", token: "mgi.token", cookie: "mgi.cookie" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const MAX_PROFILES = 80;

// Nhiều hồ sơ trên một máy chưa mở cho học sinh (chốt 2026-12-06): tắt hộp hồ sơ, QR trường khác không mở hồ sơ mới khi máy đã có hồ sơ.
export const MULTI_PROFILE = false;

export const isSchoolId = (v: string | null | undefined): v is string =>
  typeof v === "string" && UUID.test(v);

// Hồ sơ mở gần nhất đứng đầu.
export type DeviceProfile = { id: string; schoolId: string; token: string };

export type ProfileStage = "choose" | "open" | "pending" | "passed" | "failed";

export const STAGE_LABEL: Record<ProfileStage, string> = {
  choose: "Chọn ngân hàng",
  open: "Mở tài khoản",
  pending: "Chờ kiểm tra",
  passed: "Đạt",
  failed: "Không đạt",
};

// Dòng của hộp "Hồ sơ trên máy này": máy chủ trả cho các token còn phiên đăng nhập.
export type DeviceSummary = {
  id: string;
  token: string;
  fullName: string;
  className: string;
  school: { id: string; name: string };
  stage: ProfileStage;
};

// Bước như thanh 3 bước của web: ngân hàng chọn ở bước 2 ban đầu mà chưa gửi thì vẫn là Mở tài khoản.
export function profileStage(
  status: CustomerStatus,
  banks: { status: CustomerBankStatus; added: boolean }[],
): ProfileStage {
  if (status === "new") return "choose";
  if (status === "banks_selected" || banks.some((b) => b.status === "selected" && !b.added))
    return "open";
  if (status === "pending_review") return "pending";
  return banks.some((b) => b.status === "passed") ? "passed" : "failed";
}

const isProfile = (v: unknown): v is DeviceProfile =>
  typeof v === "object" &&
  v !== null &&
  "id" in v &&
  "schoolId" in v &&
  "token" in v &&
  isSchoolId(v.id as string) &&
  isSchoolId(v.schoolId as string) &&
  typeof v.token === "string" &&
  TOKEN.test(v.token);

const parse = (raw: string | null): unknown => {
  try {
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
};

export function readProfiles(store: Store): DeviceProfile[] {
  const list = parse(store.getItem(KEY.profiles));
  return Array.isArray(list) ? list.filter(isProfile) : [];
}

export function writeProfiles(store: Store, list: DeviceProfile[]) {
  const unique = list.filter((p, i) => list.findIndex((q) => q.id === p.id) === i);
  store.setItem(KEY.profiles, JSON.stringify(unique.slice(0, MAX_PROFILES)));
}

// Link đăng nhập cấp token mới cho hồ sơ đã có trên máy: token mới thay token cũ, không thêm dòng.
export const upsertProfile = (store: Store, profile: DeviceProfile) =>
  writeProfiles(store, [profile, ...readProfiles(store).filter((p) => p.id !== profile.id)]);

export function touchProfile(store: Store, id: string) {
  const list = readProfiles(store);
  const found = list.find((p) => p.id === id);
  if (found) writeProfiles(store, [found, ...list.filter((p) => p.id !== id)]);
}

export const removeProfile = (store: Store, id: string) =>
  writeProfiles(
    store,
    readProfiles(store).filter((p) => p.id !== id),
  );

// Chạy mỗi lần mở web: máy đang giữ hồ sơ theo khoá cũ thì chuyển vào danh sách. Máy chỉ còn cookie thì máy chủ trả lại token.
export function migrateLegacy(store: Store) {
  const id = store.getItem(LEGACY.customerId);
  const token = store.getItem(LEGACY.token);
  const schoolId = store.getItem(KEY.schoolId);
  if (id && token && isSchoolId(schoolId)) {
    const profile = { id, schoolId, token };
    if (isProfile(profile) && !readProfiles(store).some((p) => p.id === id))
      writeProfiles(store, [...readProfiles(store), profile]);
  }
  store.removeItem(LEGACY.customerId);
  store.removeItem(LEGACY.token);
  store.removeItem(LEGACY.cookie);
}

// Trường của bước 1 khi tab chưa mở hồ sơ nào: mở lại web vẫn vào đúng trường vừa quét QR.
export function readSchool(store: Store): string | null {
  const id = store.getItem(KEY.schoolId);
  return isSchoolId(id) ? id : null;
}

export function readClass(store: Store): string | null {
  const id = store.getItem(KEY.classId);
  return isSchoolId(id) ? id : null;
}

// Lưu trường không kèm lớp thì bỏ lớp đang nhớ: QR trường và hồ sơ đã có không mang lớp cũ sang.
export function saveSchool(store: Store, schoolId: string, classId?: string) {
  store.setItem(KEY.schoolId, schoolId);
  if (classId) store.setItem(KEY.classId, classId);
  else store.removeItem(KEY.classId);
}

export function forgetSchool(store: Store) {
  store.removeItem(KEY.schoolId);
  store.removeItem(KEY.classId);
}

// Mỗi tab giữ hồ sơ đang mở trong sessionStorage: hai tab mở hai hồ sơ thì thao tác ở tab nào ghi vào hồ sơ của tab đó.
// schoolId: tab đang ở bước 1 của hồ sơ mới cho trường này; classId: bước 1 mở từ QR lớp.
export type TabState = { customerId?: string; schoolId?: string; classId?: string };

export function readTab(store: Store): TabState {
  const tab = parse(store.getItem(KEY.tab));
  if (typeof tab !== "object" || tab === null) return {};
  const customerId = "customerId" in tab ? (tab.customerId as string) : undefined;
  const schoolId = "schoolId" in tab ? (tab.schoolId as string) : undefined;
  const classId = "classId" in tab ? (tab.classId as string) : undefined;
  if (isSchoolId(customerId)) return { customerId };
  if (isSchoolId(schoolId)) return isSchoolId(classId) ? { schoolId, classId } : { schoolId };
  return {};
}

export const writeTab = (store: Store, tab: TabState) =>
  store.setItem(KEY.tab, JSON.stringify(tab));

// Lưu id các hồ sơ đã đóng lời cảm ơn: mỗi hồ sơ trên máy thấy lời cảm ơn một lần.
const seenIds = (store: Store) => (store.getItem(KEY.thanksSeen) ?? "").split(",").filter(Boolean);

export const thanksSeen = (store: Store, customerId: string) => seenIds(store).includes(customerId);

export const markThanksSeen = (store: Store, customerId: string) =>
  store.setItem(
    KEY.thanksSeen,
    [customerId, ...seenIds(store).filter((id) => id !== customerId)]
      .slice(0, MAX_PROFILES)
      .join(","),
  );

// Học sinh bấm × ở lời nhắc cạnh nút Zalo thì máy đó không hiện lời nhắc nữa (chốt 2026-12-14).
export const supportHintClosed = (store: Store) => store.getItem(KEY.supportHintClosed) === "1";

export const closeSupportHint = (store: Store) => store.setItem(KEY.supportHintClosed, "1");

// Link của QR trường (/t/) hay QR lớp (/c/).
export type StudentLink = { kind: "school" | "class"; id: string };

const QR_LINK =
  /\/([tc])\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i;

// Bỏ qua tên miền trong QR: QR in sẵn cho tên miền thật vẫn mở được ở máy thử.
export function linkInQr(text: string): StudentLink | null {
  const m = QR_LINK.exec(text);
  if (!m) return null;
  return { kind: m[1].toLowerCase() === "c" ? "class" : "school", id: m[2].toLowerCase() };
}

// Zalo gắn chữ Zalo vào user agent, như InAppBrowserGate của mgst-app; Messenger gắn FBAN/MessengerForiOS (iPhone), FB_IAB/Orca-Android (Android).
export const inChatAppBrowser = (userAgent: string) =>
  /zalo|FBAN\/Messenger|FB_IAB\/(?:Orca|MESSENGER)/i.test(userAgent);
