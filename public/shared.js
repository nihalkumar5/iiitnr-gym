export const $ = (id) => document.getElementById(id);

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const AVATAR_COLORS = [
  "#2f4b3f",
  "#3d4a7a",
  "#7a3d55",
  "#6b5a2e",
  "#2e5b6b",
  "#5b3d7a",
  "#7a4a2e",
];

const ICON_PATHS = {
  dumbbell:
    '<path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11"/>',
  pass: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h3v3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  gate: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5.5h4V20"/>',
  passes: '<rect x="3.5" y="7" width="11" height="14" rx="3"/><path d="M8.5 3.5h9a3 3 0 0 1 3 3v10"/><path d="m6.6 13.8 1.9 1.9 3-3.4"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  camera: '<path d="M14.5 4h-5L7.5 6.5H5A2 2 0 0 0 3 8.5v9A2 2 0 0 0 5 19.5h14a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2.5z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="9" cy="9" r="1.75"/><path d="m21 15-4.5-4.5L5 21"/>',
  flip: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18.5 14.5A6.5 6.5 0 0 1 21.5 20"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4"/><path d="M6 12h10"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3"/><path d="m16 7 3 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flame: '<path d="M12 3c.5 3 3 4.6 4.4 6.6A6.5 6.5 0 1 1 6 12.2c0-1.6.6-3 1.5-4 .2 1.5 1 2.6 2.2 3.2C9.6 8 10.4 5 12 3z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 3v3M16 3v3"/>',
  chevronL: '<path d="m15 6-6 6 6 6"/>',
  chevronR: '<path d="m9 6 6 6-6 6"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2 1.5M10 3h4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  dots: '<circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  unlock: '<rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/>',
  keyboard: '<rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M6.5 9.5h.01M10 9.5h.01M14 9.5h.01M17.5 9.5h.01M6.5 13h.01M17.5 13h.01M9 15.5h6"/>',
};

export function icon(name, cls = "") {
  const d = ICON_PATHS[name] || "";
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
}

