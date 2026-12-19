import {
  $,
  api,
  crowdOf,
  escapeHtml,
  face,
  fmtSpan,
  fmtTime,
  icon,
  initials,
  initShell,
  openActionMenu,
  showDialog,
  toast,
  ROLES,
  roleInfo,
} from "/shared.js?v=29";
import { hop, mascot, setMood } from "/mascot.js?v=23";

// One script for the three admin screens: dashboard, members, settings.
const PAGE = document.body.dataset.page || "admin";
const on = (id, evt, fn) => $(id)?.addEventListener(evt, fn);
const setText = (id, v) => {
  if ($(id)) $(id).textContent = v;
};

let latestSnapshot = null;
let unlocked = false;

const { refresh, loadRoleNav } = initShell(PAGE, (snap) => {
  latestSnapshot = snap;
  renderNoticeAdmin(snap.announcement);
  if (snap.totalStudents !== undefined) {
    setText("admTotalStudents", snap.totalStudents);
    setText("admInside", snap.insideCount);
    setText("admToday", snap.todayVisits);
    setText("admBanned", snap.bannedCount);
    renderDashboard(snap);
  }
  if (unlocked && PAGE === "members") loadAdminStudents();
});

// ---------- Rep on the dashboard ----------
// He sways and breathes on his own (styles), does something every few seconds,
// leans towards the pointer, and reacts when someone really comes in or leaves.
const rep = { base: "", act: 0, busyUntil: 0, people: null };
const still = matchMedia("(prefers-reduced-motion: reduce)");
function repAct(mood, ms) {
  clearTimeout(rep.act);
  rep.busyUntil = Date.now() + ms;
  if (rep.base === mood) hop($("dashRep"));
  else setMood($("dashRep"), mood);
  rep.act = setTimeout(() => {
    rep.busyUntil = 0;
    setMood($("dashRep"), rep.base);
  }, ms);
}
function repSay(text) {
  const el = $("dashSay");
  el.textContent = text;
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
}
function liveRep(mood, inside) {
  const spot = $("dashRep");
  const first = !spot.firstElementChild;
  rep.base = mood;
  if (first) {
    spot.innerHTML = mascot(mood, { size: 156 });
    // drawn and ready before he needs them, so a change of pose never stutters
    for (const m of ["excited", "curious", "proud"]) Object.assign(new Image(), { src: `/rep/rep-${m}.webp` }).decode().catch(() => {});
    startRep(spot);
  } else if (Date.now() > rep.busyUntil) setMood(spot, mood);

  // Who came or went since last time
  const now = new Map(inside.map((r) => [String(r.visit_id ?? r.student_id ?? r.roll_no), String(r.name || "").split(/\s+/)[0]]));
  if (rep.people) {
    const came = [...now].filter(([k]) => !rep.people.has(k)).map(([, n]) => n);
    const left = [...rep.people].filter(([k]) => !now.has(k)).map(([, n]) => n);
    if (came.length) {
      repSay(came.length === 1 ? `${came[0]} is in!` : `${came.length} just came in!`);
      if (!still.matches) repAct("excited", 2600);
    } else if (left.length) {
      repSay(left.length === 1 ? `Bye, ${left[0]}!` : `${left.length} just left`);
      if (!still.matches) repAct("proud", 2200);
    }
  }
  rep.people = now;
}
function startRep(spot) {
  if (still.matches) return;
  const idle = [["excited", 2000], ["", 0], ["curious", 2200], ["excited", 1600], ["proud", 2000]];
  let turn = 0;
  const next = () => {
    setTimeout(() => {
      // only when he has nothing better to do, and someone can see him
      if (!document.hidden && rep.base === "happy" && Date.now() > rep.busyUntil) {
        const [mood, ms] = idle[turn++ % idle.length];
        if (mood) repAct(mood, ms);
        else hop(spot);
      }
      next();
    }, 3200 + Math.random() * 2000);
  };
  next();
  setTimeout(() => rep.base === "happy" && Date.now() > rep.busyUntil && repAct("excited", 1800), 900); // hello
  const card = spot.closest(".dsh-now");
  card.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = spot.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / r.width));
    spot.style.setProperty("--lean", `${(x * 7).toFixed(1)}deg`);
    spot.style.setProperty("--step", `${(x * 12).toFixed(1)}px`);
  });
  card.addEventListener("pointerleave", () => ["--lean", "--step"].forEach((v) => spot.style.removeProperty(v)));
  spot.addEventListener("click", () => repAct("excited", 1600));
}

