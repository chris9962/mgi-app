"use client";

import { QrCode, TriangleAlert } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { clsx } from "clsx";
import Image from "next/image";
import { Button } from "@/components/ui/Button";
import { justDone } from "@/lib/bankDone";
import { BRAND_SHORT } from "@/lib/brand";
import type { CustomerSelfEditInput } from "@/lib/customerForm";
import {
  MULTI_PROFILE,
  forgetSchool,
  inChatAppBrowser,
  isSchoolId,
  migrateLegacy,
  readClass,
  readProfiles,
  readSchool,
  readTab,
  removeProfile,
  saveSchool,
  touchProfile,
  upsertProfile,
  writeProfiles,
  writeTab,
  type DeviceSummary,
  type StudentLink,
} from "@/lib/studentDevice";
import { studentApi, zaloUrlOf } from "@/lib/studentApi";
import type { PublicSchool, StudentState } from "@/lib/studentState";
import {
  AppHead,
  Bottom,
  EndBlock,
  HeadSlotContext,
  StepNavContext,
  Steps,
  UploadContext,
} from "./parts";
import { BankDoneDialog } from "./BankDoneDialog";
import { BanksFull, ChooseBanks } from "./ChooseBanks";
import { ConsentAgainDialog } from "./Consent";
import { DuplicateProfile, type InfoDraft } from "./DuplicateProfile";
import { GiftDialog } from "./GiftDialog";
import { InfoForm } from "./InfoForm";
import { OpenAccount } from "./OpenAccount";
import { OpenInBrowser } from "./OpenInBrowser";
import { ProfileHead, ProfileSheet } from "./Profiles";
import { Result, logoOf } from "./Result";
import { QrScanner } from "./QrScanner";
import { ZaloButton } from "./ZaloButton";

type Screen =
  | { kind: "loading" }
  // link: link trường hay lớp của QR chưa kiểm xong; login: mã link đăng nhập chưa mở xong. Thử lại phải làm lại đúng việc đó.
  | { kind: "error"; message: string; link?: StudentLink; login?: string }
  | { kind: "noSchool" }
  // classClosed: trường còn mở, lớp của QR đã đóng.
  | { kind: "closed"; school: PublicSchool; classClosed?: boolean }
  | { kind: "form"; school: PublicSchool; draft?: InfoDraft }
  // back: Sửa thông tin quay lại form tạo hồ sơ, hay form sửa hồ sơ đang đăng nhập.
  | {
      kind: "duplicate";
      school: PublicSchool;
      draft: InfoDraft;
      zaloUrl: string;
      back: "form" | "edit";
    }
  | { kind: "linkExpired"; zaloUrl: string }
  | { kind: "openInBrowser"; url: string }
  | { kind: "edit"; school: PublicSchool; info: CustomerSelfEditInput }
  | { kind: "profile"; state: StudentState; notice?: string };

const NETWORK = "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.";
// Như màn đăng nhập của mgst-app: máy chủ có trả lời mà lỗi (502 lúc khởi động lại, 500, 429) thì không bảo học sinh kiểm tra mạng.
const LATER = "Thử lại sau ít phút.";
const loadFailed = (status: number, link?: StudentLink, login?: string): Screen => ({
  kind: "error",
  message: status === 0 ? NETWORK : LATER,
  link,
  login,
});

const PROFILE_STEP = { new: 2, banks_selected: 3, pending_review: 4, reviewed: 4 };
// Ngân hàng chọn ở bước 2 ban đầu mà chưa gửi thì vẫn ở bước 3 dù đã gửi ngân hàng khác.
// Tới màn Kết quả rồi thì không còn thanh 3 bước: ngân hàng mở thêm làm trong hộp (chốt 2026-12-04).
const inFirstRound = (state: StudentState) =>
  state.banks.some((b) => b.status === "selected" && !b.added);
const stepOf = (s: Screen) =>
  s.kind === "form" || s.kind === "edit"
    ? 1
    : s.kind === "profile"
      ? inFirstRound(s.state)
        ? 3
        : PROFILE_STEP[s.state.customer.status]
      : 0;