export function avatarColor(name) {
  let hash = 0;
  const s = String(name || "U");
  for (let i = 0; i < s.length; i++) {
    hash = s.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-18 16:14:14" -> "4:14 PM" (or "18 Dec, 4:14 PM" with withDate)
export function fmtTime(iso, withDate = false) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return iso ? String(iso) : "–";
  const h24 = Number(m[4]);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const time = `${h12}:${m[5]} ${h24 >= 12 ? "PM" : "AM"}`;
  return withDate ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}, ${time}` : time;
}

export function initials(name) {
  const parts = String(name || "U").trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export function renderSessionPill(timing) {
  if (!timing) return "";
  if (timing.activeSession === "Male") {
    return `<span class="badge badge-blue">Male hours</span>`;
  }
  if (timing.activeSession === "Female") {
    return `<span class="badge badge-rose">Female hours</span>`;
  }
  if (timing.activeSession === "Mixed") {
    return `<span class="badge badge-green">Open to all</span>`;
  }
  return `<span class="badge badge-gray">Closed</span>`;
}

export function renderGenderBadge(gender) {
  if (gender === "Male") return `<span class="badge badge-blue">Male</span>`;
  if (gender === "Female") return `<span class="badge badge-rose">Female</span>`;
  return `<span class="badge badge-gray">Not set</span>`;
}

// The service worker (sw.js) answers with saved data when the network is gone
function setOffline(off) {
  if (document.documentElement.classList.contains("is-offline") === off) return;
  document.documentElement.classList.toggle("is-offline", off);
  let bar = document.getElementById("offlineBar");
  if (off && !bar) {
    bar = document.createElement("p");
    bar.id = "offlineBar";
    bar.setAttribute("role", "status");
    bar.textContent = "You're offline";
    document.body.prepend(bar);
  }
  if (!off) bar?.remove();
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  // First visit: the worker starts after the page has loaded, so hand it the pass to save
  if (!navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
      for (const u of ["/api/auth/me", "/api/status", "/api/me/activity"]) await fetch(u).catch(() => {});
    }, { once: true });
  }
}

export async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  setOffline(res.headers.get("x-from-cache") === "1");
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function beep(type = "ok") {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type === "error" ? "sawtooth" : "sine";
    osc.frequency.value = type === "entry" ? 880 : type === "exit" ? 660 : 240;
    gain.gain.value = 0.08;
    osc.start();
    osc.stop(ctx.currentTime + (type === "error" ? 0.28 : 0.14));
  } catch {
    // AudioContext blocked
  }
}

// ---- Notifications and sound (per device) ----
// notify: show a phone notification when the app is in the background
// sound:  play the app's chime with toasts and notifications
const PREF_DEFAULTS = { notify: false, sound: true };
export function getPref(key) {
  try {
    const v = localStorage.getItem(`pref.${key}`);
    return v === null ? PREF_DEFAULTS[key] : v === "1";
  } catch {
    return PREF_DEFAULTS[key];
  }
}
function setPref(key, on) {
  try {
    localStorage.setItem(`pref.${key}`, on ? "1" : "0");
  } catch {
    // private mode
  }
}

// The app's own chime: two soft rising notes (a friendly "ding-ding"),
// one low note for something that went wrong
let audioCtx = null;
export function chime(kind = "ok") {
  if (!getPref("sound")) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const notes = kind === "error" ? [[330, 0, 0.22]] : kind === "ping" ? [[784, 0, 0.12], [988, 0.11, 0.12], [1319, 0.22, 0.22]] : [[880, 0, 0.12], [1175, 0.1, 0.2]];
    const now = audioCtx.currentTime;
    for (const [freq, at, len] of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = kind === "error" ? "triangle" : "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, now + at);
      gain.gain.linearRampToValueAtTime(0.09, now + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + len);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + at);
      osc.stop(now + at + len + 0.02);
    }
  } catch {
    // sound blocked until the page is touched once
  }
}

// ---- Push: reaches this phone even when the app is closed ----
// Each device signs up with the server; /sw.js shows what arrives.
export const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export function pushState() {
  if (!canPush) return "none";
  if (Notification.permission === "denied") return "blocked";
  try {
    return Notification.permission === "granted" && getPref("notify") && localStorage.getItem("pushOn") === "1" ? "on" : "off";
  } catch {
    return "off";
  }
}
const markPush = (on) => {
  try {
    if (on) localStorage.setItem("pushOn", "1");
    else localStorage.removeItem("pushOn");
  } catch {
    // private mode
  }
};
const workerReady = () =>
  Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("This browser isn't ready for notifications. Reload and try again.")), 8000))]);

async function subscribeDevice() {
  const reg = await workerReady();
  const { key } = await api("/api/push");
  const want = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  let sub = await reg.pushManager.getSubscription();
  // Signed up with an older server key: start again
  const has = sub?.options?.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
  if (has && (has.length !== want.length || has.some((b, i) => b !== want[i]))) {
    await sub.unsubscribe();
    sub = null;
  }
  sub = sub || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want }));
  await api("/api/push", { method: "POST", body: JSON.stringify(sub) });
  markPush(true);
}
// Call from a tap: the browser asks for permission. Returns the new pushState()
export async function turnOnPush() {
  if (!canPush) return "none";
  if ((await Notification.requestPermission()) !== "granted") return pushState();
  setPref("notify", true);
  await subscribeDevice();
  return pushState();
}
export async function stopPush() {
  markPush(false);
  if (!canPush) return;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await api("/api/push", { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe();
  } catch {
    // nothing to stop
  }
}
// The server pushed while the app is on screen: show it here instead
navigator.serviceWorker?.addEventListener("message", (e) => {
  if (e.data?.type !== "push") return;
  const { title, body, tag } = e.data.msg || {};
  if (title) notify({ title, body, tag, sound: "ping" });
  emitLive("buddy");
});

const told = new Set(); // the same news can arrive by push and by live update
// One call for "tell them": the app's toast and chime when they're looking,
// a phone notification when the app is in the background (if they allowed it)
export async function notify({ title, body = "", tone = "ok", tag = "gym", sound = "ok", pushed = false }) {
  const away = document.visibilityState !== "visible";
  if (pushed && away && pushState() === "on") return; // the push has it
  if (/^(ping|friend|buddy)-/.test(tag)) {
    if (told.has(tag)) return;
    told.add(tag);
  }
  if (away && getPref("notify") && "Notification" in window && Notification.permission === "granted") {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      const opts = { body, tag, icon: "/icon-192.png", badge: "/icon-192.png", renotify: true, silent: !getPref("sound") };
      if (reg) await reg.showNotification(title, opts);
      else new Notification(title, opts);
      return;
    } catch {
      // fall through to the in-app one
    }
  }
  chime(tone === "error" ? "error" : sound);
  if (body) toast(body, tone, title);
  else toast(title, tone);
}

// The settings block (Profile and Settings pages): two switches
function addNotifySettings() {
  document.querySelectorAll("[data-notify-settings]").forEach((spot) => {
    if (spot.childElementCount) return;
    spot.className = "notify-set";
    const can = "Notification" in window;
    const row = (key, title, sub) => `
      <label class="ns-row">
        <span class="ns-text"><strong>${title}</strong><span data-sub="${key}">${sub}</span></span>
        <input type="checkbox" class="ns-switch" data-pref="${key}" ${getPref(key) && (key !== "notify" || (can && Notification.permission === "granted")) ? "checked" : ""} ${key === "notify" && !can ? "disabled" : ""} />
      </label>`;
    spot.innerHTML =
      row("notify", "Notifications", can ? "Buddy pings and requests reach you even with the app closed" : "This browser can't show notifications") +
      row("sound", "Sound", "A short chime with each notification") +
      `<button type="button" class="ns-test">${icon("bell")}<span>Try it</span></button>`;
    spot.addEventListener("change", async (e) => {
      const box = e.target.closest("[data-pref]");
      if (!box) return;
      if (box.dataset.pref === "notify" && box.checked) {
        const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
        if (perm !== "granted") {
          box.checked = false;
          spot.querySelector('[data-sub="notify"]').textContent = "Blocked in your browser settings. Allow notifications for this site there, then turn this on.";
          return;
        }
      }
      setPref(box.dataset.pref, box.checked);
      if (box.dataset.pref === "notify") {
        // 401: an admin or guard with no pass of their own has no buddies to hear from
        if (!box.checked) stopPush();
        else if (canPush) subscribeDevice().catch((err) => err.status === 401 || toast(err.message, "error"));
      }
      if (box.dataset.pref === "sound" && box.checked) chime("ok");
    });
    spot.querySelector(".ns-test").addEventListener("click", () => {
      chime("ping");
      toast("This is how a notification looks and sounds");
    });
  });
}

// Back to "Which pass?": always the last one, whichever pass they are in
const ALL_PASSES = { href: "/?passes", key: "passes", label: "All passes", short: "Passes", icon: "passes" };

// Each role gets its own set of screens. `mobile: false` keeps an item
// in the desktop sidebar only, so the phone tab bar stays at 5 or fewer.
const NAV_BY_ROLE = {
  guest: [{ href: "/", key: "home", label: "Home", short: "Home", icon: "pass" }],
  student: [
    { href: "/", key: "home", label: "Home", short: "Home", icon: "pass" },
    { href: "/progress", key: "progress", label: "Progress", short: "Progress", icon: "chart" },
    { href: "/profile", key: "profile", label: "Profile", short: "Profile", icon: "user" },
    ALL_PASSES,
  ],
  // In the hostel's gate pass (/gatepass)
  gate: [
    { href: "/gatepass", key: "gatepass", label: "Gate pass", short: "Home", icon: "gate" },
    { href: "/profile", key: "profile", label: "Profile", short: "Profile", icon: "user" },
    ALL_PASSES,
  ],
  // A guard only lets people in: no pass, progress or profile of their own
  gatekeeper: [
    { href: "/gate", key: "gate", label: "Scan", short: "Scan", icon: "scan" },
    { href: "/live", key: "live", label: "Inside", short: "Inside", icon: "users" },
  ],
  admin: [
    { href: "/admin", key: "admin", label: "Dashboard", short: "Home", icon: "chart" },
    { href: "/gate", key: "gate", label: "Scan", short: "Scan", icon: "scan" },
    { href: "/live", key: "live", label: "Live", short: "Live", icon: "activity", mobile: false },
    { href: "/members", key: "members", label: "Members", short: "Members", icon: "users" },
    { href: "/history", key: "history", label: "History", short: "History", icon: "history" },
    { href: "/settings", key: "settings", label: "Settings", short: "Settings", icon: "shield" },
    ALL_PASSES,
  ],
};

// A member who trains in the women's hours gets her own colours and Rep's violet kit.
// Remembered on the device so the page opens in the right look straight away.
const LOOK_PAGES = new Set(["home", "progress", "profile", "gatepass"]);
export function applyLook(gender) {
  const her = gender === "Female";
  if (her) document.documentElement.dataset.look = "her";
  else delete document.documentElement.dataset.look;
  try {
    if (her) localStorage.setItem("look", "her");
    else localStorage.removeItem("look");
  } catch {
    // private mode: the look just isn't remembered
  }
  const [from, to] = her ? ["/rep/rep-", "/rep/her-"] : ["/rep/her-", "/rep/rep-"];
  document.querySelectorAll(".mascot-img").forEach((el) => {
    const now = el.getAttribute("href");
    if (now.startsWith(from)) el.setAttribute("href", now.replace(from, to));
  });
}
try {
  if (LOOK_PAGES.has(document.body?.dataset.page) && localStorage.getItem("look") === "her") document.documentElement.dataset.look = "her";
} catch {
  // private mode
}

// ---- Who may come when ----
// Men: the men's hours. Women: their own hours and the men's, joined up where they touch.
const toMin = (t) => {
  const m = String(t).match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  return m ? (Number(m[1]) % 12) * 60 + Number(m[2]) + (m[3].toUpperCase() === "PM" ? 720 : 0) : null;
};
export function slotsFor(timing, gender) {
  if (!timing) return [];
  if (gender !== "Female") return timing.maleSlots || [];
  const list = [...(timing.femaleSlots || []), ...(timing.maleSlots || [])]
    .map((x) => String(x).split(/\s*[–-]\s*/))
    .filter(([a, b]) => toMin(a) != null && toMin(b) != null)
    .sort((x, y) => toMin(x[0]) - toMin(y[0]));
  const out = [];
  for (const [a, b] of list) {
    const last = out[out.length - 1];
    if (last && toMin(a) <= toMin(last[1])) {
      if (toMin(b) > toMin(last[1])) last[1] = b;
    } else out.push([a, b]);
  }
  return out.map(([a, b]) => `${a} – ${b}`);
}

// Page-to-page crossfades: if a quick second tap cuts one short, the browser
// reports it as an error. Nothing is wrong, so it is caught quietly.
for (const evt of ["pageswap", "pagereveal"]) {
  window.addEventListener(evt, (e) => {
    const vt = e.viewTransition;
    if (!vt) return;
    for (const p of [vt.ready, vt.finished, vt.updateCallbackDone]) p?.catch?.(() => {});
  });
}

// ---- Auto / Light / Dark ----
const darkPhone = window.matchMedia("(prefers-color-scheme: dark)");
function savedTheme() {
  try {
    return localStorage.getItem("theme") || "auto";
  } catch {
    return "auto";
  }
}
function applyTheme() {
  const t = savedTheme();
  const dark = t === "dark" || (t === "auto" && darkPhone.matches);
  if (dark) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  const bar = document.querySelector("meta[name=theme-color]");
  const landing = document.body.classList.contains("is-landing");
  const root = document.documentElement.classList;
  if (bar)
    bar.content = root.contains("booting")
      ? "#14161d" // the launch screen
      : root.contains("hub-on")
        ? (dark ? "#0b0d12" : "#ffffff")
        : dark ? (landing ? "#26330f" : "#1d1e20") : landing ? "#cbf266" : "#ffffff";
  document.querySelectorAll("[data-theme-choice]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.themeChoice === t));
  document.querySelectorAll(".tp-seg").forEach((seg) => seg.style.setProperty("--i", THEMES.indexOf(t)));
}
darkPhone.addEventListener("change", applyTheme);
[document.body, document.documentElement].forEach((el) => new MutationObserver(applyTheme).observe(el, { attributes: true, attributeFilter: ["class"] }));

const THEMES = ["auto", "light", "dark"];
const THEME_LABEL = { auto: "Auto", light: "Light", dark: "Dark" };
const THEME_ICON = {
  auto: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none"/></svg>`,
  light: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>`,
  dark: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>`,
};
function pickTheme(t) {
  try {
    localStorage.setItem("theme", t);
  } catch {
    // private mode: lasts until the page closes
  }
  applyTheme();
}
function bindThemeClicks(el) {
  el.addEventListener("click", (e) => {
    e.stopPropagation(); // keep the menu open so the change can be seen
    const b = e.target.closest("[data-theme-choice]");
    if (b) pickTheme(b.dataset.themeChoice);
  });
}
// The small switch in the account menu
function addThemePick() {
  const menu = document.getElementById("accountMenu");
  if (!menu || menu.querySelector(".theme-pick")) return;
  const box = document.createElement("div");
  box.className = "theme-pick";
  box.innerHTML = `<span class="tp-label" id="tpLabel">Appearance</span>
    <div class="tp-seg" role="group" aria-labelledby="tpLabel">${THEMES.map(
      (t) => `<button type="button" data-theme-choice="${t}" aria-pressed="false">${THEME_ICON[t]}<span>${THEME_LABEL[t]}</span></button>`
    ).join("")}</div>`;
  bindThemeClicks(box);
  menu.insertBefore(box, document.getElementById("logoutBtn"));
}
// Big preview cards, for any page that has a [data-theme-cards] spot (Settings)
function addThemeCards() {
  document.querySelectorAll("[data-theme-cards]").forEach((spot) => {
    if (spot.childElementCount) return;
    spot.className = "theme-cards";
    spot.setAttribute("role", "group");
    spot.setAttribute("aria-label", "Appearance");
    spot.innerHTML = THEMES.map(
      (t) => `<button type="button" class="tc tc-${t}" data-theme-choice="${t}" aria-pressed="false">
        <span class="tc-shot" aria-hidden="true"><span class="tc-win"><i class="tc-bar"></i><i class="tc-hero"></i><i class="tc-row"></i><i class="tc-row short"></i></span></span>
        <span class="tc-name">${THEME_ICON[t]}${THEME_LABEL[t]}<span class="tc-tick" aria-hidden="true"><svg class="ico" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></span>
        <span class="tc-note">${t === "auto" ? "Matches your device" : t === "light" ? "Bright, for daytime" : "Easy on the eyes at night"}</span>
      </button>`
    ).join("");
    bindThemeClicks(spot);
  });
}
addThemePick();
addThemeCards();
addNotifySettings();
applyTheme();