// ---------- Dashboard ----------
function renderDashboard(snap) {
  if (PAGE !== "admin") return;
  const now = new Date();
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  setText("dashDate", `${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]}`);

  // How full the gym is right now: one peg per person it can hold
  const crowd = crowdOf(snap);
  const { cap, n, pct } = crowd;
  const inside = snap.insideList || [];
  setText("dashCap", cap ? `of ${cap} inside` : "inside now");
  const t = snap.timing;
  const closed = !t || t.activeSession === "Closed";
  const until = t?.activeRange ? String(t.activeRange).split(/\s*[–-]\s*/).pop() : "";
  setText(
    "dashHeroSub",
    crowd.full ? "It's full. No more room." : cap && pct >= 75 ? `Busy, only ${crowd.free} spots left` : closed && !n ? "Lights off, all quiet" : cap ? `${pct >= 40 ? "Filling up" : "Plenty of room"}, ${crowd.free} spots left` : n ? `${crowd.busy ? "Busy in there" : "Room for more"}${crowd.staff ? `, ${crowd.staff} staff` : ""}` : "Nobody in yet"
  );
  setText("dashHeroSession", closed ? "Closed now" : `${t.activeSession === "Mixed" ? "Open to everyone" : `${t.activeSession} hours`}${until ? ` until ${until}` : ""}`);
  if ($("dashPegs")) {
    // Men and women inside, and a dot for each person (blue men, pink women)
    const dots = inside.slice(0, 80).map((r) => `<i class="on ${r.gender === "Female" ? "f" : r.gender === "Male" ? "m" : ""}"></i>`);
    if (cap && cap <= 60) for (let i = dots.length; i < cap; i++) dots.push("<i></i>");
    $("dashPegs").innerHTML =
      `<div class="dsh-split"><span class="m"><b>${crowd.men}</b>${crowd.men === 1 ? "man" : "men"}</span><span class="f"><b>${crowd.women}</b>${crowd.women === 1 ? "woman" : "women"}</span>${crowd.staff ? `<span class="s"><b>${crowd.staff}</b>staff</span>` : ""}</div>` +
      (cap > 60 ? `<b><i style="width:${pct}%"></i></b>` : dots.join(""));
    const mood = crowd.full ? "sad" : crowd.busy ? "lift" : closed && !n ? "sleepy" : "happy";
    liveRep(mood, inside);
  }

  // Check-ins per hour, 5 AM to 10 PM
  const counts = {};
  for (const v of snap.todayList || []) {
    const h = Number(String(v.entry_time).slice(11, 13));
    counts[h] = (counts[h] || 0) + 1;
  }
  const hours = Array.from({ length: 18 }, (_, i) => i + 5);
  const max = Math.max(1, ...hours.map((h) => counts[h] || 0));
  const label = (h) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
  const busiest = hours.reduce((x, h) => ((counts[h] || 0) > (counts[x] || 0) ? h : x), hours[0]);
  if ($("hourChart")) {
    $("hourChart").innerHTML = hours
      .map((h) => {
        const c = counts[h] || 0;
        const cls = [h === now.getHours() ? "now" : "", c ? "" : "zero", c && h === busiest ? "top" : ""].join(" ");
        return `<div class="${cls}" title="${label(h)}: ${c} ${c === 1 ? "check-in" : "check-ins"}"><span>${c || ""}</span><i style="height:${c ? Math.max(12, Math.round((c / max) * 100)) : 0}%"></i><em>${h % 4 === 1 && h > 5 || h === 5 ? label(h) : ""}</em></div>`;
      })
      .join("");
  }
  setText("hourChartSub", snap.todayVisits ? `Busiest around ${label(busiest)}` : "No check-ins yet today");

  if ($("dashInsideList")) {
    $("dashInsideList").innerHTML = inside.length
      ? inside
          .slice(0, 5)
          .map((r) => `<li>${face(r.name)}<div class="who"><strong>${escapeHtml(r.name)}</strong><span>${escapeHtml(r.roll_no)}</span></div><em>${escapeHtml(fmtTime(r.entry_time))}</em></li>`)
          .join("")
      : `<li class="rows-none">The gym is empty right now.</li>`;
  }
  if ($("dashRecent")) {
    const recent = snap.recentVisits || [];
    $("dashRecent").innerHTML = recent.length
      ? recent
          .slice(0, 6)
          .map((v) => {
            const out = Boolean(v.exit_time);
            return `<li>${face(v.name)}<div class="who"><strong>${escapeHtml(v.name)}</strong><span>${out ? `Left at ${escapeHtml(fmtTime(v.exit_time))}, stayed ${fmtSpan(v.duration_minutes ?? 0)}` : `Came in at ${escapeHtml(fmtTime(v.entry_time))}`}</span></div><em class="${out ? "out" : "in"}">${out ? "Out" : "In"}</em></li>`;
          })
          .join("")
      : `<li class="rows-none">Nothing yet. Check-ins show up here.</li>`;
  }
  if (unlocked) {
    renderTodo();
    renderInsights();
  }
}

// ---------- Notice for everyone ----------
let notice = null;
function renderNoticeAdmin(a) {
  if (!$("ntLive")) return;
  notice = a || null;
  const editing = document.activeElement === $("ntInput");
  $("ntLive").classList.toggle("hidden", !notice);
  if (!editing) $("ntForm").classList.toggle("hidden", Boolean(notice));
  if (notice) {
    $("ntText").textContent = notice.text;
    $("ntWhen").textContent = `Posted ${fmtTime(notice.at)}, ${new Date(String(notice.at).replace(" ", "T")).toDateString() === new Date().toDateString() ? "today" : String(notice.at).slice(0, 10)}`;
  }
}
async function postNotice(text) {
  try {
    const res = await api("/api/announcement", { method: "PUT", body: JSON.stringify({ text }) });
    $("ntInput").value = "";
    $("ntCount").textContent = "0/240";
    $("ntInput").blur();
    renderNoticeAdmin(res.announcement);
    toast(text ? "Everyone will see it" : "Notice taken down", "ok", text ? "Notice posted" : "Done");
  } catch (err) {
    toast(err.message, "error");
  }
}
on("ntInput", "input", () => setText("ntCount", `${$("ntInput").value.length}/240`));
on("ntForm", "submit", (e) => {
  e.preventDefault();
  const text = $("ntInput").value.trim();
  if (text) postNotice(text);
});
on("ntEdit", "click", () => {
  $("ntInput").value = notice?.text || "";
  setText("ntCount", `${$("ntInput").value.length}/240`);
  $("ntForm").classList.remove("hidden");
  $("ntInput").focus();
});
on("ntRemove", "click", async () => {
  const ok = await showDialog({ title: "Take the notice down?", message: "Members won't see it any more.", icon: "trash", tone: "danger", confirmText: "Take down" });
  if (ok) postNotice("");
});

