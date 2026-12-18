import { $, api, escapeHtml, initShell } from "/shared.js?v=21";
import { runOnboarding } from "/onboarding.js?v=21";
import { mascot, setMood } from "/mascot.js?v=21";

const state = {
  authUser: null,
  isAdmin: false,
  firebaseConfig: null,
  allowedDomain: "iiitnr.edu.in",
  firebaseAuthInstance: null,
  currentPassStudent: null,
  currentPassQrDataUrl: "",
  timing: null,
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// "5:30 PM – 9:00 PM" -> { start: 1050, end: 1260, startLabel, endLabel }
function parseSlot(label) {
  const parts = String(label).split(/\s*[–-]\s*/);
  const toMin = (t) => {
    const m = String(t).match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!m) return null;
    let h = Number(m[1]) % 12;
    if (m[3].toUpperCase() === "PM") h += 12;
    return h * 60 + Number(m[2]);
  };
  return { start: toMin(parts[0]), end: toMin(parts[1]), startLabel: parts[0], endLabel: parts[1] };
}

function nextOpening(slotLabels, nowMin) {
  const slots = slotLabels.map(parseSlot).filter((x) => x.start != null).sort((x, y) => x.start - y.start);
  if (!slots.length) return null;
  const current = slots.find((x) => nowMin >= x.start && nowMin < x.end);
  if (current) return { now: true, slot: current };
  const later = slots.find((x) => x.start > nowMin);
  return later ? { now: false, today: true, slot: later } : { now: false, today: false, slot: slots[0] };
}

function renderHeader() {
  const now = new Date();
  $("homeDate").textContent = `${DAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`;
  const name = state.currentPassStudent?.name || state.authUser?.name || "";
  if (state.authUser) {
    const h = now.getHours();
    const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    $("homeTitle").textContent = `Hi, ${name.split(/\s+/)[0] || "there"}`;
    $("homeSub").textContent = `${greet}. Here's your gym today.`;
  } else {
    $("homeTitle").textContent = "Welcome";
    $("homeSub").textContent = "Sign in to get your gym pass and track your training.";
  }
}

function renderStatus() {
  const snap = state.snap;
  const t = state.timing;
  if (!snap || !t) return;
  const student = state.currentPassStudent;
  const gender = student?.gender || "";
  const nowDate = new Date();
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const dot = $("hsDot");
  dot.className = "status-dot";

  const endOf = (range) => String(range || "").split(/\s*[–-]\s*/).pop();
  const allSlots = [...(t.maleSlots || []), ...(t.femaleSlots || [])];
  let title;
  let sub;
  if (t.activeSession === "Closed") {
    const next = nextOpening(allSlots, nowMin);
    title = "The gym is closed";
    sub = next ? `Opens ${next.today ? "today" : "tomorrow"} at ${next.slot.startLabel}` : "No hours set yet";
    dot.classList.add("closed");
  } else if (!gender || t.activeSession === "Mixed" || t.activeSession === gender || !t.enforceGenderTiming) {
    title = gender ? "Open for you now" : t.activeSession === "Mixed" ? "Open to everyone" : `Open · ${t.activeSession} hours`;
    sub = `Until ${endOf(t.activeRange)}`;
    dot.classList.add("open");
  } else {
    title = `${t.activeSession} hours right now`;
    sub = `Until ${endOf(t.activeRange)}`;
    dot.classList.add("other");
  }
  const pctNow = (snap.insideCount || 0) / (snap.maxCapacity || 40);
  const mood = dot.classList.contains("open") ? (pctNow >= 0.75 ? "curious" : "happy") : "sleepy";
  const slot = $("hsMascot");
  if (slot && !slot.firstElementChild) slot.innerHTML = mascot(mood, { size: 58 });
  else setMood(slot, mood);
  $("hsTitle").textContent = title;
  $("hsSub").textContent = sub;

  const inside = snap.insideCount || 0;
  const cap = snap.maxCapacity || 40;
  const pct = Math.min(100, Math.round((inside / cap) * 100));
  $("hsInside").textContent = inside;
  $("hsCap").textContent = `of ${cap} inside`;
  $("hsBar").style.width = `${pct}%`;
  $("hsCrowd").textContent = inside >= cap ? "Full" : pct >= 75 ? "Busy" : pct >= 40 ? "Moderate" : "Quiet";

  // Only the member's own hours once we know them; both sets for guests
  const yours = $("hsYours");
  const guestHours = $("guestHours");
  if (gender) {
    const slots = gender === "Male" ? t.maleSlots : t.femaleSlots;
    $("hsYourSlots").innerHTML = slots.length ? slots.map(escapeHtml).join("<br/>") : "Not set yet";
    const note = $("hsYourNote");
    const next = nextOpening(slots, nowMin);
    note.classList.toggle("on", Boolean(next?.now));
    note.textContent = !next
      ? ""
      : next.now
      ? "On now"
      : `Next ${next.today ? "" : "tomorrow "}${next.slot.startLabel}`;
    yours.classList.remove("hidden");
    guestHours.classList.add("hidden");
  } else {
    yours.classList.add("hidden");
    guestHours.classList.remove("hidden");
  }
  renderTip({ gender, t, nowMin, busy: pct >= 75 });
}