// Seven toggles, Monday first. `picked` is a Set of 1..7 and is changed in place.
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export function dayPicker(root, picked, onChange) {
  root.classList.add("days");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Gym days");
  const paint = () =>
    root.querySelectorAll("button").forEach((b) => {
      const on = picked.has(Number(b.dataset.day));
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
    });
  root.innerHTML = DAY_NAMES.map((d, i) => `<button type="button" data-day="${i + 1}" aria-label="${d}"><b>${d[0]}</b><small>${d.slice(0, 3)}</small></button>`).join("");
  root.onclick = (e) => {
    const b = e.target.closest("[data-day]");
    if (!b) return;
    const n = Number(b.dataset.day);
    if (picked.has(n)) picked.delete(n);
    else picked.add(n);
    paint();
    onChange?.(picked);
  };
  paint();
}
export const daysToSet = (text) => new Set(String(text || "").split(",").filter(Boolean).map(Number));

// Flat colours for initials, picked from the name so a person keeps theirs
const HUES = ["#cbf266", "#9aaaff", "#ffc3e6", "#ffcfa3", "#9df5b4", "#ffe08a"];
export function face(name, photo = "") {
  let n = 0;
  for (const ch of String(name)) n = (n * 31 + ch.codePointAt(0)) >>> 0;
  if (photo) return `<span class="who-face has-photo" aria-hidden="true"><img src="${escapeHtml(photo)}" alt="" loading="lazy" /></span>`;
  return `<span class="who-face" style="background:${HUES[n % HUES.length]}" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
}
// The round picture in the header: their photo, or their initials
export function setAvatar(el, name, photo) {
  if (!el) return;
  el.classList.toggle("has-photo", Boolean(photo));
  if (photo) el.innerHTML = `<img src="${escapeHtml(photo)}" alt="" />`;
  else el.textContent = initials(name);
}
export const fmtSpan = (min) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min || 0}m`);

