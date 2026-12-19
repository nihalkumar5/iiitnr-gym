import {
  $,
  api,
  escapeHtml,
  face,
  fmtSpan,
  fmtTime,
  initShell,
  openActionMenu,
  showDialog,
  toast,
} from "/shared.js?v=21";
import { mascot, setMood } from "/mascot.js?v=21";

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
  if (snap.totalStudents !== undefined) {
    setText("admTotalStudents", snap.totalStudents);
    setText("admInside", snap.insideCount);
    setText("admToday", snap.todayVisits);
    setText("admBanned", snap.bannedCount);
    renderDashboard(snap);
  }
  if (unlocked && PAGE === "members") loadAdminStudents();
});

// ---------- Dashboard ----------
function renderDashboard(snap) {
  if (PAGE !== "admin") return;
  const now = new Date();
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  setText("dashDate", `${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]}`);

  // How full the gym is right now: one peg per person it can hold
  const cap = snap.maxCapacity || 40;
  const inside = snap.insideList || [];
  const n = snap.insideCount || 0;
  const pct = Math.min(100, Math.round((n / cap) * 100));
  setText("dashCap", `of ${cap} inside`);
  const t = snap.timing;
  const closed = !t || t.activeSession === "Closed";
  const until = t?.activeRange ? String(t.activeRange).split(/\s*[–-]\s*/).pop() : "";
  setText("dashHeroSub", n >= cap ? "It's full. No more room." : pct >= 75 ? `Busy, only ${cap - n} spots left` : pct >= 40 ? `Filling up, ${cap - n} spots left` : closed && !n ? "Lights off, all quiet" : `Plenty of room, ${cap - n} spots left`);
  setText("dashHeroSession", closed ? "Closed now" : `${t.activeSession === "Mixed" ? "Open to everyone" : `${t.activeSession} hours`}${until ? ` until ${until}` : ""}`);
  if ($("dashPegs")) {
    $("dashPegs").innerHTML =
      cap <= 60
        ? Array.from({ length: cap }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")
        : `<b><i style="width:${pct}%"></i></b>`;
    const mood = n >= cap ? "sad" : pct >= 75 ? "lift" : closed && !n ? "sleepy" : "happy";
    if (!$("dashRep").firstElementChild) $("dashRep").innerHTML = mascot(mood, { size: 148 });
    else setMood($("dashRep"), mood);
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
  if (unlocked) renderTodo();
}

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
      $("setMaxCap").value = snap.maxCapacity;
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
  ["staff", "Staff", (m) => (m.role || "student") !== "student"],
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

function renderMembers() {
  const list = $("memberList");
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
      const tag = m.is_banned ? `<b class="tag banned">Banned</b>` : m.is_inside ? `<b class="tag inside">Inside</b>` : "";
      return `<li class="${m.is_banned ? "is-banned" : ""}">
        <div class="mb-top">${face(m.name)}
          <div class="who"><strong>${name}</strong><span>${guard(m) ? escapeHtml(m.email || "") : `${escapeHtml(m.roll_no)}${m.branch ? ` · ${escapeHtml(m.branch)}` : ""}`}</span>
            <span>${guard(m) ? "Lets people in" : `${m.total_visits} ${Number(m.total_visits) === 1 ? "visit" : "visits"}`}${m.is_banned && m.ban_reason ? ` · ${escapeHtml(m.ban_reason)}` : ""}</span></div>
          ${tag}
          <button type="button" class="dots-btn" aria-label="More actions for ${name}" aria-haspopup="menu" aria-expanded="false"
            data-id="${m.id}" data-name="${name}" data-roll="${escapeHtml(m.roll_no)}" data-role="${escapeHtml(m.role || "student")}" data-banned="${m.is_banned ? 1 : 0}">
            <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/></svg>
          </button></div>
        <div class="mb-sets ${guard(m) ? "one" : ""}">
          <label class="${m.gender || (m.role || "student") !== "student" ? "" : "need"} ${guard(m) ? "hidden" : ""}"><span>Hours</span><select data-set="gender" data-id="${m.id}" aria-label="Gym hours for ${name}">${opts([["", "Not set"], ["Male", "Male"], ["Female", "Female"]], m.gender || "")}</select></label>
          <label class="${(m.role || "student") === "student" ? "" : "staff"}"><span>Role</span><select data-set="role" data-id="${m.id}" aria-label="Role for ${name}">${opts([["student", "Student"], ["gatekeeper", "Gatekeeper"], ["admin", "Admin"]], m.role || "student")}</select></label>
        </div>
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
on("memberList", "change", (e) => {
  const sel = e.target.closest("[data-set]");
  if (!sel) return;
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
  try {
    await api(`/api/students/${id}`, { method: "PATCH", body: JSON.stringify({ role }) });
    toast(`Role changed to ${role[0].toUpperCase()}${role.slice(1)}`);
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

// Three-dot menu on each member row
$("memberList")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".dots-btn");
  if (!btn) return;
  const { id, name, roll, role, banned } = btn.dataset;
  const isBanned = banned === "1";
  openActionMenu(btn, [
    ...(role === "gatekeeper" ? [] : [{ label: "View pass", icon: "pass", href: `/?roll=${encodeURIComponent(roll)}` }]),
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
    toast(`${res.student.name} can sign in now`);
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
  const maxCapacity = Number($("setMaxCap").value);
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