// Rep tells the member what to do right now, based on hours, crowd and today's visit
function renderTip({ gender, t, nowMin, busy }) {
  const box = $("repTip");
  if (!box) return;
  if (!state.currentPassStudent || !gender || document.body.classList.contains("is-landing")) {
    box.classList.add("hidden");
    return;
  }
  const slots = gender === "Female" ? t.femaleSlots : t.maleSlots;
  const next = nextOpening(slots, nowMin);
  const when = next ? `${next.today ? "today" : "tomorrow"} at ${next.slot.startLabel}` : "";
  let mood;
  let line;
  if (state.trainedToday) {
    mood = "proud";
    line = state.streak > 1 ? `${state.streak}-day streak! Great work today. Rest up and come back strong.` : "You trained today. That's how a streak starts!";
  } else if (next?.now) {
    mood = busy ? "curious" : "fired";
    line = busy ? "It's your hours, but it's busy right now. Maybe give it 20 minutes?" : "It's your hours and the gym is quiet. Perfect time to go!";
  } else if (t.activeSession === "Closed") {
    mood = "sleepy";
    line = when ? `The gym's closed. Your next session is ${when}.` : "The gym's closed right now.";
  } else {
    mood = "happy";
    line = when ? `Not your slot right now. Yours starts ${when}.` : "Not your slot right now.";
  }
  const slot = $("repTipMascot");
  if (!slot.firstElementChild) slot.innerHTML = mascot(mood, { size: 78 });
  else setMood(slot, mood);
  $("repTipText").textContent = line;
  box.classList.remove("hidden");
}

function renderSchedule(timing) {
  state.timing = timing;
  const grid = $("scheduleGrid");
  if (!grid || !timing) return;
  const isMaleNow = timing.activeSession === "Male" || timing.activeSession === "Mixed";
  const isFemaleNow = timing.activeSession === "Female" || timing.activeSession === "Mixed";

  grid.innerHTML = `
    <div class="slot-card ${isMaleNow ? "active-male" : ""}">
      <div class="slot-card-head">
        <span class="slot-card-title"><span class="slot-dot male"></span>Male</span>
        ${isMaleNow ? `<span class="badge badge-blue">Now</span>` : ""}
      </div>
      <div class="slot-times">${
        timing.maleSlots.length ? timing.maleSlots.map(escapeHtml).join("<br/>") : "Not set"
      }</div>
    </div>
    <div class="slot-card ${isFemaleNow ? "active-female" : ""}">
      <div class="slot-card-head">
        <span class="slot-card-title"><span class="slot-dot female"></span>Female</span>
        ${isFemaleNow ? `<span class="badge badge-rose">Now</span>` : ""}
      </div>
      <div class="slot-times">${
        timing.femaleSlots.length ? timing.femaleSlots.map(escapeHtml).join("<br/>") : "Not set"
      }</div>
    </div>
  `;

  if (state.currentPassStudent) {
    showPassCard(state.currentPassStudent, state.isInside);
  }
  renderStatus();
}