// What someone may do in the app. Not who they are: a student or a staff
// member (member_type) can hold any of these.
export const ROLES = {
  student: { name: "Member", a: "a member", can: "Own pass, streak and gym buddies" },
  gatekeeper: { name: "Gate guard", a: "a gate guard", can: "Only scans people in and out" },
  admin: { name: "Admin", a: "an admin", can: "Changes members, hours and settings" },
};
export const roleInfo = (role) => ROLES[role] || ROLES.student;

export function roleOf(authData) {
  return authData?.isAdmin
    ? "admin"
    : authData?.isGatekeeper
    ? "gatekeeper"
    : authData?.user
    ? "student"
    : "guest";
}

// Plain "/" takes an admin to the dashboard; this address keeps them on their own Home
const MY_GYM = "/?view=gym";
function renderSideSwitch(myGym) {
  const html = `<a href="/admin" ${myGym ? "" : 'aria-current="true"'}>${icon("shield")}<span>Admin</span></a><a href="${MY_GYM}" ${myGym ? 'aria-current="true"' : ""}>${icon("pass")}<span>My gym</span></a>`;
  const put = (spot, where, cls) => {
    if (!spot) return;
    const el = document.createElement("nav");
    el.className = `side-switch no-print ${cls}`;
    el.setAttribute("aria-label", "Switch between running the gym and your own pass");
    el.innerHTML = html;
    document.querySelector(`.side-switch.${cls}`)?.remove();
    spot.insertAdjacentElement(where, el);
  };
  put(document.querySelector(".sidebar .brand"), "afterend", "wide");
  put(document.querySelector(".page-header"), "afterend", "phone");
}

