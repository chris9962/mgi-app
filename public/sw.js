// Service worker của trang quản lý, chép mgst-app: chỉ nhận thông báo đẩy và mở trang khi bấm, không lưu đệm gì.
// Đặt ở public để phục vụ tại /sw.js, phạm vi gốc /.

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  // Thân rỗng hoặc không phải JSON vẫn phải hiện thông báo: iOS thu quyền đẩy của trang nhận push mà không hiện gì.
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Thông báo", {
      body: data.body || "",
      icon: "/brand/icon-192.png",
      badge: "/brand/icon-192.png",
      tag: data.tag || "mgi-bank",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      // Có cửa sổ đang mở thì đưa lên và chuyển trang, không mở cửa sổ thứ hai.
      for (const client of list) {
        if ("focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
