import {
  $,
  api,
  avatarColor,
  escapeHtml,
  fmtTime,
  getAdminPin,
  initials,
  initShell,
  openActionMenu,
  setAdminPin,
  showDialog,
  toast,
} from "/shared.js?v=21";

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

  // Hero: how full the gym is right now
  const cap = snap.maxCapacity || 40;
  const pct = Math.min(100, Math.round(((snap.insideCount || 0) / cap) * 100));
  setText("dashCap", `/ ${cap}`);
  if ($("dashBar")) $("dashBar").style.width = `${pct}%`;
  const crowd = snap.insideCount >= cap ? "Full" : pct >= 75 ? "Busy" : pct >= 40 ? "Moderate" : "Quiet";
  const t = snap.timing;
  const until = t?.activeRange ? String(t.activeRange).split(/\s*[–-]\s*/).pop() : "";
  setText("dashHeroSub", `${crowd} right now · ${pct}% full`);
  setText(
    "dashHeroSession",
    !t || t.activeSession === "Closed"
      ? "Closed"
      : `${t.activeSession === "Mixed" ? "Everyone" : `${t.activeSession} hours`}${until ? ` · until ${until}` : ""}`
  );

  // Check-ins per hour, 5 AM to 10 PM
  const counts = {};
  for (const v of snap.todayList || []) {
    const h = Number(String(v.entry_time).slice(11, 13));
    counts[h] = (counts[h] || 0) + 1;
  }
  const hours = Array.from({ length: 18 }, (_, i) => i + 5);
  const max = Math.max(1, ...hours.map((h) => counts[h] || 0));
  const label = (h) => (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? "a" : "p");
  const busiest = hours.reduce((a, h) => ((counts[h] || 0) > (counts[a] || 0) ? h : a), hours[0]);
  if ($("hourChart")) {
    $("hourChart").innerHTML = hours
      .map((h, i) => {
        const c = counts[h] || 0;
        const pct = Math.round((c / max) * 100);
        const cls = [h === now.getHours() ? "now" : "", c ? "" : "zero"].join(" ");
        return `<div class="hc-col ${cls}" title="${label(h)}: ${c} check-in${c === 1 ? "" : "s"}">
          <span class="hc-val">${c || ""}</span>
          <span class="hc-bar" style="--h:${Math.max(pct, 3)}%;--i:${i}"></span>
          <span class="hc-lbl">${h % 3 === 2 ? label(h) : ""}</span>
        </div>`;
      })
      .join("");
  }
  setText(
    "hourChartSub",
    snap.todayVisits ? `${snap.todayVisits} check-ins · busiest around ${label(busiest)}m` : "No check-ins yet today"
  );

  const inside = snap.insideList || [];
  setText("dashInsideSub", inside.length ? `${inside.length} of ${snap.maxCapacity}` : "Nobody inside");
  if ($("dashInsideList")) {
    $("dashInsideList").innerHTML = inside.length
      ? inside
          .slice(0, 6)
          .map(
            (r) => `<li>
              <span class="avatar" style="background:${avatarColor(r.name)}">${escapeHtml(initials(r.name))}</span>
              <span class="pl-mid"><strong>${escapeHtml(r.name)}</strong><small>${escapeHtml(r.roll_no)}</small></span>
              <span class="pl-time">since ${escapeHtml(fmtTime(r.entry_time))}</span>
            </li>`
          )
          .join("")
      : `<li class="pl-empty">The gym is empty right now.</li>`;
  }

  if ($("dashRecent")) {
    const recent = snap.recentVisits || [];
    $("dashRecent").innerHTML = recent.length
      ? recent
          .slice(0, 8)
          .map((v) => {
            const out = Boolean(v.exit_time);
            return `<li>
              <span class="act-ic ${out ? "out" : "in"}">${out ? "↗" : "↘"}</span>
              <span class="pl-mid"><strong>${escapeHtml(v.name)}</strong><small>${out ? `Checked out · ${v.duration_minutes ?? 0} min` : "Checked in"}</small></span>
              <span class="pl-time">${escapeHtml(fmtTime(out ? v.exit_time : v.entry_time))}</span>
            </li>`;
          })
          .join("")
      : `<li class="pl-empty">No activity yet.</li>`;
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
// Change the admin PIN in a dialog: current PIN, new PIN twice
on("changePinBtn", "click", async () => {
  const me = await api("/api/auth/me").catch(() => null);
  const googleAdmin = Boolean(me?.user) && me?.role === "admin";
  const fields = [
    ...(googleAdmin ? [] : [{ name: "current", label: "Current PIN", type: "password", inputmode: "numeric", maxlength: 8, mono: true }]),
    { name: "next", label: "New PIN", type: "password", inputmode: "numeric", maxlength: 8, mono: true, placeholder: "4 to 8 digits", autocomplete: "new-password" },
    { name: "again", label: "Repeat new PIN", type: "password", inputmode: "numeric", maxlength: 8, mono: true, autocomplete: "new-password" },
  ];
  const values = await showDialog({
    title: "Change admin PIN",
    message: "Anyone with this PIN can open the admin screens on a shared device.",
    icon: "key",
    fields,
    confirmText: "Change PIN",
    validate: async (v) => {
      if (!googleAdmin && !v.current) return "Enter the current PIN.";
      if (!/^\d{4,8}$/.test(v.next)) return "The new PIN must be 4 to 8 digits.";
      if (v.next !== v.again) return "The new PINs don't match.";
      try {
        await api("/api/admin/pin", {
          method: "POST",
          body: JSON.stringify({ currentPin: v.current || "", newPin: v.next }),
        });
        return null;
      } catch (err) {
        return err.message;
      }
    },
  });
  if (!values) return;
  // This device keeps working with the new PIN
  if (getAdminPin()) setAdminPin(values.next);
  toast("Admin PIN changed");
});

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

// ---------- Lock / unlock ----------
async function renderAdminView() {
  let authData = null;
  try {
    authData = await api("/api/auth/me");
  } catch {
    // ignore
  }
  unlocked = Boolean(getAdminPin() || authData?.isAdmin);

  $("adminLockBox").classList.toggle("hidden", unlocked);
  $("adminDashboard").classList.toggle("hidden", !unlocked);
  $("adminLockBtn")?.classList.toggle("hidden", !getAdminPin());
  if (!unlocked) return;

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
      $("add")?.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => $("adminAddStudentForm")?.querySelector("input")?.focus(), 400);
    }
  }
}