// ---------- This week / this month ----------
let insRange = "week";
let insAt = 0;
const DAY3 = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
function delta(now, before) {
  if (!before) return now ? `<em class="up">New</em>` : "";
  const pct = Math.round(((now - before) / before) * 100);
  if (!pct) return `<em>Same as last ${insRange}</em>`;
  return `<em class="${pct > 0 ? "up" : "down"}">${pct > 0 ? "▲" : "▼"} ${Math.abs(pct)}% vs last ${insRange}</em>`;
}
async function renderInsights(force = false) {
  const body = $("insBody");
  if (!body || (!force && Date.now() - insAt < 30000)) return;
  insAt = Date.now();
  let d;
  try {
    d = await api(`/api/insights?range=${insRange}`);
  } catch {
    body.innerHTML = `<p class="ins-wait">Couldn't load this right now.</p>`;
    return;
  }
  const maxDay = Math.max(1, ...d.byWeekday);
  const busiest = d.byWeekday.indexOf(Math.max(...d.byWeekday));
  const split = d.men + d.women;
  const menPct = split ? Math.round((d.men / split) * 100) : 50;
  body.innerHTML = `
    <div class="ins-stats">
      <div class="ins-stat"><strong>${d.visits}</strong><span>visits</span>${delta(d.visits, d.prevVisits)}</div>
      <div class="ins-stat"><strong>${d.members}</strong><span>people came</span>${delta(d.members, d.prevMembers)}</div>
      <div class="ins-stat"><strong>${fmtSpan(d.avgMinutes)}</strong><span>a visit, on average</span></div>
      <div class="ins-stat"><strong>${d.newMembers}</strong><span>new ${d.newMembers === 1 ? "member" : "members"}</span>${d.newNames.length ? `<em>${d.newNames.map(escapeHtml).join(", ")}${d.newMembers > d.newNames.length ? "…" : ""}</em>` : ""}</div>
    </div>
    <div class="ins-days">
      <span class="ins-k">${d.visits ? `Busiest day: <b>${DAY3[busiest]}</b>${d.peakHour != null ? ` · busiest hour: <b>${hourLabel(d.peakHour)}</b>` : ""}` : "No visits yet"}</span>
      <div class="ins-bars">${d.byWeekday
        .map((n, i) => `<div class="${i === busiest && n ? "top" : ""}" title="${DAY3[i]}: ${n} ${n === 1 ? "visit" : "visits"}"><span>${n || ""}</span><i style="height:${n ? Math.max(10, Math.round((n / maxDay) * 100)) : 0}%"></i><em>${DAY3[i][0]}</em></div>`)
        .join("")}</div>
    </div>
    <div class="ins-split">
      <span class="ins-k">Men and women</span>
      <div class="ins-splitbar"><i class="m" style="width:${menPct}%"></i><i class="f" style="width:${100 - menPct}%"></i></div>
      <div class="ins-legend"><span><b class="m"></b>${d.men} men</span><span><b class="f"></b>${d.women} women</span></div>
    </div>
    ${d.regulars.length ? `<div class="ins-regs"><span class="ins-k">Regulars</span><ol>${d.regulars
      .map((r, i) => `<li><span class="ins-rank">${i + 1}</span><a href="/members?open=${r.id}">${escapeHtml(r.name)}</a><b>${r.days} ${r.days === 1 ? "day" : "days"}</b></li>`)
      .join("")}</ol></div>` : ""}`;
}
document.querySelectorAll(".ins-tabs [data-range]").forEach((b) =>
  b.addEventListener("click", () => {
    insRange = b.dataset.range;
    document.querySelectorAll(".ins-tabs [data-range]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderInsights(true);
  })
);

// Things only an admin can fix: members who can't get in because their hours aren't set
let todoAt = 0;
async function renderTodo() {
  const box = $("dashTodo");
  if (!box || Date.now() - todoAt < 4000) return;
  todoAt = Date.now();
  try {
    const { students } = await api("/api/students?q=");
    const n = students.filter((s) => (s.role || "student") === "student" && !s.gender && !s.is_banned).length;
    box.classList.toggle("hidden", !n);
    if (n) box.innerHTML = `<div><strong>${n} ${n === 1 ? "member has" : "members have"} no gym hours</strong><span>The gate won't let them in until you set Male or Female.</span></div><a href="/members?show=nohours">Fix</a>`;
  } catch {
    box.classList.add("hidden");
  }
}

// ---------- Gym hours editor (Settings) ----------
// Each editor keeps its hidden input in the server's "HH:MM-HH:MM,HH:MM-HH:MM" format.
function to12h(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function initSlotEditor(editor) {
  const hidden = $(editor.dataset.target);
  const rows = editor.querySelector(".se-rows");
  const sum = editor.querySelector(".se-sum");

  const sync = () => {
    const parts = [];
    let total = 0;
    rows.querySelectorAll(".se-row").forEach((row) => {
      const [from, to] = row.querySelectorAll("input");
      const ok = from.value && to.value && from.value < to.value;
      row.classList.toggle("invalid", Boolean(from.value && to.value && !ok));
      if (ok) {
        parts.push(`${from.value}-${to.value}`);
        const [fh, fm] = from.value.split(":").map(Number);
        const [th, tm] = to.value.split(":").map(Number);
        total += th * 60 + tm - (fh * 60 + fm);
      }
    });
    hidden.value = parts.join(",");
    sum.textContent = parts.length ? `${Math.floor(total / 60)}h${total % 60 ? ` ${total % 60}m` : ""} a day` : "Closed";
  };

  const addRow = (from = "", to = "") => {
    const row = document.createElement("div");
    row.className = "se-row";
    row.innerHTML = `
      <input type="time" value="${from}" aria-label="From" step="300" />
      <span class="se-dash">to</span>
      <input type="time" value="${to}" aria-label="To" step="300" />
      <button type="button" class="se-remove" aria-label="Remove slot">&times;</button>
      <span class="se-err">End time must be after start time</span>`;
    row.querySelectorAll("input").forEach((i) => i.addEventListener("input", sync));
    row.querySelector(".se-remove").addEventListener("click", () => {
      row.remove();
      sync();
    });
    rows.appendChild(row);
    sync();
    return row;
  };

  rows.innerHTML = "";
  String(hidden.value || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .forEach((pair) => {
      const [from, to] = pair.split("-").map((t) => t.trim().padStart(5, "0"));
      addRow(from, to);
    });
  if (!rows.children.length) addRow();
  sync();

  if (!editor.dataset.bound) {
    editor.dataset.bound = "1";
    editor.querySelector(".se-add").addEventListener("click", () => {
      const last = [...rows.querySelectorAll(".se-row input:last-of-type")].pop()?.value || "";
      addRow(last, "").querySelector("input").focus();
    });
  }
}

// Google sign-in: show a status line; the raw config only when editing
function renderFirebaseStatus(cfg) {
  const ok = Boolean(cfg?.apiKey && cfg?.projectId);
  $("fbStatusDot").className = `status-dot ${ok ? "open" : "closed"}`;
  setText("fbStatusTitle", ok ? "Connected" : "Not set up");
  setText(
    "fbStatusSub",
    ok ? `Firebase project ${cfg.projectId}` : "Add your Firebase project so students can sign in with Google."
  );
  setText("fbEditBtn", ok ? "Edit" : "Set up");
  $("fbFields").classList.toggle("hidden", ok);
}
on("fbEditBtn", "click", () => {
  const fields = $("fbFields");
  const opening = fields.classList.contains("hidden");
  fields.classList.toggle("hidden", !opening);
  setText("fbEditBtn", opening ? "Done" : "Edit");
});

function initSlotEditors() {
  document.querySelectorAll(".slot-editor").forEach(initSlotEditor);
}

// ---------- Unsaved-changes bar (Settings) ----------
function setDirty(on) {
  $("adminSettingsForm")?.classList.toggle("dirty", on);
  if (!on && $("settingsMsg")) $("settingsMsg").className = "hidden";
}
const settingsForm = $("adminSettingsForm");
if (settingsForm) {
  settingsForm.addEventListener("input", () => setDirty(true));
  settingsForm.addEventListener("change", () => setDirty(true));
  settingsForm.addEventListener("click", (e) => {
    if (e.target.closest(".se-add, .se-remove")) setDirty(true);
  });
}
on("discardSettingsBtn", "click", async () => {
  setDirty(false);
  latestSnapshot = await api("/api/status").catch(() => latestSnapshot);
  renderAdminView();
});

// ---------- Only admins get in ----------
async function renderAdminView() {
  let authData = null;
  try {
    authData = await api("/api/auth/me");
  } catch {
    // ignore
  }
  unlocked = Boolean(authData?.isAdmin);

  $("adminLockBox").classList.toggle("hidden", unlocked);
  $("adminDashboard").classList.toggle("hidden", !unlocked);
  $("addToggle")?.classList.toggle("hidden", !unlocked);
  if (!unlocked) {
    if (authData?.user) setText("lockText", `${authData.user.email} isn't an admin. Ask an admin to change your role.`);
    return;
  }

  if (latestSnapshot) renderDashboard(latestSnapshot);

  if (PAGE === "settings") {
    const snap = latestSnapshot || (await api("/api/status").catch(() => null));
    if (snap) {
      $("setGymName").value = snap.gymName;
      $("setMaxCap").value = snap.maxCapacity > 0 ? snap.maxCapacity : "";
      if (snap.timing) {
        $("setMaleSlots").value = snap.timing.maleSlotsRaw || "";
        $("setFemaleSlots").value = snap.timing.femaleSlotsRaw || "";
        $("setEnforceTiming").checked = Boolean(snap.timing.enforceGenderTiming);
      }
    }
    if (authData?.firebaseConfig) {
      $("setFbApiKey").value = authData.firebaseConfig.apiKey || "";
      $("setFbAuthDomain").value = authData.firebaseConfig.authDomain || "";
      $("setFbProjectId").value = authData.firebaseConfig.projectId || "";
    }
    if (authData?.adminEmails) $("setAdminEmails").value = authData.adminEmails.join(", ");
    renderFirebaseStatus(authData?.firebaseConfig);
    initSlotEditors();
  }

  if (PAGE === "members") {
    await loadAdminStudents();
    const openId = Number(new URLSearchParams(location.search).get("open"));
    if (openId) openMember(openId);
    if (window.location.hash === "#add") {
      openAdd(true);
    }
  }
}

// ---------- Members ----------
const FILTERS = [
  ["all", "Everyone", () => true],
  ["inside", "Inside", (m) => m.is_inside],
  ["nohours", "No hours set", (m) => !m.gender && (m.role || "student") === "student"],
  ["gymstaff", "Staff", (m) => m.member_type === "staff" && (m.role || "student") === "student"],
  ["team", "Guards & admins", (m) => (m.role || "student") !== "student"],
  ["banned", "Banned", (m) => m.is_banned],
];
let showing = new URLSearchParams(location.search).get("show") || "all";
if (!FILTERS.some(([k]) => k === showing)) showing = "all";
let members = [];
let membersId = 0;

async function loadAdminStudents() {
  const list = $("memberList");
  if (!list) return;
  const id = ++membersId;
  const q = $("adminStudentSearch").value.trim();
  try {
    const data = await api(`/api/students?q=${encodeURIComponent(q)}`);
    if (id !== membersId) return;
    members = data.students;
    renderMembers();
  } catch (err) {
    if (id === membersId) list.innerHTML = `<li class="lv-empty"><strong>${escapeHtml(err.message)}</strong></li>`;
  }
}

let renderLater = false;
function renderMembers() {
  const list = $("memberList");
  // Someone checking in redraws this list; not while a menu in it is open
  if (document.activeElement?.matches?.("#memberList select")) {
    renderLater = true;
    return;
  }
  renderLater = false;
  $("memberFilters").innerHTML = FILTERS.map(([key, label, test]) => {
    const n = members.filter(test).length;
    return key === "all" || n || key === showing ? `<button type="button" data-show="${key}" class="${key === showing ? "on" : ""}" aria-pressed="${key === showing}">${label} <span>${n}</span></button>` : "";
  }).join("");
  const rows = members.filter(FILTERS.find(([k]) => k === showing)[2]);
  if (!rows.length) {
    list.innerHTML = `<li class="lv-empty">${mascot("curious", { size: 150 })}<strong>No one here.</strong></li>`;
    return;
  }
  const guard = (m) => m.role === "gatekeeper";
  const opts = (pairs, now) => pairs.map(([v, l]) => `<option value="${v}" ${v === now ? "selected" : ""}>${l}</option>`).join("");
  list.innerHTML = rows
    .map((m) => {
      const name = escapeHtml(m.name);
      const tag = m.is_banned ? `<b class="tag banned">Banned</b>` : m.is_inside ? `<b class="tag inside">Inside</b>` : m.member_type === "staff" && !guard(m) ? `<b class="tag staff">Staff</b>` : "";
      return `<li class="${m.is_banned ? "is-banned" : ""}" data-id="${m.id}">
        <div class="mb-top">${face(m.name, m.has_photo ? `/api/students/${m.id}/photo?v=${encodeURIComponent(m.photo_v)}` : "")}
          <div class="who"><strong>${name}</strong><span>${guard(m) || m.member_type === "staff" ? escapeHtml(m.email || "") : `${/^\d{9}$/.test(m.roll_no) ? escapeHtml(m.roll_no) : "Roll number not set"}${m.branch ? ` · ${escapeHtml(m.branch)}` : ""}`}</span>
            <span>${guard(m) ? "Lets people in" : `${m.total_visits} ${Number(m.total_visits) === 1 ? "visit" : "visits"}`}${m.is_banned && m.ban_reason ? ` · ${escapeHtml(m.ban_reason)}` : ""}</span></div>
          ${tag}
          <button type="button" class="dots-btn" aria-label="More actions for ${name}" aria-haspopup="menu" aria-expanded="false"
            data-id="${m.id}" data-name="${name}" data-roll="${escapeHtml(m.roll_no)}" data-role="${escapeHtml(m.role || "student")}" data-type="${m.member_type === "staff" ? "staff" : "student"}" data-banned="${m.is_banned ? 1 : 0}">
            <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/></svg>
          </button></div>
        <div class="mb-sets ${guard(m) ? "one" : ""}">
          <label class="${m.gender || (m.role || "student") !== "student" ? "" : "need"} ${guard(m) ? "hidden" : ""}"><span>Hours</span><select data-set="gender" data-id="${m.id}" aria-label="Gym hours for ${name}">${opts([["", "Not set"], ["Male", "Male"], ["Female", "Female"]], m.gender || "")}</select></label>
          <label class="${(m.role || "student") === "student" ? "" : "staff"}"><span>Role</span><select data-set="role" data-id="${m.id}" ${m.locked ? "disabled" : ""} aria-label="Role for ${name}">${opts(Object.entries(ROLES).map(([k, r]) => [k, r.name]), m.role || "student")}</select></label>
        </div>
        <p class="mb-note"><b>${roleInfo(m.role).name}:</b> ${roleInfo(m.role).can}</p>
        ${m.locked ? `<p class="mb-note">${m.locked === "self" ? "This is you. Another admin can change your role." : "Always an admin: this email is on the list in Settings."}</p>` : ""}
      </li>`;
    })
    .join("");
}

on("memberFilters", "click", (e) => {
  const b = e.target.closest("[data-show]");
  if (!b) return;
  showing = b.dataset.show;
  renderMembers();
});
on("memberList", "focusout", () => {
  if (renderLater) setTimeout(renderMembers, 0);
});
on("memberList", "change", (e) => {
  const sel = e.target.closest("[data-set]");
  if (!sel) return;
  sel.blur();
  sel.disabled = true; // until the server has answered
  (sel.dataset.set === "role" ? changeRole : changeGender)(Number(sel.dataset.id), sel.value);
});

function openAdd(open) {
  $("add")?.classList.toggle("hidden", !open);
  if (open) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    $("adminAddStudentForm").querySelector("input").focus({ preventScroll: true });
  }
}
// Staff need a name and a Google account, nothing else
const addRole = $("adminAddStudentForm")?.querySelector("[name=role]");
function fitAddForm() {
  const staff = addRole.value !== "student";
  document.querySelectorAll("#add .for-student").forEach((el) => {
    el.classList.toggle("hidden", staff);
    el.querySelectorAll("input, select").forEach((f) => (f.disabled = staff));
  });
  setText("addEmailLabel", staff ? "Google email" : "College email");
  $("adminAddStudentForm").querySelector("[name=email]").placeholder = staff ? "name@gmail.com" : "name@iiitnr.edu.in";
  setText(
    "addNote",
    addRole.value === "gatekeeper"
      ? "Guards only see Scan and Inside. Any Google account works."
      : staff
      ? "Admins can change everything. Any Google account works."
      : "They can sign in right away with their college email."
  );
}
addRole?.addEventListener("change", fitAddForm);

on("addToggle", "click", () => openAdd($("add").classList.contains("hidden")));
on("addClose", "click", () => openAdd(false));

async function setMemberType(id, name, member_type) {
  try {
    await api(`/api/students/${id}`, { method: "PATCH", body: JSON.stringify({ member_type }) });
    toast(`${name} is now ${member_type === "staff" ? "staff" : "a student"}`);
    await Promise.all([loadAdminStudents(), refresh()]);
  } catch (err) {
    toast(err.message, "error");
  }
}

async function changeGender(id, gender) {
  try {
    await api(`/api/students/${id}`, { method: "PATCH", body: JSON.stringify({ gender }) });
    toast(gender ? `Hours set to ${gender}` : "Hours cleared");
    await Promise.all([loadAdminStudents(), refresh()]);
  } catch (err) {
    toast(err.message, "error");
    loadAdminStudents();
  }
}

async function changeRole(id, role) {
  const name = members.find((m) => m.id === id)?.name || "this person";
  if (role === "admin") {
    const ok = await showDialog({
      title: `Make ${name} an admin?`,
      message: "They can change members, hours and settings. They keep their own gym pass too.",
      icon: "shield",
      confirmText: "Make admin",
    });
    if (!ok) return renderMembers();
  }
  try {
    await api(`/api/students/${id}`, { method: "PATCH", body: JSON.stringify({ role }) });
    toast(`${name} is now ${roleInfo(role).a}`);
    await Promise.all([loadAdminStudents(), loadRoleNav(), refresh()]);
  } catch (err) {
    toast(err.message, "error");
    loadAdminStudents();
  }
}

on("adminStudentSearch", "input", loadAdminStudents);

async function toggleBan(id, name, currentlyBanned) {
  let banReason = "";
  if (!currentlyBanned) {
    const reason = await showDialog({
      title: `Ban ${name}?`,
      message: "They won't be able to check in at the gate until you unban them.",
      icon: "ban",
      tone: "danger",
      input: {
        placeholder: "Reason (optional)",
        chips: ["Rule violation", "Misbehaviour", "Equipment damage", "Shared their pass"],
      },
      confirmText: "Ban member",
    });
    if (reason === null) return;
    banReason = reason;
  } else {
    const ok = await showDialog({
      title: `Unban ${name}?`,
      message: "They'll be able to check in at the gate again.",
      icon: "unlock",
      confirmText: "Unban",
    });
    if (!ok) return;
  }
  try {
    await api(`/api/students/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_banned: !currentlyBanned, ban_reason: banReason }),
    });
    toast(currentlyBanned ? `${name} can use the gym again` : `${name} is banned`);
    await Promise.all([loadAdminStudents(), refresh()]);
  } catch (err) {
    toast(err.message, "error");
  }
}

async function deleteStudent(id, name, rollNo) {
  const ok = await showDialog({
    title: `Delete ${name}?`,
    message: `This removes ${rollNo} and all of their visit history. This can't be undone.`,
    icon: "trash",
    tone: "danger",
    confirmText: "Delete",
  });
  if (!ok) return;
  try {
    await api(`/api/students/${id}`, { method: "DELETE" });
    toast(`${name} was deleted`);
    await Promise.all([loadAdminStudents(), refresh()]);
  } catch (err) {
    toast(err.message, "error");
  }
}

// ---------- One member, in full ----------
let openMemberId = null;
const fmtDay = (iso) => {
  const d = new Date(String(iso).replace(" ", "T"));
  return `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
};
const GOALS = { strength: "Get stronger", muscle: "Build muscle", fat_loss: "Lose fat", fitness: "Stay fit", endurance: "Endurance" };
async function openMember(id) {
  openMemberId = id;
  const sheet = $("memberSheet");
  const panel = $("mdPanel");
  sheet.classList.remove("hidden");
  document.documentElement.classList.add("ob-lock");
  requestAnimationFrame(() => sheet.classList.add("open"));
  panel.innerHTML = `<div class="md-loading">${mascot("curious", { size: 120 })}<span>Loading…</span></div>`;
  let d;
  try {
    d = await api(`/api/students/${id}/details`);
  } catch (err) {
    panel.innerHTML = `<div class="md-loading"><span>${escapeHtml(err.message)}</span><button type="button" class="md-btn" data-md-close>Close</button></div>`;
    return;
  }
  if (openMemberId !== id) return;
  const m = d.member;
  const s = d.stats;
  const staff = m.member_type === "staff";
  const guard = m.role === "gatekeeper";
  const name = escapeHtml(m.name);
  // This week, Monday first
  const trained = new Set(d.days.map((x) => x.date));
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const pad = (n) => String(n).padStart(2, "0");
  const week = ["M", "T", "W", "T", "F", "S", "S"]
    .map((l, i) => {
      const x = new Date(monday);
      x.setDate(monday.getDate() + i);
      const key = `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
      return `<span class="${trained.has(key) ? "on" : ""} ${x.toDateString() === today.toDateString() ? "today" : ""}">${l}</span>`;
    })
    .join("");
  const tags = [
    m.is_banned ? `<b class="tag banned">Banned</b>` : "",
    s.isInside ? `<b class="tag inside">Inside now</b>` : "",
    staff ? `<b class="tag staff">Staff</b>` : "",
    m.role !== "student" ? `<b class="tag role">${roleInfo(m.role).name}</b>` : "",
  ].join("");
  const visits = d.visits
    .map((v) => {
      const out = v.exit_time;
      const why = v.exit_method === "AUTO" ? "forgot to scan out" : v.exit_method === "CLOSE" ? "gym closed" : out && (v.duration_minutes || 0) < 2 ? "double scan" : "";
      return `<li><div><strong>${fmtDay(v.entry_time)}</strong><span>${escapeHtml(fmtTime(v.entry_time))}${out ? ` – ${escapeHtml(fmtTime(out))}` : ""}${why ? ` · ${why}` : ""}</span></div><em class="${out ? "" : "in"}">${out ? fmtSpan(v.duration_minutes ?? 0) : "Inside"}</em></li>`;
    })
    .join("");
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const days = String(m.training_days || "").split(",").filter(Boolean).map((n) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][n - 1]).join(", ");
  panel.innerHTML = `
    <div class="md-top">
      <button type="button" class="md-x" data-md-close aria-label="Close">${icon("x")}</button>
    </div>
    <div class="md-hero">
      <span class="md-face">${m.photo ? `<img src="${escapeHtml(m.photo)}" alt="" />` : escapeHtml(initials(m.name))}</span>
      <h2 id="mdName">${name}</h2>
      <p>${guard || staff ? escapeHtml(m.email || "") : `${escapeHtml(m.roll_no)}${m.branch ? ` · ${escapeHtml(m.branch)}` : ""}`}</p>
      <div class="md-tags">${tags}</div>
    </div>
    ${guard ? "" : `
    <div class="md-stats">
      <div><strong>${s.totalDays}</strong><span>days trained</span></div>
      <div><strong>${s.currentStreak}</strong><span>day streak</span></div>
      <div><strong>${fmtSpan(s.totalMinutes)}</strong><span>in the gym</span></div>
      <div><strong>${fmtSpan(s.avgMinutes)}</strong><span>a visit</span></div>
    </div>
    <div class="md-week"><span class="md-k">This week · ${s.thisWeekDays} of ${s.weeklyTarget || 3} days</span><div>${week}</div></div>`}
    <dl class="md-info">
      ${row("Email", escapeHtml(m.email || "–"))}
      ${row("Phone", escapeHtml(m.phone || "Not added"))}
      ${guard ? "" : row("Hours", escapeHtml(m.gender || "Not set"))}
      ${guard ? "" : row("Gym days", escapeHtml(days || "Not chosen"))}
      ${guard || !m.goal ? "" : row("Goal", escapeHtml(GOALS[m.goal] || m.goal))}
      ${row("Last visit", d.lastVisit ? `${fmtDay(d.lastVisit)}, ${escapeHtml(fmtTime(d.lastVisit))}` : "Never")}
      ${row("Joined", m.created_at ? fmtDay(m.created_at) : "–")}
      ${m.is_banned && m.ban_reason ? row("Ban reason", escapeHtml(m.ban_reason)) : ""}
    </dl>
    ${guard ? "" : `<h3 class="md-h">Recent visits</h3>${visits ? `<ul class="md-visits">${visits}</ul>` : `<p class="md-none">No visits yet.</p>`}`}
    <div class="md-actions">
      ${guard ? "" : `<a class="md-btn" href="/?roll=${encodeURIComponent(m.roll_no)}">${icon("pass")}<span>View pass</span></a>`}
      <button type="button" class="md-btn" data-md-ban>${icon(m.is_banned ? "unlock" : "ban")}<span>${m.is_banned ? "Unban" : "Ban"}</span></button>
      ${m.locked === "self" ? "" : `<button type="button" class="md-btn danger" data-md-delete>${icon("trash")}<span>Delete</span></button>`}
    </div>`;
  panel.querySelector("[data-md-ban]")?.addEventListener("click", async () => {
    await toggleBan(m.id, m.name, Boolean(m.is_banned));
    if (openMemberId === m.id) openMember(m.id);
  });
  panel.querySelector("[data-md-delete]")?.addEventListener("click", async () => {
    await deleteStudent(m.id, m.name, m.roll_no);
    if (!members.some((x) => x.id === m.id)) closeMember();
  });
}
function closeMember() {
  openMemberId = null;
  const sheet = $("memberSheet");
  if (!sheet || sheet.classList.contains("hidden")) return;
  sheet.classList.remove("open");
  document.documentElement.classList.remove("ob-lock");
  setTimeout(() => sheet.classList.add("hidden"), 260);
}
$("memberSheet")?.addEventListener("click", (e) => {
  if (e.target.closest("[data-md-close]")) closeMember();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMember();
});
// Tap a member's face or name to open them
$("memberList")?.addEventListener("click", (e) => {
  if (e.target.closest("button, select, label, a")) return;
  const li = e.target.closest("li[data-id]");
  if (li) openMember(Number(li.dataset.id));
});

