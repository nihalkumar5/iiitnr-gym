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
    bar.textContent = "No internet. Your pass still works.";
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

// Each role gets its own set of screens. `mobile: false` keeps an item
// in the desktop sidebar only, so the phone tab bar stays at 5 or fewer.
const NAV_BY_ROLE = {
  guest: [{ href: "/", key: "home", label: "Home", short: "Home", icon: "pass" }],
  student: [
    { href: "/", key: "home", label: "Home", short: "Home", icon: "pass" },
    { href: "/progress", key: "progress", label: "Progress", short: "Progress", icon: "chart" },
    { href: "/profile", key: "profile", label: "Profile", short: "Profile", icon: "user" },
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
  ],
};

// A member who trains in the women's hours gets her own colours and Rep's violet kit.
// Remembered on the device so the page opens in the right look straight away.
const LOOK_PAGES = new Set(["home", "progress", "profile"]);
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
export function face(name) {
  let n = 0;
  for (const ch of String(name)) n = (n * 31 + ch.codePointAt(0)) >>> 0;
  return `<span class="who-face" style="background:${HUES[n % HUES.length]}" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
}
export const fmtSpan = (min) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min || 0}m`);

export function roleOf(authData) {
  return authData?.isAdmin
    ? "admin"
    : authData?.isGatekeeper
    ? "gatekeeper"
    : authData?.user
    ? "student"
    : "guest";
}

function renderNavForRole(activeKey, authData) {
  const role = roleOf(authData);
  const items = NAV_BY_ROLE[role];
  const link = (item, cls, label) => {
    const isActive = item.key === activeKey;
    return `<a href="${item.href}" class="${cls} ${isActive ? "active" : ""}"${isActive ? ' aria-current="page"' : ""}>${icon(item.icon)}<span>${label}</span></a>`;
  };
  let linksHtml = items.map((i) => link(i, "nav-item", i.label)).join("");
  let mobileHtml = items.filter((i) => i.mobile !== false).map((i) => link(i, "mobile-tab", i.short)).join("");

  const label = document.querySelector(".sidebar .nav-label");
  if (label) label.textContent = role === "admin" ? "Admin" : role === "gatekeeper" ? "Front desk" : "Menu";

  if ($("sidebarNav")) $("sidebarNav").innerHTML = linksHtml;
  if ($("mobileNav")) $("mobileNav").innerHTML = mobileHtml;
}

function fillAccountMenu(authData) {
  const wrap = document.getElementById("authUserPill");
  if (!wrap || !authData?.user) return;
  const name = authData.student?.name || authData.user.name || authData.user.email;
  const ini = initials(name);
  if (roleOf(authData) === "gatekeeper") wrap.querySelectorAll(".account-menu a").forEach((a) => a.remove());
  if ($("accountAvatar")) $("accountAvatar").textContent = ini;
  if ($("accountAvatarLg")) $("accountAvatarLg").textContent = ini;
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
// Pages without their own sign-out handling (home and profile have one)
document.addEventListener("click", async (e) => {
  const btn = e.target.closest?.("#logoutBtn");
  if (!btn || ["home", "profile"].includes(document.body.dataset.page)) return;
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  window.location.href = "/";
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
        <span class="occ-chip"><span class="pulse-dot"></span><span class="tabular" id="mobileInsidePill">0/40</span></span>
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
      if (LOOK_PAGES.has(activeKey)) applyLook(authData?.student?.gender);
      if (onAuthReady) onAuthReady(authData);
    } catch (err) {
      console.error(err);
    }
  }

  async function refresh() {
    try {
      const snap = await api("/api/status");
      if (snap.live) liveMode = snap.live;
      if ($("sidebarGymName")) $("sidebarGymName").textContent = snap.gymName;
      if ($("mobileGymName")) $("mobileGymName").textContent = snap.gymName;
      if ($("sidebarInside")) $("sidebarInside").textContent = snap.insideCount;
      if ($("sidebarCap")) $("sidebarCap").textContent = `/ ${snap.maxCapacity}`;
      if ($("mobileInsidePill")) {
        $("mobileInsidePill").textContent = `${snap.insideCount}/${snap.maxCapacity}`;
      }
      if ($("sidebarBar")) {
        const pct = Math.min(100, Math.round((snap.insideCount / snap.maxCapacity) * 100));
        $("sidebarBar").style.width = `${pct}%`;
        $("sidebarBar").style.background =
          snap.insideCount >= snap.maxCapacity ? "#ff8e78" : pct >= 75 ? "#ffc864" : "";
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

  // Local server: Server-Sent Events
  function connectEvents() {
    const es = new EventSource("/api/events");
    es.onmessage = () => refresh();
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
        () => {
          if (first) { first = false; return; }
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
    }, 30000);
  }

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
        <div class="dlg-actions">
          <button type="button" class="btn btn-ghost dlg-cancel">${escapeHtml(cancelText)}</button>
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
    wrap.querySelector(".dlg-cancel").addEventListener("click", () => close(null));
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
export function toast(message, tone = "ok") {
  let el = document.getElementById("appToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "appToast";
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.className = `toast ${tone}`;
  el.innerHTML = `${icon(tone === "error" ? "ban" : "check")}<span>${escapeHtml(message)}</span>`;
  requestAnimationFrame(() => el.classList.add("show"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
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