function renderNavForRole(activeKey, authData) {
  let role = roleOf(authData);
  // An admin with a pass of their own has two sides: running the gym, and training in it
  const both = role === "admin" && Boolean(authData?.student);
  const myGym = both && LOOK_PAGES.has(activeKey) && !new URLSearchParams(location.search).has("roll");
  if (both) renderSideSwitch(myGym);
  if (myGym) role = "student";
  if (activeKey === "gatepass" && authData?.user) role = "gate";
  const items = NAV_BY_ROLE[role].map((i) => (myGym && i.href === "/" ? { ...i, href: MY_GYM } : i));
  const link = (item, cls, label) => {
    const isActive = item.key === activeKey;
    return `<a href="${item.href}" class="${cls} ${isActive ? "active" : ""}"${isActive ? ' aria-current="page"' : ""}>${icon(item.icon)}<span>${label}</span></a>`;
  };
  let linksHtml = items.map((i) => link(i, "nav-item", i.label)).join("");
  let mobileHtml = items.filter((i) => i.mobile !== false).map((i) => link(i, "mobile-tab", i.short)).join("");

  const label = document.querySelector(".sidebar .nav-label");
  if (label) label.textContent = role === "admin" ? "Admin" : role === "gatekeeper" ? "Front desk" : role === "gate" ? "Gate pass" : myGym ? "My gym" : "Menu";

  if ($("sidebarNav")) $("sidebarNav").innerHTML = linksHtml;
  if ($("mobileNav")) $("mobileNav").innerHTML = mobileHtml;
}

// Android phone, in the browser (not the app): a menu item to get the app
function addApkMenuItem() {
  const menu = document.getElementById("accountMenu");
  const standalone = window.matchMedia("(display-mode: standalone)").matches || document.referrer.startsWith("android-app://");
  if (!menu || standalone || !/android/i.test(navigator.userAgent) || menu.querySelector(".apk-item")) return;
  const a = document.createElement("a");
  a.href = "/app/iiitnr-gym.apk";
  a.download = "IIITNR-Pass.apk";
  a.className = "apk-item";
  a.setAttribute("role", "menuitem");
  a.innerHTML = `${icon("download")}<span>Get the Android app</span>`;
  menu.insertBefore(a, menu.querySelector(".theme-pick") || document.getElementById("logoutBtn"));
}

function addPassesItem() {
  const menu = document.getElementById("accountMenu");
  if (!menu || menu.querySelector(".passes-item")) return;
  const a = document.createElement("a");
  a.href = ALL_PASSES.href;
  a.className = "passes-item";
  a.setAttribute("role", "menuitem");
  a.innerHTML = `${icon("passes", "ico-sm")}<span>All passes</span>`;
  menu.querySelector(".account-menu-head").after(a);
}

function fillAccountMenu(authData) {
  addApkMenuItem();
  addPassesItem();
  const wrap = document.getElementById("authUserPill");
  if (!wrap || !authData?.user) return;
  const name = authData.student?.name || authData.user.name || authData.user.email;
  const ini = initials(name);
  if (roleOf(authData) === "gatekeeper") wrap.querySelectorAll(".account-menu a").forEach((a) => a.remove());
  const photo = authData.student?.photo || "";
  setAvatar($("accountAvatar"), name, photo);
  setAvatar($("accountAvatarLg"), name, photo);
  if ($("accountName")) $("accountName").textContent = name;
  if ($("authUserEmail")) $("authUserEmail").textContent = authData.user.email;
  wrap.classList.remove("hidden");
}

// Account avatar dropdown (pages that render #authUserPill)
document.addEventListener("click", (e) => {
  const wrap = document.getElementById("authUserPill");
  if (!wrap) return;
  const btn = document.getElementById("accountBtn");
  if (btn && btn.contains(e.target)) {
    const open = !wrap.classList.contains("open");
    wrap.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
  } else if (!wrap.contains(e.target)) {
    wrap.classList.remove("open");
    btn?.setAttribute("aria-expanded", "false");
  }
});
// Sign out for real: end the app's session AND remember that they chose to,
// so Home doesn't quietly sign them back in with the Google session still in
// the browser. Signing in again (Continue with Google) clears the mark.
export async function signOut() {
  try {
    localStorage.setItem("signedOut", "1");
  } catch {
    // private mode
  }
  await stopPush();
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  window.location.href = "/";
}
// Any Sign out button, on any page: the menu's, and the ones on Profile and Settings
document.addEventListener("click", (e) => {
  const btn = e.target.closest?.("#logoutBtn, [data-signout]");
  if (!btn || document.body.dataset.page === "home") return;
  e.preventDefault();
  signOut();
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const wrap = document.getElementById("authUserPill");
  wrap?.classList.remove("open");
  document.getElementById("accountBtn")?.setAttribute("aria-expanded", "false");
});

// Large title collapses into the app bar once it scrolls out of view
function setupHeaderCollapse() {
  const title = document.querySelector(".page-header h2");
  const bar = document.getElementById("mobileTopBar");
  const header = document.querySelector(".page-header");
  if (!title || !header || header.dataset.collapse) return;
  header.dataset.collapse = "1";
  let ticking = false;
  const update = () => {
    ticking = false;
    const isPhone = window.innerWidth <= 860;
    const was = document.body.classList.contains("is-scrolled");
    const scrolled = isPhone
      ? title.getBoundingClientRect().bottom < (bar?.offsetHeight || 56) + 4
      : was
      ? window.scrollY > 8
      : window.scrollY > 48;
    document.body.classList.toggle("is-scrolled", scrolled);
    // Any scroll at all: the clear app bar turns solid so content never shows through it
    document.body.classList.toggle("has-scroll", window.scrollY > 2);
    const mt = document.getElementById("mobileTitle");
    if (mt && mt.textContent !== title.textContent) mt.textContent = title.textContent;
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true }
  );
  update();
}