async function fetchPublic(path: string): Promise<PublicSchool | null | { failed: number }> {
  const r = await studentApi<PublicSchool>("GET", path, undefined, { as: false });
  if (r.ok) return r.data;
  return r.status === 404 ? null : { failed: r.status };
}
const fetchSchool = (id: string) => fetchPublic(`/api/schools/${id}`);
// QR lớp trả trường như QR trường, kèm lớp.
const fetchClass = (id: string) => fetchPublic(`/api/classes/${id}`);
const fetchLink = (link: StudentLink) =>
  link.kind === "class" ? fetchClass(link.id) : fetchSchool(link.id);

// Máy chủ gộp token của localStorage với cookie: Safari xoá localStorage sau 7 ngày không mở web, cookie thì còn.
async function syncDevice(): Promise<DeviceSummary[] | { failed: number }> {
  const tokens = readProfiles(localStorage).map((p) => p.token);
  const r = await studentApi<{ profiles: DeviceSummary[] }>(
    "GET",
    "/api/customers/device",
    undefined,
    { as: false, headers: tokens.length ? { "X-Student-Tokens": tokens.join(".") } : {} },
  );
  if (!r.ok) return { failed: r.status };
  writeProfiles(
    localStorage,
    r.data.profiles.map((p) => ({ id: p.id, schoolId: p.school.id, token: p.token })),
  );
  return r.data.profiles;
}

// current: hồ sơ tab đang mở, null khi tab ở bước 1 của hồ sơ mới. pick: hồ sơ của tab vừa bị bỏ khỏi máy, mở hộp chọn hồ sơ.
type Resolved = {
  screen: Screen;
  profiles: DeviceSummary[];
  current: string | null;
  pick?: boolean;
};

async function resolveScreen({
  link,
  login,
  known,
  dropped = false,
  onSwitch,
}: {
  link?: StudentLink;
  login?: string;
  // null: đọc lại danh sách hồ sơ từ máy chủ.
  known: DeviceSummary[] | null;
  dropped?: boolean;
  // Gọi khi phải tải hồ sơ khác hồ sơ đang hiện.
  onSwitch?: () => void;
}): Promise<Resolved> {
  const done = (screen: Screen, profiles: DeviceSummary[] = known ?? []): Resolved => ({
    screen,
    profiles,
    current: readTab(sessionStorage).customerId ?? null,
  });
  // Trình duyệt trong Zalo, Messenger không chung dữ liệu với Chrome, Safari: hồ sơ làm ở đó chỉ mở lại được trong app đó, link đăng nhập mở ở đó thì hết lượt.
  if (inChatAppBrowser(navigator.userAgent))
    return done({ kind: "openInBrowser", url: location.href });
  migrateLegacy(localStorage);
  let expired: string | null = null;
  let profiles = known;
  if (login !== undefined) {
    const r = await studentApi<{ id: string; schoolId: string; token: string }>(
      "POST",
      "/api/customers/login",
      { code: login },
      { as: false },
    );
    const used = !r.ok && (r.status === 410 || r.status === 400);
    if (!r.ok && !used) return done(loadFailed(r.status, undefined, login));
    // Cắt URL về / như link QR: tải lại trang không mở lại link đã dùng.
    history.replaceState(null, "", "/");
    if (r.ok) {
      upsertProfile(localStorage, {
        id: r.data.id,
        schoolId: r.data.schoolId,
        token: r.data.token,
      });
      writeTab(sessionStorage, { customerId: r.data.id });
    } else expired = zaloUrlOf(r.data);
    profiles = null;
  }
  if (!profiles) {
    const synced = await syncDevice();
    if (!Array.isArray(synced)) return done(loadFailed(synced.failed, link));
    profiles = synced;
  }
  if (expired !== null) return done({ kind: "linkExpired", zaloUrl: expired }, profiles);
  let tab = readTab(sessionStorage);
  const listed = (id?: string) => profiles.find((p) => p.id === id);
  if (tab.customerId && !listed(tab.customerId)) {
    tab = {};
    dropped = true;
  }
  if (!tab.customerId && !tab.schoolId && profiles.length) tab = { customerId: profiles[0].id };
  if (link !== undefined) {
    const linked = isSchoolId(link.id) ? await fetchLink(link) : null;
    if (linked && "failed" in linked) return done(loadFailed(linked.failed, link), profiles);
    // Cắt URL về / để lần sau mở web là vào đúng hồ sơ và bước đang dở.
    history.replaceState(null, "", "/");
    // Tab chưa mở hồ sơ: QR lớp thay trường và lớp đang nhớ, QR trường bỏ lớp đang nhớ.
    // QR của trường khác: bước 1 của hồ sơ mới, hồ sơ đang mở vẫn ở trên máy. Tắt nhiều hồ sơ thì máy đã có hồ sơ vẫn mở hồ sơ đó.
    const otherSchool = tab.customerId && linked?.id !== listed(tab.customerId)?.school.id;
    if (linked && (!tab.customerId || (MULTI_PROFILE && otherSchool))) {
      tab = linked.schoolClass
        ? { schoolId: linked.id, classId: linked.schoolClass.id }
        : { schoolId: linked.id };
      dropped = false;
    }
  }
  writeTab(sessionStorage, tab);
  if (tab.customerId) {
    const me = await studentApi<StudentState>("GET", "/api/customers/me");
    if (me.ok) {
      saveSchool(localStorage, me.data.school.id);
      return { ...done({ kind: "profile", state: me.data }, profiles), pick: dropped };
    }
    // Câu mặc định "Không lưu được" của studentApi sai nghĩa ở màn tải.
    if (me.status !== 401) return done(loadFailed(me.status), profiles);
    // Nhân viên đăng xuất hồ sơ, hay hồ sơ mở bằng link đăng nhập ở máy khác: bỏ đúng hồ sơ đó.
    const school = listed(tab.customerId)?.school.id;
    if (school) saveSchool(localStorage, school);
    removeProfile(localStorage, tab.customerId);
    writeTab(sessionStorage, {});
    onSwitch?.();
    return resolveScreen({
      known: profiles.filter((p) => p.id !== tab.customerId),
      dropped: true,
      onSwitch,
    });
  }
  const schoolId = tab.schoolId ?? readSchool(localStorage);
  if (!schoolId) return done({ kind: "noSchool" }, profiles);
  const classId = tab.schoolId ? tab.classId : readClass(localStorage);
  let school = classId ? await fetchClass(classId) : null;
  if (school && "failed" in school) return done(loadFailed(school.failed), profiles);
  // Lớp không còn hay không thuộc trường đang nhớ: quên lớp, mở bước 1 theo trường.
  if (!school || school.id !== schoolId) school = await fetchSchool(schoolId);
  if (school && "failed" in school) return done(loadFailed(school.failed), profiles);
  if (!school) {
    forgetSchool(localStorage);
    writeTab(sessionStorage, {});
    return done({ kind: "noSchool" }, profiles);
  }
  const kept = school.schoolClass?.id;
  saveSchool(localStorage, school.id, kept);
  writeTab(sessionStorage, kept ? { schoolId: school.id, classId: kept } : { schoolId: school.id });
  if (!school.active) return done({ kind: "closed", school }, profiles);
  if (school.schoolClass && !school.schoolClass.active)
    return done({ kind: "closed", school, classClosed: true }, profiles);
  return done({ kind: "form", school }, profiles);
}

