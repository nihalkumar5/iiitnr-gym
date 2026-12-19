// Makes the site an app: it opens without a connection, and a student's pass
// still shows at the gate when the network doesn't.
const SHELL = "shell-v10"; // bump when a picture changes: pictures are kept until then
const MINE = "mine-v1"; // this student's own data; wiped on sign-out
const PAGES = ["/", "/progress", "/profile"];
const FILES = [
  "/styles.css?v=78", "/student.js?v=38", "/progress.js?v=23", "/profile.js?v=27",
  "/shared.js?v=27", "/mascot.js?v=23", "/onboarding.js?v=24", "/buddies.js?v=2", "/vendor/qrcode.min.js",
  "/iiitnr-logo.png", "/icon-192.png", "/icon-512.png", "/manifest.json",
  "/rep/rep-happy.webp", "/rep/rep-excited.webp", "/rep/rep-sleepy.webp", "/rep/rep-fired.webp",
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

// Tapping a notification opens the app (or brings it to the front)
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = e.notification.data?.url || "/";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => new URL(w.url).origin === location.origin);
      if (open) return open.focus().then(() => open.navigate?.(target));
      return self.clients.openWindow(target);
    })
  );
});