// An admin just changed what this person may do: move them to the right screen
// instead of leaving them on one that no longer works for them.
let knownRole = null;
function roleChanged(role) {
  if (!role || document.documentElement.classList.contains("is-offline")) return false;
  if (knownRole === null || knownRole === role || knownRole === "guest" || role === "guest") {
    knownRole = role;
    return false;
  }
  knownRole = role;
  window.location.replace(role === "admin" ? "/admin" : role === "gatekeeper" ? "/gate" : "/");
  return true;
}

// ---- The admin's notice for everyone ----
// Shown in #noticeSlot (Home, Scan) until closed; a new one comes back.
function noticeSeen(id) {
  try {
    return localStorage.getItem("noticeSeen") === id;
  } catch {
    return false;
  }
}
function renderNotice(a) {
  const slot = document.getElementById("noticeSlot");
  if (!slot) return;
  if (!a || noticeSeen(a.id)) {
    slot.innerHTML = "";
    return;
  }
  if (slot.dataset.id === a.id && slot.childElementCount) return;
  slot.dataset.id = a.id;
  const when = new Date(String(a.at).replace(" ", "T"));
  const ago = Math.round((Date.now() - when) / 60000);
  const said = ago < 1 ? "just now" : ago < 60 ? `${ago} min ago` : ago < 1440 ? `${Math.round(ago / 60)} h ago` : `${Math.round(ago / 1440)} d ago`;
  slot.innerHTML = `<section class="notice" role="status">
      <span class="notice-ic">${icon("bell")}</span>
      <div><strong>Notice from the gym</strong><p>${escapeHtml(a.text)}</p><small>${said}</small></div>
      <button type="button" class="notice-x" aria-label="Close notice">${icon("x")}</button>
    </section>`;
  slot.querySelector(".notice-x").addEventListener("click", () => {
    try {
      localStorage.setItem("noticeSeen", a.id);
    } catch {
      // private mode: it comes back next time
    }
    slot.innerHTML = "";
  });
}

// Pages can listen for what just changed ("ping", "friends", "entry"...)
const liveListeners = new Set();
export function onLive(fn) {
  liveListeners.add(fn);
}
function emitLive(reason) {
  for (const fn of liveListeners) {
    try {
      fn(reason);
    } catch (err) {
      console.error(err);
    }
  }
}

export function initShell(activeKey, onStatusUpdate, onAuthReady) {
  // Inject iOS-style Mobile Top App Bar dynamically on all pages
  const mainArea = document.querySelector(".main-area");
  if (mainArea && !$("mobileTopBar")) {
    const topBar = document.createElement("div");
    topBar.id = "mobileTopBar";
    topBar.className = "mobile-topbar no-print";
    topBar.innerHTML = `
      <div class="mobile-brand">
        <div class="brand-icon brand-seal"><img src="/iiitnr-logo.png" alt="IIIT Naya Raipur" width="40" height="40" /></div>
        <strong id="mobileGymName">IIIT-NR Gym</strong>
      </div>
      <div class="mobile-status-group">
        <span class="occ-chip"><span class="pulse-dot"></span><span class="tabular" id="mobileInsidePill">0 in</span></span>
      </div>
    `;
    mainArea.prepend(topBar);
    const t = document.createElement("span");
    t.id = "mobileTitle";
    t.className = "mobile-title";
    topBar.appendChild(t);
  }
  setupHeaderCollapse();

  renderNavForRole(activeKey, null);

  async function loadRoleNav() {
    try {
      const authData = await api("/api/auth/me");
      renderNavForRole(activeKey, authData);
      if (roleOf(authData) === "gatekeeper" && LOOK_PAGES.has(activeKey)) return window.location.replace("/gate");
      fillAccountMenu(authData);
      // Notifications are on here: keep this device signed up, for whoever is signed in now
      if (authData?.student && canPush && Notification.permission === "granted" && getPref("notify")) subscribeDevice().catch(() => {});
      if (LOOK_PAGES.has(activeKey)) applyLook(authData?.student?.gender);
      if (onAuthReady) onAuthReady(authData);
    } catch (err) {
      console.error(err);
    }
  }

  async function refresh() {
    try {
      const snap = await api("/api/status");
      if (roleChanged(snap.role)) return;
      renderNotice(snap.announcement);
      // A new notice was just posted: tell them, the app's way
      if (noticeJustPosted && snap.announcement && snap.role !== "admin") {
        notify({ title: "Notice from the gym", body: snap.announcement.text, tag: `notice-${snap.announcement.id}`, sound: "ping" });
      }
      noticeJustPosted = false;
      if (snap.live) liveMode = snap.live;
      if ($("sidebarGymName")) $("sidebarGymName").textContent = snap.gymName;
      if ($("mobileGymName")) $("mobileGymName").textContent = snap.gymName;
      const crowd = crowdOf(snap);
      if ($("sidebarInside")) $("sidebarInside").textContent = crowd.n;
      if ($("sidebarCap")) $("sidebarCap").textContent = crowd.cap ? `/ ${crowd.cap}` : crowd.n ? crowd.split : "inside";
      if ($("mobileInsidePill")) {
        $("mobileInsidePill").textContent = crowd.cap ? `${crowd.n}/${crowd.cap}` : `${crowd.n} in`;
        $("mobileInsidePill").title = crowd.split;
      }
      if ($("sidebarBar")) {
        // With a limit: how full. Without: the men / women split of who is in.
        const bar = $("sidebarBar");
        if (crowd.cap) {
          bar.style.width = `${crowd.pct}%`;
          bar.style.background = crowd.full ? "#ff8e78" : crowd.pct >= 75 ? "#ffc864" : "";
        } else {
          const m = crowd.n ? Math.round((crowd.men / crowd.n) * 100) : 0;
          bar.style.width = crowd.n ? "100%" : "0%";
          bar.style.background = `linear-gradient(90deg, #9aaaff 0 ${m}%, #ff9fd2 ${m}% 100%)`;
        }
      }
      if (snap.timing) {
        const widgetTop = document.querySelector(".occupancy-widget-top");
        if (widgetTop) {
          widgetTop.innerHTML = `<span>Inside now</span>${renderSessionPill(snap.timing)}`;
        }
        if ($("mobileSessionPill")) {
          $("mobileSessionPill").innerHTML = renderSessionPill(snap.timing);
        }
      }
      if (onStatusUpdate) onStatusUpdate(snap);
    } catch (err) {
      console.error(err);
    }
  }

  let liveMode = null;
  let noticeJustPosted = false;
  onLive((reason) => {
    if (reason === "announcement") noticeJustPosted = true;
  });

  // Local server: Server-Sent Events
  function connectEvents() {
    const es = new EventSource("/api/events");
    es.onmessage = (e) => {
      refresh();
      try {
        emitLive(JSON.parse(e.data).reason);
      } catch {
        // not one of ours
      }
    };
    es.onerror = () => {
      es.close();
      setTimeout(connectEvents, 3000);
    };
  }

  // Live site: listen to one Firestore document the server touches on every change
  async function connectFirestore(firebaseConfig) {
    try {
      const [{ initializeApp, getApps }, fsMod] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js"),
      ]);
      const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
      const fsdb = fsMod.getFirestore(app);
      let first = true;
      let timer = null;
      fsMod.onSnapshot(
        fsMod.doc(fsdb, "meta", "live"),
        (doc) => {
          if (first) { first = false; return; }
          emitLive(doc.data()?.reason);
          clearTimeout(timer);
          timer = setTimeout(refresh, 250); // a burst of scans becomes one reload
        },
        () => startPolling()
      );
    } catch (err) {
      console.warn("Live updates unavailable, polling instead", err);
      startPolling();
    }
  }

  let pollTimer = null;
  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
      emitLive("poll"); // pings are checked even with no live connection
    }, 30000);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });

  loadRoleNav();
  refresh().then(() => {
    if (liveMode?.mode === "firestore") connectFirestore(liveMode.firebaseConfig);
    else if (liveMode?.mode === "poll") startPolling();
    else connectEvents();
  });
  return { refresh, loadRoleNav };
}