// ---- Pass sheet ----
let lastFocus = null;
function openPassSheet() {
  if (!state.currentPassStudent) return;
  const sheet = $("passSheet");
  lastFocus = document.activeElement;
  sheet.classList.add("open");
  sheet.setAttribute("aria-hidden", "false");
  document.documentElement.classList.add("ob-lock");
  setTimeout(() => sheet.querySelector(".sheet-close")?.focus({ preventScroll: true }), 50);
}
function closePassSheet() {
  const sheet = $("passSheet");
  if (!sheet.classList.contains("open")) return;
  sheet.classList.remove("open");
  sheet.setAttribute("aria-hidden", "true");
  document.documentElement.classList.remove("ob-lock");
  lastFocus?.focus?.({ preventScroll: true });
}
document.querySelectorAll("#passSheet [data-close]").forEach((el) => el.addEventListener("click", closePassSheet));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closePassSheet();
});
$("showPassBtn").addEventListener("click", openPassSheet);

let gymName = "IIIT-NR Gym";
let onboardingOpen = false;

async function loadWeekSummary() {
  const box = $("weekSummary");
  if (!box) return;
  try {
    const a = await api("/api/me/activity");
    const s = a.stats;
    const target = s.weeklyTarget || 3;
    const done = Math.min(s.thisWeekDays, 7);
    const trained = new Set(a.days.map((d) => d.date));
    const today = new Date();
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const pad = (n) => String(n).padStart(2, "0");
    const dots = ["M", "T", "W", "T", "F", "S", "S"]
      .map((label, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        const isToday = d.toDateString() === today.toDateString();
        return `<span class="wk-dot ${trained.has(key) ? "on" : ""} ${isToday ? "today" : ""}">${label}</span>`;
      })
      .join("");
    $("weekSummaryText").innerHTML = `<strong>${done}</strong> of ${target} days this week`;
    $("weekSummaryStreak").textContent = s.currentStreak
      ? `${s.currentStreak}-day streak`
      : "Start a streak today";
    $("weekSummaryDots").innerHTML = dots;
    box.classList.remove("hidden");
    state.streak = s.currentStreak;
    state.trainedToday = trained.has(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
    renderStatus();
  } catch {
    box.classList.add("hidden");
  }
}

async function maybeOnboard(data) {
  if (onboardingOpen || !data.user || !data.student || data.student.onboarded_at) return;
  onboardingOpen = true;
  if (!state.timing) {
    try {
      const snap = await api("/api/status");
      state.timing = snap.timing;
      gymName = snap.gymName || gymName;
    } catch {
      // hours just show as "Set by admin"
    }
  }
  runOnboarding({
    student: data.student,
    user: data.user,
    timing: state.timing,
    gymName,
    onDone: (saved) => {
      onboardingOpen = false;
      if (saved) {
        showPassCard(saved);
        renderHeader();
        renderStatus();
        openPassSheet();
      }
      loadWeekSummary();
    },
  });
}

const presetRollParam = new URLSearchParams(window.location.search).get("roll");
if ($("loginMascot")) $("loginMascot").innerHTML = mascot("excited", { size: 220, label: "Rep, the gym mascot" });

initShell("home", (snap) => {
  gymName = snap.gymName;
  state.snap = snap;
  $("passGymName").textContent = snap.gymName.toUpperCase();
  if (snap.timing) renderSchedule(snap.timing);
  renderHeader();
});

function showPassCard(student, isInside = false) {
  state.currentPassStudent = student;
  state.isInside = isInside;
  $("gymPassCard").classList.remove("hidden");
  $("showPassBtn").classList.remove("hidden");

  const strip = $("passHeaderStrip");
  strip.classList.remove("male", "female");
  if (student.gender === "Male") strip.classList.add("male");
  if (student.gender === "Female") strip.classList.add("female");

  const genderPart = student.gender ? ` · ${student.gender}` : "";
  $("passStudentName").textContent = student.name;
  $("passStudentMeta").textContent = `${student.roll_no}${student.branch ? ` · ${student.branch}` : ""}${genderPart}`;

  const badge = $("passStatusBadge");
  const t = state.timing;
  if (student.is_banned) {
    badge.className = "badge badge-red";
    badge.textContent = "Banned";
  } else if (isInside) {
    badge.className = "badge badge-blue";
    badge.textContent = "Inside";
  } else if (t && t.enforceGenderTiming && student.gender) {
    const allowedNow = t.activeSession === "Mixed" || t.activeSession === student.gender;
    if (allowedNow) {
      badge.className = "badge badge-green";
      badge.textContent = "Open now";
    } else {
      badge.className = "badge badge-amber";
      badge.textContent =
        t.activeSession === "Closed"
          ? "Closed now"
          : `${t.activeSession} hours now`;
    }
  } else {
    badge.className = "badge badge-green";
    badge.textContent = "Active";
  }

  const qrBox = $("passQrBox");
  qrBox.innerHTML = "";
  if (typeof window.qrcode === "function") {
    const qr = window.qrcode(0, "M");
    qr.addData(student.qr_token);
    qr.make();
    const dataUrl = qr.createDataURL(8, 0);
    state.currentPassQrDataUrl = dataUrl;
    const img = document.createElement("img");
    img.src = dataUrl;
    img.alt = `QR Pass for ${student.roll_no}`;
    img.width = 210;
    img.height = 210;
    qrBox.appendChild(img);
  }
}

async function getFirebaseAuth() {
  if (!state.firebaseConfig) {
    throw new Error("Firebase config missing. Add it in Admin Settings.");
  }
  if (state.firebaseAuthInstance) return state.firebaseAuthInstance;

  const [{ initializeApp, getApps }, authMod] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js"),
  ]);

  const app = getApps().length ? getApps()[0] : initializeApp(state.firebaseConfig);
  const auth = authMod.getAuth(app);
  state.firebaseAuthInstance = { auth, authMod };
  return state.firebaseAuthInstance;
}