on("adminUnlockForm", "submit", async (e) => {
  e.preventDefault();
  const pin = $("adminPinInput").value.trim();
  const errEl = $("adminUnlockError");
  errEl.classList.add("hidden");
  try {
    await api("/api/admin/verify", { method: "POST", body: JSON.stringify({ pin }) });
    setAdminPin(pin);
    $("adminPinInput").value = "";
    await Promise.all([loadRoleNav(), refresh(), renderAdminView()]);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  }
});

on("adminLockBtn", "click", async () => {
  setAdminPin("");
  await api("/api/admin/lock", { method: "POST" }).catch(() => {});
  await loadRoleNav();
  renderAdminView();
});

// ---------- Members ----------
async function loadAdminStudents() {
  const tbody = $("adminStudentsBody");
  if (!tbody) return;
  const q = $("adminStudentSearch").value.trim();
  try {
    const data = await api(`/api/students?q=${encodeURIComponent(q)}`);
    if (!data.students.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">No students found.</td></tr>`;
      return;
    }
    tbody.innerHTML = data.students
      .map((s) => {
        const bg = avatarColor(s.name);
        const ini = initials(s.name);
        const role = s.role || "student";
        const gender = s.gender || "";
        const statusBadge = s.is_banned
          ? `<span class="badge badge-red" title="${escapeHtml(s.ban_reason || "")}">Banned</span>`
          : s.is_inside
          ? `<span class="badge badge-green">Inside</span>`
          : `<span class="badge badge-gray">Active</span>`;

        return `
        <tr>
          <td>
            <div class="member-cell">
              <div class="avatar" style="background:${bg}">${escapeHtml(ini)}</div>
              <div class="member-meta">
                <span class="member-name">${escapeHtml(s.name)}</span>
                <span class="member-sub">${escapeHtml(s.roll_no)}</span>
              </div>
            </div>
          </td>
          <td>${escapeHtml(s.branch || "-")}</td>
          <td>
            <select class="role-select" onchange="changeGender(${s.id}, this.value)">
              <option value="" ${gender === "" ? "selected" : ""}>Unset</option>
              <option value="Male" ${gender === "Male" ? "selected" : ""}>Male</option>
              <option value="Female" ${gender === "Female" ? "selected" : ""}>Female</option>
            </select>
          </td>
          <td>
            <select class="role-select" onchange="changeRole(${s.id}, this.value)">
              <option value="student" ${role === "student" ? "selected" : ""}>Student</option>
              <option value="gatekeeper" ${role === "gatekeeper" ? "selected" : ""}>Gatekeeper</option>
              <option value="admin" ${role === "admin" ? "selected" : ""}>Admin</option>
            </select>
          </td>
          <td class="tabular">${s.total_visits}</td>
          <td>${statusBadge}</td>
          <td class="row-actions">
            <button type="button" class="dots-btn" aria-label="More actions for ${escapeHtml(s.name)}" aria-haspopup="menu" aria-expanded="false"
              data-id="${s.id}" data-name="${escapeHtml(s.name)}" data-roll="${escapeHtml(s.roll_no)}" data-banned="${s.is_banned ? 1 : 0}">
              <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/></svg>
            </button>
          </td>
        </tr>`;
      })
      .join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">${escapeHtml(err.message)}</td></tr>`;
  }
}

window.changeGender = async function (id, gender) {
  try {
    await api(`/api/students/${id}`, { method: "PATCH", body: JSON.stringify({ gender }) });
    toast(gender ? `Hours set to ${gender}` : "Hours cleared");
    await Promise.all([loadAdminStudents(), refresh()]);
  } catch (err) {
    toast(err.message, "error");
    loadAdminStudents();
  }
};

window.changeRole = async function (id, role) {
  try {
    await api(`/api/students/${id}`, { method: "PATCH", body: JSON.stringify({ role }) });
    toast(`Role changed to ${role[0].toUpperCase()}${role.slice(1)}`);
    await Promise.all([loadAdminStudents(), loadRoleNav(), refresh()]);
  } catch (err) {
    toast(err.message, "error");
    loadAdminStudents();
  }
};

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
$("adminStudentsBody")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".dots-btn");
  if (!btn) return;
  const { id, name, roll, banned } = btn.dataset;
  const isBanned = banned === "1";
  openActionMenu(btn, [
    { label: "View pass", icon: "pass", href: `/?roll=${encodeURIComponent(roll)}` },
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
    msg.className = "success-text";
    msg.textContent = `Added ${res.student.roll_no}`;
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
  const newPin = $("setNewPin")?.value.trim() || "";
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
        ...(newPin ? { newPin } : {}),
        firebaseApiKey,
        firebaseAuthDomain,
        firebaseProjectId,
        adminEmails,
        maleSlots,
        femaleSlots,
        enforceGenderTiming,
      }),
    });
    if (newPin) setAdminPin(newPin);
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