const ownTab = (customerId: string) => readTab(sessionStorage).customerId === customerId;

// Nằm yên thì thanh bước không có nền để vẫn thấy dải màu của đầu trang; chỉ lúc dính ở mép trên mới có nền.
function watchStuck(el: HTMLElement | null) {
  if (!el) return;
  const observer = new IntersectionObserver(
    ([entry]) => el.toggleAttribute("data-stuck", entry.boundingClientRect.top < 1),
    { rootMargin: "-1px 0px 0px 0px", threshold: 1 },
  );
  observer.observe(el);
  return () => observer.disconnect();
}

export function StudentApp({
  linkId,
  linkKind = "school",
  loginCode,
}: {
  linkId?: string;
  linkKind?: StudentLink["kind"];
  loginCode?: string;
}) {
  const [screen, setScreen] = useState<Screen>({ kind: "loading" });
  const [scanning, setScanning] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const loads = useRef(0);
  // Lùi bước (Quay lại chọn ngân hàng) thì màn mới trượt vào từ bên trái.
  const [back, setBack] = useState(false);
  const lastStep = useRef(0);
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null);
  const [pendingStep, setPendingStep] = useState<1 | 2 | null>(null);
  const backHandle = useRef<((step: 1 | 2) => void) | null>(null);
  // Hộp khai tài khoản nhận quà 20.000 đồng: mở từ nút Nhận quà; quà chỉ có khi ngân hàng Đạt nên không mở sau khi gửi kiểm tra (chốt 2026-12-04).
  const [giftFor, setGiftFor] = useState<GiftTarget | null>(null);
  const [profiles, setProfiles] = useState<DeviceSummary[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  // Đang tải hồ sơ khác: khoá cả trang tới khi màn của hồ sơ mới hiện, bấm trên màn cũ sẽ đi bằng token của hồ sơ mới.
  const [switching, setSwitching] = useState(false);
  // Số ảnh đang tải lên: đổi hồ sơ lúc này thì ảnh mất mà không báo.
  const [uploads, setUploads] = useState(0);
  // Ngân hàng vừa đủ ảnh: máy chủ chuyển Chờ kiểm tra lúc lưu ảnh cuối, web so hai lần tải hồ sơ để mở hộp chúc mừng.
  const [doneBank, setDoneBank] = useState<string | null>(null);
  const shownState = useRef<StudentState | null>(null);

  // Đồng bộ với localStorage, sessionStorage và máy chủ lúc mở web: máy giữ token, tab giữ hồ sơ đang mở, máy chủ giữ hồ sơ.
  useEffect(() => {
    let stale = false;
    const link = linkId === undefined ? undefined : { kind: linkKind, id: linkId };
    resolveScreen({ link, login: loginCode, known: null }).then((r) => {
      if (stale) return;
      lastStep.current = stepOf(r.screen);
      shownState.current = r.screen.kind === "profile" ? r.screen.state : null;
      setProfiles(r.profiles);
      setCurrentId(r.current);
      if (r.pick) setSheet(true);
      setScreen(r.screen);
    });
    return () => {
      stale = true;
    };
  }, [linkId, linkKind, loginCode]);

  // Khoá trên body: đầu trang và hộp mở qua portal nằm ngoài khung màn.
  useEffect(() => {
    if (!switching) return;
    document.body.inert = true;
    return () => {
      document.body.inert = false;
    };
  }, [switching]);

  // Lần tải cũ về muộn (trang hiện lại lúc mạng chậm rồi ảnh vừa nộp xong) không được đè màn của lần tải mới.
  const go = async ({
    link,
    notice,
    login,
    known = profiles,
  }: {
    link?: StudentLink;
    notice?: string;
    login?: string;
    known?: DeviceSummary[] | null;
  } = {}) => {
    const load = ++loads.current;
    const r = await resolveScreen({ link, login, known, onSwitch: () => setSwitching(true) });
    if (load !== loads.current) return;
    const next = r.screen.kind === "profile" ? r.screen.state : null;
    const prev = shownState.current;
    shownState.current = next;
    if (next && prev?.customer.id === next.customer.id) {
      const done = justDone(prev, next);
      if (done) setDoneBank(done);
    } else setDoneBank(null);
    setBack(stepOf(r.screen) < lastStep.current);
    lastStep.current = stepOf(r.screen);
    setPendingStep(null);
    setProfiles(r.profiles);
    setCurrentId(r.current);
    if (r.pick) setSheet(true);
    setScreen(r.screen.kind === "profile" ? { ...r.screen, notice } : r.screen);
    setSwitching(false);
  };

  const switchTo = async (tab: { customerId: string } | { schoolId: string }) => {
    setSheet(false);
    setGiftFor(null);
    setSwitching(true);
    writeTab(sessionStorage, tab);
    await go();
  };

  const openSheet = async () => {
    setSheet(true);
    const synced = await syncDevice();
    if (!Array.isArray(synced)) return;
    setProfiles(synced);
    if (currentId && !synced.some((p) => p.id === currentId)) go({ known: synced });
  };

  const pickProfile = (id: string) => {
    if (id === currentId && screen.kind === "profile") return setSheet(false);
    touchProfile(localStorage, id);
    setProfiles((list) => [...list.filter((p) => p.id === id), ...list.filter((p) => p.id !== id)]);
    switchTo({ customerId: id });
  };

  const shownSchoolId =
    screen.kind === "profile"
      ? screen.state.school.id
      : "school" in screen
        ? screen.school.id
        : (profiles.find((p) => p.id === currentId)?.school.id ?? null);

  const addProfile = () => switchTo({ schoolId: shownSchoolId ?? readSchool(localStorage) ?? "" });

  // Hồ sơ đã bị đăng xuất ở máy chủ (401) thì coi như đã xoá xong.
  const forgetProfile = async (profile: DeviceSummary): Promise<string | null> => {
    const entry = readProfiles(localStorage).find((p) => p.id === profile.id) ?? {
      id: profile.id,
      schoolId: profile.school.id,
      token: profile.token,
    };
    const r = await studentApi("DELETE", "/api/customers/me/session", undefined, { as: entry });
    if (!r.ok && r.status !== 401) return r.message;
    removeProfile(localStorage, profile.id);
    const left = profiles.filter((p) => p.id !== profile.id);
    setProfiles(left);
    if (profile.id !== currentId) return null;
    if (!left.length) setSheet(false);
    setGiftFor(null);
    setSwitching(true);
    writeTab(
      sessionStorage,
      left.length ? { customerId: left[0].id } : { schoolId: profile.school.id },
    );
    await go({ known: left });
    return null;
  };

  // Trả câu lỗi cho màn đang đứng; mở được màn sửa thì trả null.
  const editInfo = async (schoolId: string): Promise<string | null> => {
    const load = ++loads.current;
    const [info, school] = await Promise.all([
      studentApi<CustomerSelfEditInput>("GET", "/api/customers/me/info"),
      fetchSchool(schoolId),
    ]);
    if (load !== loads.current) return null;
    // 401, 409: hồ sơ đã đổi ở máy chủ (đã gửi kiểm tra ở tab khác): tải lại để màn khớp máy chủ.
    if (!info.ok && (info.status === 401 || info.status === 409)) {
      await go();
      return null;
    }
    if (!info.ok) return info.status === 0 ? NETWORK : LATER;
    if (!school || "failed" in school) return school?.failed === 0 ? NETWORK : LATER;
    setBack(true);
    lastStep.current = 1;
    setPendingStep(null);
    setScreen({ kind: "edit", school, info: info.data });
    return null;
  };

  // Học sinh qua app ngân hàng rồi quay lại web: tải lại hồ sơ để có link ảnh mới và trạng thái mới.
  const refresh = useEffectEvent(() => {
    if (document.visibilityState === "visible") go();
  });
  const onProfile = screen.kind === "profile";
  useEffect(() => {
    if (!onProfile) return;
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [onProfile]);

  // Các màn này có trường hay hồ sơ để hiện cạnh logo, kể cả khi máy chưa có hồ sơ nào.
  const ofStudent =
    screen.kind === "closed" ||
    screen.kind === "form" ||
    screen.kind === "duplicate" ||
    screen.kind === "edit" ||
    screen.kind === "profile";
  const step = stepOf(screen);
  const profile = screen.kind === "profile" ? screen.state : null;
  // Trường đóng lúc chưa chọn ngân hàng thì màn chỉ có tiêu đề "Trường đã đóng", không có thanh bước.
  const showSteps = step >= 1 && step <= 3 && (!profile || profile.school.active || step === 3);
  const canBack = profile !== null && profile.school.active;
  const current = profiles.find((p) => p.id === currentId);
  const pickable =
    MULTI_PROFILE &&
    profiles.length > 0 &&
    screen.kind !== "loading" &&
    screen.kind !== "openInBrowser";
  const showWho = pickable || ofStudent;
  const schoolName = "school" in screen ? screen.school.name : profile?.school.name;
  const qrClass = "school" in screen ? screen.school.schoolClass?.name : undefined;
  const who =
    currentId === null
      ? { name: "Hồ sơ mới", sub: [qrClass, schoolName].filter(Boolean).join(" - ") }
      : {
          name: profile?.customer.fullName ?? current?.fullName ?? "",
          sub: [
            profile?.customer.className ?? current?.className,
            schoolName ?? current?.school.name,
          ]
            .filter(Boolean)
            .join(" - "),
        };
  return (
    <HeadSlotContext value={headSlot}>
      <StepNavContext
        value={{ pending: pendingStep, setPending: setPendingStep, handle: backHandle }}
      >
        <header className={clsx("flex items-center gap-2.5 pt-3 pb-2", switching && "opacity-60")}>
          <Image
            src="/brand/logo.png"
            alt=""
            width={36}
            height={36}
            priority
            className="flex-none rounded-full shadow-sm"
          />
          {showWho ? (
            <ProfileHead
              name={who.name}
              sub={who.sub}
              locked={switching || uploads > 0}
              onOpen={pickable ? openSheet : undefined}
            />
          ) : (
            <span className="flex-1 text-[13px] font-semibold tracking-wide text-text-2">
              {BRAND_SHORT}
            </span>
          )}
          <div ref={setHeadSlot} className="flex flex-none empty:hidden" />
        </header>
        {showSteps && (
          <div
            ref={watchStuck}
            data-steps
            className={clsx(
              "sticky top-0 z-20 -mx-4 -mt-2 mb-2 flex h-(--steps-h) flex-col justify-center border-b border-transparent px-4 transition-colors data-stuck:border-line data-stuck:bg-bg",
              switching && "opacity-60",
            )}
          >
            <Steps
              current={step as 1 | 2 | 3}
              pendingStep={pendingStep}
              onBack={canBack ? (target) => backHandle.current?.(target) : undefined}
            />
          </div>
        )}
        {MULTI_PROFILE && (
          <ProfileSheet
            open={sheet}
            profiles={profiles}
            currentId={currentId}
            onClose={() => setSheet(false)}
            onPick={pickProfile}
            onAdd={addProfile}
            onRemove={forgetProfile}
          />
        )}
        {/* Khoá theo hồ sơ và bước: tải lại hồ sơ trong cùng bước (nộp ảnh, quay lại web) không chạy lại chuyển động và không mất state của màn; đổi hồ sơ thì màn dựng lại từ đầu. */}
        <UploadContext value={(busy) => setUploads((n) => Math.max(0, n + (busy ? 1 : -1)))}>
          <div
            key={`${currentId ?? "new"}:${screen.kind}:${step}`}
            data-dir={back ? "back" : undefined}
            aria-busy={switching || undefined}
            className={clsx(
              "flex flex-1 flex-col",
              screen.kind !== "loading" && "anim-step",
              switching && "opacity-60",
            )}
          >
            {body()}
          </div>
        </UploadContext>
      </StepNavContext>
    </HeadSlotContext>
  );

  function body() {
    switch (screen.kind) {
      case "loading":
        return (
          // Trễ 200 ms: mạng nhanh thì không chớp vòng xoay.
          <p
            role="status"
            className="anim-fade flex flex-col items-center gap-3 py-16 text-center text-sm text-text-2 [animation-delay:200ms]"
          >
            <span
              aria-hidden
              className="size-7 animate-spin rounded-full border-[3px] border-line border-t-accent"
            />
            Đang tải
          </p>
        );
      case "error":
        return (
          <>
            <EndBlock
              main
              icon={<TriangleAlert size={26} />}
              title="Không tải được"
              hint={screen.message}
            />
            <Bottom>
              {/* Như ErrorState của mgst-app: aria-disabled thay disabled để tiêu điểm không rời nút giữa lúc chờ. */}
              <Button
                large
                block
                aria-disabled={retrying || undefined}
                onClick={async () => {
                  if (retrying) return;
                  setRetrying(true);
                  await go({ link: screen.link, login: screen.login });
                  setRetrying(false);
                }}
              >
                {retrying ? "Đang thử lại" : "Thử lại"}
              </Button>
            </Bottom>
          </>
        );
      case "noSchool":
        return (
          <>
            <EndBlock
              main
              icon={<QrCode size={26} />}
              title="Chưa có trường"
              hint="Quét mã QR dán ở trường."
            />
            <Bottom>
              <Button large block onClick={() => setScanning(true)}>
                Quét mã QR
              </Button>
            </Bottom>
            {scanning && (
              <QrScanner
                onClose={() => setScanning(false)}
                onLink={(link) => {
                  setScanning(false);
                  setScreen({ kind: "loading" });
                  go({ link });
                }}
              />
            )}
          </>
        );
      case "closed":
        return <AppHead shown title={screen.classClosed ? "Lớp đã đóng" : "Trường đã đóng"} />;
      case "form": {
        const { school } = screen;
        return (
          <>
            <AppHead title="Thông tin" />
            <InfoForm
              school={school}
              draft={screen.draft}
              onSaved={() => go({ known: null })}
              onDuplicate={(draft, zaloUrl) => {
                lastStep.current = 0;
                setScreen({ kind: "duplicate", school, draft, zaloUrl, back: "form" });
              }}
            />
          </>
        );
      }
      case "duplicate": {
        const { school, draft } = screen;
        return (
          <>
            <AppHead shown title="Thông tin đã có hồ sơ" />
            <DuplicateProfile
              school={school}
              draft={draft}
              zaloUrl={screen.zaloUrl}
              onEdit={() => {
                lastStep.current = 1;
                setScreen(
                  screen.back === "edit"
                    ? { kind: "edit", school, info: draft }
                    : { kind: "form", school, draft },
                );
              }}
            />
          </>
        );
      }
      case "openInBrowser":
        return (
          <>
            <AppHead shown title="Mở bằng Chrome hoặc Safari" />
            <OpenInBrowser url={screen.url} />
          </>
        );
      case "linkExpired":
        return (
          <>
            <EndBlock main mark title="Link đã hết hạn" />
            {screen.zaloUrl && (
              <Bottom>
                <ZaloButton href={screen.zaloUrl}>Hỗ trợ qua Zalo</ZaloButton>
              </Bottom>
            )}
          </>
        );
      case "edit":
        return (
          <>
            <AppHead title="Thông tin" />
            <InfoForm
              school={screen.school}
              initial={screen.info}
              onSaved={() => go()}
              onDuplicate={(draft, zaloUrl) => {
                lastStep.current = 0;
                setScreen({
                  kind: "duplicate",
                  school: screen.school,
                  draft,
                  zaloUrl,
                  back: "edit",
                });
              }}
            />
          </>
        );
      case "profile": {
        // Kết quả về sau khi tab đã đổi hồ sơ thì bỏ: không mở màn Thông tin hay tải lại thay hồ sơ mới.
        const { id } = screen.state.customer;
        return (
          <>
            <Profile
              state={screen.state}
              notice={screen.notice}
              giftFor={giftFor}
              onGift={setGiftFor}
              done={doneBank}
              onDoneClose={() => setDoneBank(null)}
              onChange={async (notice) => {
                if (ownTab(id)) await go({ notice });
              }}
              onEdit={async () => (ownTab(id) ? editInfo(screen.state.school.id) : null)}
            />
            {screen.state.needsConsent && (
              <ConsentAgainDialog
                onAccepted={async () => {
                  if (ownTab(id)) await go();
                }}
              />
            )}
          </>
        );
      }
    }
  }
}

type GiftTarget = { bankId: string };

type ProfileProps = {
  state: StudentState;
  notice?: string;
  giftFor: GiftTarget | null;
  onGift: (target: GiftTarget | null) => void;
  done: string | null;
  onDoneClose: () => void;
  onChange: (notice?: string) => Promise<void>;
  onEdit: () => Promise<string | null>;
};

function Profile({
  state,
  notice,
  giftFor,
  onGift,
  done,
  onDoneClose,
  onChange,
  onEdit,
}: ProfileProps) {
  const { status } = state.customer;
  if (!state.school.active && status === "new") return <AppHead shown title="Trường đã đóng" />;
  const giftTarget = giftFor && state.gifts.find((g) => !g.claim && g.bankId === giftFor.bankId);
  const holdVideo = Boolean(done || giftTarget) || state.needsConsent;
  const gift = giftTarget && (
    <GiftDialog
      key={giftTarget.bankId}
      gift={giftTarget}
      logoOf={logoOf(state)}
      fullName={state.customer.fullName}
      onClose={() => onGift(null)}
      onSaved={() => onChange()}
    />
  );
  switch (status) {
    case "new":
      if (!state.eligibleBanks.length) return <BanksFull state={state} onEdit={onEdit} />;
      return (
        <ChooseBanks
          key={state.eligibleBanks.map((b) => b.id).join()}
          state={state}
          notice={notice}
          onDone={onChange}
          onEdit={onEdit}
        />
      );
    case "banks_selected":
      return (
        <OpenAccount
          state={state}
          holdVideo={holdVideo}
          onChange={() => onChange()}
          onEdit={onEdit}
        />
      );
    case "pending_review":
    case "reviewed":
      if (inFirstRound(state))
        return (
          <>
            <OpenAccount
              state={state}
              holdVideo={holdVideo}
              onChange={() => onChange()}
              onEdit={onEdit}
            />
            {/* Còn ngân hàng đang làm thì tab đã tự chuyển sang ngân hàng đó: nút Làm tiếp chỉ đóng hộp. */}
            {done && !gift && !state.needsConsent && (
              <BankDoneDialog state={state} bankId={done} onClose={onDoneClose} />
            )}
            {gift}
          </>
        );
      return (
        <>
          <Result
            state={state}
            onGift={(bankId) => onGift({ bankId })}
            onChange={() => onChange()}
            done={done}
            onDoneClose={onDoneClose}
            holdDone={Boolean(gift) || state.needsConsent}
          />
          {gift}
        </>
      );
  }
}