async function completeFirebaseLogin(fbUser, auth, authMod) {
  try {
    const idToken = await fbUser.getIdToken(true);
    await api("/api/auth/firebase", {
      method: "POST",
      body: JSON.stringify({ idToken }),
    });
    sessionStorage.removeItem("fb_redir_pending");
    sessionStorage.removeItem("fb_redir_blocked");
    await loadAuth();
  } catch (err) {
    await authMod.signOut(auth).catch(() => {});
    throw err;
  }
}

async function signInWithCollegeGoogle() {
  const banner = $("authErrorBanner");
  const btn = $("googleLoginBtn");
  const btnText = $("googleLoginBtnText");
  banner.classList.add("hidden");
  btn.disabled = true;
  if (btnText) btnText.textContent = "Signing in…";

  try {
    const { auth, authMod } = await getFirebaseAuth();
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({
      hd: state.allowedDomain,
      prompt: "select_account",
    });

    // Use popup on localhost (avoids browser 3rd-party storage partitioning on cross-origin redirect)
    const cred = await authMod.signInWithPopup(auth, provider);
    await completeFirebaseLogin(cred.user, auth, authMod);
  } catch (err) {
    if (err?.code === "auth/popup-blocked") {
      try {
        sessionStorage.setItem("fb_redir_pending", "1");
        const { auth, authMod } = await getFirebaseAuth();
        const provider = new authMod.GoogleAuthProvider();
        provider.setCustomParameters({ hd: state.allowedDomain, prompt: "select_account" });
        await authMod.signInWithRedirect(auth, provider);
        return;
      } catch (redirErr) {
        banner.textContent = redirErr.message || "Google sign-in failed";
        banner.classList.remove("hidden");
        return;
      }
    }
    banner.textContent = err.message || "Google sign-in failed";
    banner.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    if (btnText) btnText.textContent = "Continue with Google";
  }
}

