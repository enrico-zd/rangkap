// Menampilkan notifikasi push dan membuka hutang terkait saat diketuk.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || "Rangkap", {
      body: data.body || "Ada kabar baru.",
      icon: "/icon-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const [tab] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!tab) return self.clients.openWindow(url);
      try {
        await tab.navigate(url);
        await tab.focus();
      } catch {
        await self.clients.openWindow(url);
      }
    })(),
  );
});
