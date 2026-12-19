// Makes the site an app: it opens without a connection, and a student's pass
// still shows at the gate when the network doesn't.
const SHELL = "shell-v22"; // bump when a picture changes: pictures are kept until then
const MINE = "mine-v1"; // this student's own data; wiped on sign-out
const PAGES = ["/", "/progress", "/profile"];
const FILES = [
  "/styles.css?v=105", "/student.js?v=52", "/progress.js?v=26", "/profile.js?v=33",
  "/shared.js?v=32", "/mascot.js?v=23", "/onboarding.js?v=28", "/buddies.js?v=7", "/vendor/qrcode.min.js",
  "/iiitnr-logo.png", "/iiitnr-mark.webp", "/icon-192.png", "/icon-192.png?v=4", "/icon-512.png?v=4", "/manifest.json",
  "/rep/rep-happy.webp", "/rep/pax-happy.webp", "/rep/rep-press-still.webp", "/rep/pax-wave-still.webp", "/rep/rep-giant.webp", "/rep/rep-excited.webp", "/rep/rep-sleepy.webp", "/rep/rep-fired.webp",
  "/rep/disk-happy.webp", "/rep/sip-happy.webp", "/rep/twins-happy.webp",
];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com", "api.fontshare.com", "cdn.fontshare.com"];
const SAVED_API = ["/api/auth/me", "/api/status", "/api/me/activity"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(SHELL).then((c) => Promise.allSettled([...PAGES, ...FILES].map((u) => c.add(new Request(u, { cache: "reload" })))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, MINE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Only a student's own answers are kept. Staff lists never touch the disk.
async function keepApi(url, res) {
  const data = await res.clone().json().catch(() => null);
  if (!data) return;
  if (url.pathname === "/api/auth/me") {
    if (!data.user || data.role !== "student") return void (await caches.delete(MINE));
  } else {
    const student = await (await caches.open(MINE)).match("/api/auth/me");
    if (!student || data.insideList) {
      if (!student) await caches.delete(MINE);
      return;
    }
  }
  await (await caches.open(MINE)).put(url.pathname, res.clone());
}

async function api(request, url) {
  try {
    const res = await fetch(request);
    if (res.ok) await keepApi(url, res);
    return res;
  } catch (err) {
    const saved = await (await caches.open(MINE)).match(url.pathname);
    if (!saved) throw err;
    const headers = new Headers(saved.headers);
    headers.set("x-from-cache", "1");
    return new Response(await saved.blob(), { status: 200, headers });
  }
}

// Fresh when online, the saved copy when not
async function freshFirst(request, key) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const saved = (await cache.match(key)) || (await cache.match(key, { ignoreSearch: true })) || (request.mode === "navigate" ? await cache.match("/") : null);
    if (saved) return saved;
    throw err;
  }
}
async function savedFirst(request) {
  const cache = await caches.open(SHELL);
  const saved = await cache.match(request);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (url.origin === location.origin && url.pathname === "/api/auth/logout") {
    e.respondWith(caches.delete(MINE).then(() => fetch(request)));
    return;
  }
  if (request.method !== "GET") return;
  if (url.origin === location.origin && (url.pathname.startsWith("/__/") || url.pathname.startsWith("/app/"))) return; // sign-in pages and the APK: never cached
  if (url.origin !== location.origin) {
    if (FONT_HOSTS.includes(url.hostname)) e.respondWith(savedFirst(request));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    if (SAVED_API.includes(url.pathname) && !url.search) e.respondWith(api(request, url));
    return; // everything else, live updates included, goes straight to the network
  }
  if (request.mode === "navigate") e.respondWith(freshFirst(request, url.pathname));
  else if (/\.(webp|png)$/.test(url.pathname)) e.respondWith(savedFirst(request));
  else e.respondWith(freshFirst(request, url.pathname + url.search));
});

// A push from the server: works with the app closed. If the app is on screen it
// shows its own toast instead, so nobody is told twice.
self.addEventListener("push", (e) => {
  let msg = {};
  try {
    msg = e.data?.json() || {};
  } catch {
    // not one of ours: show a plain notification below
  }
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const seen = wins.filter((w) => w.visibilityState === "visible" && new URL(w.url).origin === location.origin);
      if (seen.length) return seen.forEach((w) => w.postMessage({ type: "push", msg }));
      return self.registration.showNotification(msg.title || "IIIT-NR Gym", {
        body: msg.body || "",
        tag: msg.tag || "gym",
        renotify: msg.kind === "ping",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        vibrate: [60, 40, 60],
        data: { url: msg.url || "/", from: msg.from },
        actions: msg.kind === "ping" && msg.from ? [{ action: "On my way!", title: "On my way!" }, { action: "Not today", title: "Not today" }] : [],
      });
    })
  );
});

// Tapping a notification opens the app (or brings it to the front). A ping can
// be answered right from the notification.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const { url = "/", from } = e.notification.data || {};
  const openApp = async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = wins.find((w) => new URL(w.url).origin === location.origin);
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    return open.navigate?.(url);
  };
  if (!e.action || !from) return e.waitUntil(openApp());
  e.waitUntil(
    fetch("/api/friends/ping", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: from, message: e.action }) })
      .then((res) => (res.ok ? null : openApp()))
      .catch(openApp)
  );
});