// Three-dot menu on each member row
$("memberList")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".dots-btn");
  if (!btn) return;
  const { id, name, roll, role, banned, type } = btn.dataset;
  const isBanned = banned === "1";
  const toType = type === "staff" ? "student" : "staff";
  openActionMenu(btn, [
    { label: "See details", icon: "user", onClick: () => openMember(Number(id)) },
    ...(role === "gatekeeper" ? [] : [{ label: "View pass", icon: "pass", href: `/?roll=${encodeURIComponent(roll)}` }]),
    ...(role === "gatekeeper" ? [] : [{ label: toType === "staff" ? "Mark as staff" : "Mark as student", icon: "user", onClick: () => setMemberType(Number(id), name, toType) }]),
    {
      label: isBanned ? "Unban" : "Ban",
      icon: isBanned ? "unlock" : "ban",
      onClick: () => toggleBan(Number(id), name, isBanned),
    },
    { label: "Delete member", icon: "trash", tone: "danger", onClick: () => deleteStudent(Number(id), name, roll) },
  ]);
});

on("adminAddStudentForm", "submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const msg = $("adminAddMsg");
  msg.className = "hidden";
  const payload = Object.fromEntries(new FormData(form).entries());
  try {
    const res = await api("/api/students", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    form.reset();
    fitAddForm();
    openAdd(false);
    toast(res.existed ? `${res.student.name} is now ${roleInfo(res.student.role).a}` : `${res.student.name} can sign in now`);
    await Promise.all([loadAdminStudents(), refresh()]);
  } catch (err) {
    msg.className = "error-text";
    msg.textContent = err.message;
  }
});