// ==========================================================================
// Themed dialogs, toasts and action menus (replace alert / confirm / prompt)
// ==========================================================================

/**
 * Show a dialog in the app's style.
 * Resolves to the typed text (when `input` is given), true (confirmed) or null (cancelled).
 */
export function showDialog({
  title,
  message = "",
  icon: iconName = "",
  tone = "brand",
  input = null,
  fields = null,
  validate = null,
  confirmText = "OK",
  cancelText = "Cancel",
}) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "dlg";
    wrap.innerHTML = `
      <div class="dlg-backdrop"></div>
      <div class="dlg-panel" role="alertdialog" aria-modal="true" aria-labelledby="dlgTitle">
        ${iconName ? `<div class="dlg-icon ${tone}">${icon(iconName)}</div>` : ""}
        <h3 id="dlgTitle">${escapeHtml(title)}</h3>
        ${message ? `<p class="dlg-msg">${escapeHtml(message)}</p>` : ""}
        ${
          input
            ? `<div class="dlg-input">
                 ${(input.chips || []).length ? `<div class="dlg-chips">${input.chips.map((c) => `<button type="button" class="dlg-chip">${escapeHtml(c)}</button>`).join("")}</div>` : ""}
                 <input type="text" class="dlg-field" placeholder="${escapeHtml(input.placeholder || "")}" value="${escapeHtml(input.value || "")}" />
               </div>`
            : ""
        }
        ${
          fields
            ? `<div class="dlg-fields">${fields
                .map(
                  (f) => `<label class="dlg-label">${escapeHtml(f.label)}
                    <input class="dlg-field-multi${f.mono ? " mono" : ""}" name="${escapeHtml(f.name)}" type="${f.type || "text"}"
                      ${f.inputmode ? `inputmode="${f.inputmode}"` : ""} ${f.maxlength ? `maxlength="${f.maxlength}"` : ""}
                      placeholder="${escapeHtml(f.placeholder || "")}" autocomplete="${f.autocomplete || "off"}" />
                  </label>`
                )
                .join("")}</div>
               <p class="dlg-error" role="alert"></p>`
            : ""
        }
        <div class="dlg-actions ${cancelText ? "" : "one"}">
          ${cancelText ? `<button type="button" class="btn btn-ghost dlg-cancel">${escapeHtml(cancelText)}</button>` : ""}
          <button type="button" class="btn ${tone === "danger" ? "btn-danger-solid" : "btn-primary"} dlg-ok">${escapeHtml(confirmText)}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add("open"));
    const field = wrap.querySelector(".dlg-field");
    const prevFocus = document.activeElement;

    const close = (value) => {
      wrap.classList.remove("open");
      document.removeEventListener("keydown", onKey, true);
      setTimeout(() => wrap.remove(), 250);
      prevFocus?.focus?.({ preventScroll: true });
      resolve(value);
    };
    const multi = [...wrap.querySelectorAll(".dlg-field-multi")];
    const errEl = wrap.querySelector(".dlg-error");
    const ok = async () => {
      if (multi.length) {
        const values = Object.fromEntries(multi.map((f) => [f.name, f.value.trim()]));
        if (validate) {
          const okBtn = wrap.querySelector(".dlg-ok");
          okBtn.disabled = true;
          const problem = await validate(values);
          okBtn.disabled = false;
          if (problem) {
            errEl.textContent = problem;
            wrap.querySelector(".dlg-panel").classList.remove("shake");
            void wrap.offsetWidth;
            wrap.querySelector(".dlg-panel").classList.add("shake");
            return;
          }
        }
        return close(values);
      }
      close(input ? field.value.trim() : true);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close(null);
      } else if (e.key === "Enter" && (!input || document.activeElement === field) && (!multi.length || multi.includes(document.activeElement))) {
        e.preventDefault();
        ok();
      }
    };
    document.addEventListener("keydown", onKey, true);
    wrap.querySelector(".dlg-backdrop").addEventListener("click", () => close(null));
    wrap.querySelector(".dlg-cancel")?.addEventListener("click", () => close(null));
    wrap.querySelector(".dlg-ok").addEventListener("click", ok);
    wrap.querySelectorAll(".dlg-chip").forEach((chip) =>
      chip.addEventListener("click", () => {
        field.value = chip.textContent;
        wrap.querySelectorAll(".dlg-chip").forEach((c) => c.classList.toggle("on", c === chip));
        field.focus();
      })
    );
    setTimeout(() => (multi[0] || field || wrap.querySelector(".dlg-ok")).focus({ preventScroll: true }), 60);
  });
}

let toastTimer = null;
// How busy the gym is. With no limit set (the default) it just counts who is
// in, split into men and women; with a limit it also knows how full it is.
export function crowdOf(snap = {}) {
  const n = snap.insideCount || 0;
  const men = snap.insideMale || 0;
  const women = snap.insideFemale || 0;
  const staff = snap.insideStaff || 0;
  const cap = snap.maxCapacity > 0 ? snap.maxCapacity : 0;
  const full = cap > 0 && n >= cap;
  const pct = cap ? Math.min(100, Math.round((n / cap) * 100)) : 0;
  const busy = cap ? pct >= 75 : n >= 25;
  const plural = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const split = n ? [plural(men, "man", "men"), plural(women, "woman", "women")].join(" · ") : "Nobody inside yet";
  return { n, men, women, staff, cap, full, pct, busy, split, free: cap ? Math.max(0, cap - n) : null };
}

export function toast(message, tone = "ok", title = "") {
  const error = tone === "error";
  let el = document.getElementById("appToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "appToast";
    el.addEventListener("click", (e) => {
      if (e.target.closest(".tst-x")) hideToast();
    });
    // Reading it? Don't take it away
    el.addEventListener("pointerenter", () => el.classList.add("paused"));
    el.addEventListener("pointerleave", () => el.classList.remove("paused"));
    el.addEventListener("animationend", (e) => {
      if (e.animationName === "tst-time") hideToast();
    });
    document.body.appendChild(el);
  }
  el.setAttribute("role", error ? "alert" : "status");
  el.className = `toast ${error ? "error" : "ok"}`;
  el.style.setProperty("--life", `${error ? 5200 : 3200}ms`);
  el.innerHTML = `<span class="tst-badge">${icon(error ? "ban" : "check")}</span>
    <span class="tst-text"><strong>${escapeHtml(title || (error ? "Couldn't do that" : "Done"))}</strong><span>${escapeHtml(message)}</span></span>
    <button type="button" class="tst-x" aria-label="Dismiss">${icon("x")}</button>
    <i class="tst-time" aria-hidden="true"></i>`;
  clearTimeout(toastTimer);
  void el.offsetWidth; // restart the entrance when one toast replaces another
  el.classList.add("show");
}
function hideToast() {
  const el = document.getElementById("appToast");
  if (!el) return;
  el.classList.remove("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("paused"), 300);
}

let openMenuEl = null;
function closeActionMenu() {
  if (!openMenuEl) return;
  openMenuEl.anchor?.setAttribute("aria-expanded", "false");
  openMenuEl.el.remove();
  openMenuEl = null;
}

/** Small popover menu next to `anchor`. items: [{ label, icon, tone, href, onClick }] */
export function openActionMenu(anchor, items) {
  if (openMenuEl?.anchor === anchor) return closeActionMenu();
  closeActionMenu();
  const el = document.createElement("div");
  el.className = "action-menu";
  el.setAttribute("role", "menu");
  el.innerHTML = items
    .map((it, i) =>
      it.href
        ? `<a role="menuitem" href="${it.href}" class="${it.tone || ""}" data-i="${i}">${icon(it.icon)}<span>${escapeHtml(it.label)}</span></a>`
        : `<button type="button" role="menuitem" class="${it.tone || ""}" data-i="${i}">${icon(it.icon)}<span>${escapeHtml(it.label)}</span></button>`
    )
    .join("");
  document.body.appendChild(el);

  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const below = window.innerHeight - r.bottom > h + 90; // keep clear of the tab bar
  el.style.left = `${Math.max(12, Math.min(window.innerWidth - w - 12, r.right - w))}px`;
  el.style.top = `${below ? r.bottom + 6 : r.top - h - 6}px`;
  el.classList.toggle("up", !below);
  requestAnimationFrame(() => el.classList.add("open"));

  anchor.setAttribute("aria-expanded", "true");
  openMenuEl = { el, anchor, openedAt: performance.now() };
  el.querySelectorAll("button[data-i]").forEach((b) =>
    b.addEventListener("click", () => {
      const item = items[Number(b.dataset.i)];
      closeActionMenu();
      item.onClick?.();
    })
  );
  el.querySelector("[role=menuitem]")?.focus({ preventScroll: true });
}
document.addEventListener("click", (e) => {
  if (openMenuEl && !openMenuEl.el.contains(e.target) && !openMenuEl.anchor.contains(e.target)) closeActionMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeActionMenu();
});
window.addEventListener(
  "scroll",
  () => {
    // ignore the small scroll that can happen while the tap opens the menu
    if (openMenuEl && performance.now() - openMenuEl.openedAt > 350) closeActionMenu();
  },
  true
);
window.addEventListener("resize", closeActionMenu);