async function loadAuth() {
  try {
    const data = await api("/api/auth/me");
    state.authUser = data.user;

    // Staff land on their own screens; ?view=pass or ?roll= keeps them here
    const params = new URLSearchParams(window.location.search);
    if (data.user && !params.has("view") && !params.has("roll")) {
      if (data.isAdmin) return window.location.replace("/admin");
      if (data.isGatekeeper) return window.location.replace("/gate");
    }
    state.isAdmin = Boolean(data.isAdmin);
    state.firebaseConfig = data.firebaseConfig;
    state.allowedDomain = data.allowedDomain || "iiitnr.edu.in";

    if (!data.user && data.firebaseConfigured) {
      const hadPending = sessionStorage.getItem("fb_redir_pending") === "1";
      try {
        const { auth, authMod } = await getFirebaseAuth();
        const redirCred = await authMod.getRedirectResult(auth);
        if (typeof auth.authStateReady === "function") {
          await auth.authStateReady();
        }
        const fbUser = redirCred?.user || auth.currentUser;
        if (fbUser) {
          await completeFirebaseLogin(fbUser, auth, authMod);
          return;
        }
        if (hadPending) {
          sessionStorage.removeItem("fb_redir_pending");
          sessionStorage.setItem("fb_redir_blocked", "1");
          const banner = $("authErrorBanner");
          banner.textContent =
            "Your browser blocked the sign-in redirect. Tap Continue with Google again.";
          banner.classList.remove("hidden");
        }
      } catch (redirErr) {
        sessionStorage.removeItem("fb_redir_pending");
        const banner = $("authErrorBanner");
        banner.textContent = redirErr.message || "Google sign-in failed";
        banner.classList.remove("hidden");
      }
    }

    $("authSetupHint").classList.toggle("hidden", Boolean(data.firebaseConfigured));

    if (data.user) {
      $("authUserPill").classList.remove("hidden");
      $("authUserEmail").textContent = data.isAdmin
        ? `${data.user.email} · Admin`
        : data.user.email;
      $("loginFlowCard").classList.add("hidden");
      document.body.classList.remove("is-landing");
      $("editProfileLink").classList.remove("hidden");
      if (data.student) {
        showPassCard(data.student);
        loadWeekSummary();
        maybeOnboard(data);
      }
      renderHeader();
      renderStatus();
    } else {
      if ($("weekSummary")) $("weekSummary").classList.add("hidden");
      renderHeader();
      $("authUserPill").classList.add("hidden");
      $("loginFlowCard").classList.remove("hidden");
      // A pass opened by roll number (?roll=) keeps the normal page
      document.body.classList.toggle("is-landing", !presetRollParam);
      $("editProfileLink").classList.add("hidden");
      const btnText = $("googleLoginBtnText");
      if (btnText) btnText.textContent = "Continue with Google";
    }
  } catch (err) {
    console.error("Auth check error:", err);
  }
}

$("googleLoginBtn").addEventListener("click", signInWithCollegeGoogle);

$("logoutBtn").addEventListener("click", async () => {
  if (state.firebaseAuthInstance) {
    try {
      await state.firebaseAuthInstance.authMod.signOut(state.firebaseAuthInstance.auth);
    } catch {
      // ignore
    }
  }
  await api("/api/auth/logout", { method: "POST" });
  state.authUser = null;
  state.currentPassStudent = null;
  closePassSheet();
  $("gymPassCard").classList.add("hidden");
  $("showPassBtn").classList.add("hidden");
  renderStatus();
  await loadAuth();
});

$("lookupPassForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = $("lookupError");
  errEl.classList.add("hidden");
  const roll = $("lookupRollInput").value.trim();
  try {
    const data = await api(`/api/students/pass?roll=${encodeURIComponent(roll)}`);
    showPassCard(data.student, data.isInside);
    renderStatus();
    openPassSheet();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  }
});

$("downloadPassBtn").addEventListener("click", () => {
  if (!state.currentPassStudent || !state.currentPassQrDataUrl) return;
  const a = document.createElement("a");
  a.href = state.currentPassQrDataUrl;
  a.download = `${state.currentPassStudent.roll_no}-gym-qr.png`;
  a.click();
});

$("printPassBtn").addEventListener("click", () => window.print());

const urlParams = new URLSearchParams(window.location.search);
const presetRoll = urlParams.get("roll");
if (presetRoll) {
  if ($("lookupRollInput")) $("lookupRollInput").value = presetRoll;
  api(`/api/students/pass?roll=${encodeURIComponent(presetRoll)}`)
    .then((d) => {
      showPassCard(d.student, d.isInside);
      renderStatus();
      openPassSheet();
    })
    .catch(() => {});
}

loadAuth();
