"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { apiSend } from "@/lib/api";
import {
  NOTIFICATION_GROUP_LABEL,
  NOTIFICATION_KIND,
  type NotificationGroup,
  type NotificationKind,
} from "@/lib/notifications";
import { ProfileGroup } from "./ProfileGroup";

type Device = "loading" | "unsupported" | "needs-home-screen" | "denied" | "off" | "on";

const GROUPS: NotificationGroup[] = ["insurance", "system"];
const rowClass = "flex min-h-12 items-center justify-between gap-4 px-4 text-sm";

// applicationServerKey đòi mảng byte, khoá VAPID là base64url.
function keyToBytes(base64url: string): ArrayBuffer {
  const padded = base64url.padEnd(base64url.length + ((4 - (base64url.length % 4)) % 4), "=");
  const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// Safari trên iPhone chỉ có PushManager khi trang mở từ Màn hình chính.
const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (window.navigator as { standalone?: boolean }).standalone === true;

async function save(sub: PushSubscription) {
  const json = sub.toJSON();
  const r = await apiSend("POST", "/api/admin/push/subscribe", {
    endpoint: sub.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
  });
  if (!r.ok) throw new Error(r.message);
}

async function readDevice(key: string): Promise<Device> {
  if (!key || !("serviceWorker" in navigator) || !("Notification" in window)) return "unsupported";
  if (!("PushManager" in window)) return standalone() ? "unsupported" : "needs-home-screen";
  // Máy chặn quyền thì xoá luôn đăng ký trên máy chủ: dịch vụ đẩy không báo ngược lại, đây là lúc sớm nhất biết được.
  if (Notification.permission === "denied") {
    const stale = await navigator.serviceWorker
      .getRegistration()
      .then((r) => r?.pushManager.getSubscription() ?? null)
      .catch(() => null);
    if (stale) await apiSend("DELETE", "/api/admin/push/subscribe", { endpoint: stale.endpoint });
    return "denied";
  }
  const registration = await navigator.serviceWorker.register("/sw.js");
  const existing = await registration.pushManager.getSubscription();
  // iOS tự huỷ đăng ký khi lâu không mở và endpoint đổi theo thời gian: gửi lại mỗi lần mở trang.
  if (existing) await save(existing);
  return existing ? "on" : "off";
}

// Hai tầng như mgst-app: công tắc Thiết bị này quyết định máy đang cầm có kêu không; công tắc từng loại quyết định tin có được ghi vào app không.
export function NotificationSettings({
  kinds,
  prefs: initialPrefs,
}: {
  kinds: NotificationKind[];
  prefs: Record<NotificationKind, boolean>;
}) {
  const [device, setDevice] = useState<Device>("loading");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState(initialPrefs);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await fetch("/api/admin/push/key");
      const publicKey = res.ok ? ((await res.json()) as { publicKey: string }).publicKey : "";
      const state = await readDevice(publicKey);
      if (!alive) return;
      setKey(publicKey);
      setDevice(state);
    })().catch(() => alive && setDevice("unsupported"));
    return () => {
      alive = false;
    };
  }, []);

  async function toggleDevice(on: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      if (on) {
        // Lời xin quyền phải nằm trong lượt bấm: gọi lúc tải trang thì trình duyệt bỏ qua.
        const permission = await Notification.requestPermission();
        if (permission !== "granted") return setDevice(permission === "denied" ? "denied" : "off");
        const registration = await navigator.serviceWorker.register("/sw.js");
        const sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyToBytes(key),
        });
        await save(sub);
        setDevice("on");
      } else {
        const registration = await navigator.serviceWorker.ready;
        const sub = await registration.pushManager.getSubscription();
        if (sub) {
          await apiSend("DELETE", "/api/admin/push/subscribe", { endpoint: sub.endpoint });
          await sub.unsubscribe();
        }
        setDevice("off");
      }
    } catch {
      setMessage({ text: "Không đổi được cài đặt thông báo.", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMessage(null);
    const r = await apiSend<{ sent: number }>("POST", "/api/admin/push/test");
    setBusy(false);
    if (!r.ok) return setMessage({ text: r.message, error: true });
    setMessage(
      r.data.sent > 0
        ? { text: `Đã gửi tới ${r.data.sent} thiết bị.`, error: false }
        : { text: "Không thiết bị nào nhận. Bật lại thông báo rồi thử lần nữa.", error: true },
    );
  }

  async function setPref(kind: NotificationKind, enabled: boolean) {
    setMessage(null);
    setPrefs((p) => ({ ...p, [kind]: enabled }));
    const r = await apiSend("PUT", "/api/admin/notifications/prefs", { kind, enabled });
    if (r.ok) return;
    setPrefs((p) => ({ ...p, [kind]: !enabled }));
    setMessage({ text: r.message, error: true });
  }

  // Như mgst-app: chưa biết máy này nhận được thông báo hay không thì chưa vẽ khối.
  if (device === "loading" || device === "unsupported") return null;

  return (
    <>
      <ProfileGroup title="Thiết bị này">
        {device === "needs-home-screen" || device === "denied" ? (
          <div className="flex min-h-12 flex-col justify-center gap-0.5 px-4 py-2.5 text-sm">
            <span>Nhận thông báo</span>
            <span className="text-[13px] text-text-2">
              {device === "needs-home-screen"
                ? "Mở nút Chia sẻ trong Safari, chọn Thêm vào Màn hình chính, rồi mở app từ biểu tượng đó."
                : "Máy đang chặn. Vào Cài đặt của máy, bật thông báo cho trang này rồi quay lại."}
            </span>
          </div>
        ) : (
          <div className={rowClass}>
            <span>Nhận thông báo trên máy này</span>
            <Switch
              checked={device === "on"}
              onCheckedChange={toggleDevice}
              label="Nhận thông báo trên máy này"
              disabled={busy}
            />
          </div>
        )}
        {device === "on" && (
          <div className={rowClass}>
            <Button variant="secondary" onClick={test} disabled={busy}>
              Gửi thông báo thử
            </Button>
          </div>
        )}
      </ProfileGroup>
      {GROUPS.map((group) => {
        const list = kinds.filter((k) => NOTIFICATION_KIND[k].group === group);
        if (!list.length) return null;
        return (
          <ProfileGroup key={group} title={NOTIFICATION_GROUP_LABEL[group]}>
            {list.map((kind) => (
              <div key={kind} className={rowClass}>
                <span>{NOTIFICATION_KIND[kind].label}</span>
                {/* Không khoá theo công tắc thiết bị: tắt tiếng máy mình vẫn chọn được loại nào được ghi vào app. */}
                <Switch
                  checked={prefs[kind]}
                  onCheckedChange={(enabled) => setPref(kind, enabled)}
                  label={NOTIFICATION_KIND[kind].label}
                />
              </div>
            ))}
          </ProfileGroup>
        );
      })}
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={
            message.error ? "px-1 text-[13px] text-danger" : "px-1 text-[13px] text-text-2"
          }
        >
          {message.text}
        </p>
      )}
    </>
  );
}