on("adminSettingsForm", "submit", async (e) => {
  e.preventDefault();
  const msg = $("settingsMsg");
  msg.className = "hidden";
  if (document.querySelector(".se-row.invalid")) {
    msg.className = "error-text";
    msg.textContent = "Fix the highlighted time slots first.";
    return;
  }
  const gymName = $("setGymName").value.trim();
  const maxCapacity = Number($("setMaxCap").value) || 0;
  const firebaseApiKey = $("setFbApiKey").value.trim();
  const firebaseAuthDomain = $("setFbAuthDomain").value.trim();
  const firebaseProjectId = $("setFbProjectId").value.trim();
  const adminEmails = $("setAdminEmails").value.trim();
  const maleSlots = $("setMaleSlots").value.trim();
  const femaleSlots = $("setFemaleSlots").value.trim();
  const enforceGenderTiming = $("setEnforceTiming").checked;

  try {
    await api("/api/settings", {
      method: "PATCH",
      body: JSON.stringify({
        gymName,
        maxCapacity,
        firebaseApiKey,
        firebaseAuthDomain,
        firebaseProjectId,
        adminEmails,
        maleSlots,
        femaleSlots,
        enforceGenderTiming,
      }),
    });
    msg.className = "hidden";
    setDirty(false);
    toast("Settings saved");
    refresh();
  } catch (err) {
    msg.className = "error-text";
    msg.textContent = err.message;
  }
});

renderAdminView();
