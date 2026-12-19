import { $, api, escapeHtml, initShell, daysToSet, showDialog, openActionMenu, slotsFor, toast, crowdOf, notify, chime, getPref, onLive, icon, stopPush } from "/shared.js?v=32";
import { runOnboarding } from "/onboarding.js?v=28";
import { initBuddies } from "/buddies.js?v=7";
import { mascot, setMood } from "/mascot.js?v=23";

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
  const name = (state.viewing ? state.authUser?.name : state.currentPassStudent?.name || state.authUser?.name) || "";
  if (state.authUser) {
    const h = now.getHours();
    const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    $("homeTitle").textContent = `Hello, ${name.split(/\s+/)[0] || "there"}`;
    $("homeSub").textContent = greet;
  } else {
    $("homeTitle").textContent = "Welcome";
    $("homeSub").textContent = "Sign in to get your gym pass and track your training.";
  }
}

// "9:00 AM – 11:30 AM" → "9–11:30 AM", to fit the sign-in poster
function shortSlot(slot) {
  const [from = "", to = ""] = String(slot).replace(/:00/g, "").split(/\s*[–-]\s*/);
  const sameHalf = from.slice(-2) === to.slice(-2);
  return `${sameHalf ? from.replace(/ (AM|PM)$/, "") : from}–${to}`.replace(/ (AM|PM)/g, "\u00a0$1");
}

// The poster beside the desktop sign-in: is the gym open, and today's hours
function renderPoster(title, sub) {
  const t = state.timing;
  const inside = crowdOf(state.snap).n;
  $("lpDot").className = $("hsDot").className;
  $("lpTitle").textContent = title;
  $("lpSub").textContent = inside ? `${inside} inside now` : { "Female hours": "Women's hours", "Male hours": "Men's hours" }[sub] || sub;
  $("lpNow").classList.remove("hidden");
  $("lpWomen").textContent = (t.femaleSlots || []).map(shortSlot).join(", ");
  $("lpMen").textContent = (t.maleSlots || []).map(shortSlot).join(", ");
  $("lpHours").classList.toggle("hidden", !t.enforceGenderTiming || !t.femaleSlots?.length || !t.maleSlots?.length);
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
    title = next ? `Opens at ${next.slot.startLabel}` : "Closed for now";
    sub = next ? (next.today ? "Later today" : "Tomorrow morning") : "No hours set yet";
    dot.classList.add("closed");
  } else if (!gender || canEnterNow(t, gender)) {
    const mine = gender && nextOpening(slotsFor(t, gender), nowMin);
    title = `Open till ${mine?.now ? mine.slot.endLabel : endOf(t.activeRange)}`;
    sub = gender ? "It's your hours right now" : t.activeSession === "Mixed" ? "Open to everyone" : `${t.activeSession} hours`;
    dot.classList.add("open");
  } else {
    title = `${t.activeSession} hours`;
    sub = `Until ${endOf(t.activeRange)}. Yours come next.`;
    dot.classList.add("other");
  }
  if (!student) renderPoster(title, sub);
  // Not their turn: what matters is when it is
  if (gender && !dot.classList.contains("open")) {
    const own = nextOpening(slotsFor(t, gender), nowMin);
    if (own && !own.now) title = `${own.today ? "Yours" : "Back"} at ${own.slot.startLabel}`;
  }
  // Inside: the clock matters more than the opening hours
  if (state.inside && state.insideSince) {
    const mins = Math.max(0, Math.round((Date.now() - new Date(state.insideSince.replace(" ", "T"))) / 60000));
    title = mins < 1 ? "Just in" : `${fmtSpan(mins)} in`;
    dot.className = "status-dot open";
  }
  $("showPassBtn").querySelector("span").textContent = state.inside ? "Show pass to leave" : "Show my pass";
  const crowd = crowdOf(snap);
  const mood = dot.classList.contains("open") ? (crowd.busy ? "curious" : "happy") : "sleepy";
  setHeroRep(mood);
  $("hsPill").textContent = state.inside ? "You're inside" : dot.classList.contains("open") ? "Open now" : dot.classList.contains("closed") ? "Closed" : gender ? `${t.activeSession === "Female" ? "Women's" : "Men's"} hours now` : "Not your hours";
  // keep "9:00 AM" on one line
  $("hsTitle").textContent = title.replace(/ (AM|PM)/, "\u00a0$1");

  $("hsInside").textContent = crowd.n;
  $("hsCap").textContent = crowd.cap ? `of ${crowd.cap}` : "inside";
  $("hsCrowd").textContent = crowd.full
    ? "Full right now"
    : crowd.cap
    ? `${crowd.pct >= 75 ? "Busy" : crowd.pct >= 40 ? "Filling up" : "Quiet"}, ${crowd.free} spots free`
    : crowd.split;

  // Only the member's own hours once we know them; both sets for guests
  const yours = $("hsYours");
  const guestHours = $("guestHours");
  if (gender) {
    const slots = slotsFor(t, gender);
    const note = $("hsYourNote");
    const next = nextOpening(slots, nowMin);
    const onNow = Boolean(next?.now) && canEnterNow(t, gender);
    note.classList.toggle("on", onNow);
    note.textContent = !next
      ? "Not set yet"
      : onNow
      ? `${fmtSpan(next.slot.end - nowMin)} left`
      : next.now
      ? "Not open right now"
      : next.today
      ? `Starts in ${fmtSpan(next.slot.start - nowMin)}`
      : `Back tomorrow, ${next.slot.startLabel}`;
    $("hsYourSlots").innerHTML = dayTrack(slots, nowMin, gender === "Female" ? t.femaleSlots : null);
    $("hsDayKey").classList.toggle("hidden", gender !== "Female");
    yours.classList.remove("hidden");
    guestHours.classList.add("hidden");
  } else {
    yours.classList.add("hidden");
    guestHours.classList.remove("hidden");
  }
  if (!gender && !state.poking) say(sub);
  syncPass();
  renderTip({ gender, t, nowMin, busy: crowd.busy });
}

// "95" -> "1h 35m"
function fmtSpan(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

// The member's slots drawn on a line that runs through the day, with "now" on it
function dayTrack(labels, nowMin, womenOnly) {
  const slots = labels.map(parseSlot).filter((x) => x.start != null && x.end != null).sort((a, b) => a.start - b.start);
  if (!slots.length) return "";
  const from = Math.min(slots[0].start - 60, 6 * 60);
  const to = Math.max(slots[slots.length - 1].end + 60, 22 * 60);
  const at = (m) => ((Math.min(Math.max(m, from), to) - from) / (to - from)) * 100;
  const short = (l) => l.replace(":00", "");
  // For her: the women-only stretch in full colour, shared hours lighter
  const only = womenOnly
    ? womenOnly
        .map(parseSlot)
        .filter((x) => x.start != null)
        .map((x) => `<span class="day-slot ${nowMin >= x.start && nowMin < x.end ? "live" : ""} ${nowMin >= x.end ? "gone" : ""}" style="left:${at(x.start)}%;width:${at(x.end) - at(x.start)}%"></span>`)
        .join("")
    : "";
  const bars = slots
    .map((x) => {
      const live = nowMin >= x.start && nowMin < x.end;
      const gone = nowMin >= x.end;
      const mid = at((x.start + x.end) / 2);
      const side = mid < 25 ? "start" : mid > 75 ? "end" : "mid";
      return `<span class="day-slot ${womenOnly ? "shared" : live ? "live" : ""} ${gone ? "gone" : ""}" style="left:${at(x.start)}%;width:${at(x.end) - at(x.start)}%"></span>
        <span class="day-label ${side} ${gone ? "gone" : ""}" style="${side === "end" ? `right:${100 - at(x.end)}%` : side === "start" ? `left:${at(x.start)}%` : `left:${mid}%`}">${escapeHtml(short(x.startLabel))} – ${escapeHtml(short(x.endLabel))}</span>`;
    })
    .join("");
  return `<span class="day-line"></span>${bars}${only}<span class="day-now" style="left:${at(nowMin)}%"><i>Now</i></span>`;
}

// One plate goes on each side of the bar for every day trained this week
const PLATES = ["#ff7a1a", "#4f63f2", "#ff7fc8", "#ffbf1f", "#1fae66", "#8a6bff", "#ff5a5f"];
function barbell(done, goal) {
  const n = Math.max(goal, done, 1);
  const w = Math.min(19, 86 / n);
  let plates = "";
  for (let i = 0; i < n; i++) {
    const h = 84 - i * Math.min(9, 40 / n);
    const on = i < done;
    const paint = on ? `fill="${PLATES[i % PLATES.length]}"` : `fill="#fff" fill-opacity=".35" stroke="#1c1917" stroke-opacity=".35" stroke-width="1.6" stroke-dasharray="4 4"`;
    for (const x of [100 - (i + 1) * w, 220 + i * w]) {
      plates += `<rect class="${on ? "plate on" : "plate"}" style="--i:${i}" x="${x + 1}" y="${50 - h / 2}" width="${w - 2}" height="${h}" rx="5" ${paint}/>`;
    }
  }
  return `<svg viewBox="0 0 320 100" aria-hidden="true"><rect x="2" y="46" width="316" height="8" rx="4" fill="#1c1917"/><rect x="101" y="39" width="7" height="22" rx="3" fill="#1c1917"/><rect x="212" y="39" width="7" height="22" rx="3" fill="#1c1917"/>${plates}</svg>`;
}

function setHeroRep(mood) {
  const slot = $("hsMascot");
  state.heroMood = mood;
  if (state.poking) return;
  if (!slot.firstElementChild) slot.innerHTML = mascot(mood, { size: 200 });
  else setMood(slot, mood);
}

// Tap Rep and he shows off a little
const POKES = [
  ["excited", "Hey! That tickles."],
  ["proud", "Look at this arm."],
  ["lift", "One more rep!"],
  ["curious", "Did you stretch today?"],
];
let pokeAt = 0;
let pokeTimer;
$("hsMascot").addEventListener("click", () => {
  const [mood, line] = POKES[pokeAt++ % POKES.length];
  state.poking = true;
  setMood($("hsMascot"), mood);
  say(line);
  clearTimeout(pokeTimer);
  pokeTimer = setTimeout(() => {
    state.poking = false;
    renderStatus();
  }, 2600);
});

function say(line) {
  const b = $("hsSub");
  if (b.textContent === line) return;
  b.textContent = line;
  b.classList.remove("pop");
  void b.offsetWidth;
  b.classList.add("pop");
}

// The gym's live session decides whether a member can go in, not just the clock
function canEnterNow(t, gender) {
  return t.activeSession !== "Closed" && (!t.enforceGenderTiming || !gender || t.activeSession !== "Female" || gender === "Female");
}

// keep the open pass in step with the gym
function syncPass() {
  if ($("passSheet").classList.contains("open")) renderPassState();
}

function renderTip({ gender, t, nowMin, busy }) {
  if (!state.currentPassStudent || !gender || state.poking) return;
  const next = nextOpening(slotsFor(t, gender), nowMin);
  const c = crowdOf(state.snap);
  const free = c.cap ? c.free : Infinity;
  if (state.inside) {
    setHeroRep("lift");
    say("Scan out when you leave");
  } else if (state.trainedToday) {
    setHeroRep("proud");
    say(state.streak > 1 ? `${state.streak}-day streak. Beast!` : "You showed up today. Nice!");
  } else if (next?.now && canEnterNow(t, gender)) {
    setHeroRep(busy ? "curious" : "fired");
    const myDay = state.plan?.size && state.plan.has(new Date().getDay() || 7);
    const rest = state.plan?.size && !myDay;
    say(free <= 0 ? "It's full. Give it a bit." : rest ? "Rest day. Or a bonus one?" : myDay && !busy ? "It's your day. Let's go!" : busy ? (c.cap ? `Only ${free} spots left. Quick!` : `${c.n} in there. It's busy!`) : "It's quiet. Let's go!");
  } else if (t.activeSession === "Closed") {
    setHeroRep("sleepy");
    say(next ? `Zzz... wake me at ${next.slot.startLabel.replace(":00", "")}` : "Zzz...");
  } else {
    setHeroRep("happy");
    say(next && !next.now && next.today ? `${fmtSpan(next.slot.start - nowMin)} to go!` : "Rest up till then");
  }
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

// ---- Pass ----
// A running clock shows the guard this is the app, not a screenshot
let clockTimer;
function tickClock() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, "0");
  $("passClock").textContent = `${d.getHours() % 12 || 12}:${two(d.getMinutes())}:${two(d.getSeconds())} ${d.getHours() < 12 ? "AM" : "PM"}`;
}
// Don't let the screen go dark in the queue
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on) wakeLock = await navigator.wakeLock?.request("screen");
    else {
      await wakeLock?.release();
      wakeLock = null;
    }
  } catch {
    // not supported or battery saver: the pass still works
  }
}

// One colour and one line: can this person walk in right now?
function renderPassState() {
  const m = state.currentPassStudent;
  if (!m) return;
  const t = state.timing;
  const d = new Date();
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const inside = Boolean(state.inside || state.isInside);
  let [key, title, sub, mood] = ["ready", "Ready to scan", "", "excited"];
  if (m.is_banned) [key, title, sub, mood] = ["stop", "Not allowed in", "Talk to the gym staff", "sad"];
  else if (inside) {
    const mins = state.insideSince ? Math.max(0, Math.round((Date.now() - new Date(state.insideSince.replace(" ", "T"))) / 60000)) : 0;
    [key, title, sub, mood] = ["inside", "Scan to leave", mins ? `${fmtSpan(mins)} in the gym` : "You're inside", "happy"];
  } else if (t && t.enforceGenderTiming) {
    const own = nextOpening(slotsFor(t, m.gender), nowMin);
    if (m.gender && canEnterNow(t, m.gender)) sub = own?.now ? `Open for you till ${own.slot.endLabel}` : "Open for you now";
    else if (!m.gender) [key, title, sub, mood] = ["wait", "Set your hours", "Choose Male or Female in Profile", "curious"];
    else [key, title, sub, mood] = ["wait", t.activeSession === "Female" ? "Women's hours" : "Gym is closed", own && !own.now ? `${own.today ? "Yours start" : "Back tomorrow"} at ${own.slot.startLabel}` : "The gym is closed right now", "sleepy"];
  }
  $("passSheet").dataset.state = key;
  $("passState").textContent = title;
  $("passStateSub").textContent = sub;
  const rep = $("passMascot");
  if (!rep.firstElementChild) rep.innerHTML = mascot(mood, { size: 96 });
  else setMood(rep, mood);
}

$("passMore").addEventListener("click", () =>
  openActionMenu($("passMore"), [
    { label: "Save QR as image", icon: "download", onClick: saveQr },
    { label: "Print pass", icon: "print", onClick: () => window.print() },
    ...(state.viewing ? [] : [{ label: "Edit my details", icon: "user", href: "/profile" }]),
  ])
);
let lastFocus = null;
function openPassSheet() {
  if (!state.currentPassStudent) return;
  const sheet = $("passSheet");
  lastFocus = document.activeElement;
  sheet.classList.add("open");
  sheet.setAttribute("aria-hidden", "false");
  document.documentElement.classList.add("ob-lock");
  renderPassState();
  tickClock();
  clockTimer = setInterval(tickClock, 1000);
  keepAwake(true);
  setTimeout(() => sheet.querySelector(".pv-close")?.focus({ preventScroll: true }), 50);
}
function closePassSheet() {
  const sheet = $("passSheet");
  if (!sheet.classList.contains("open")) return;
  sheet.classList.remove("open");
  sheet.setAttribute("aria-hidden", "true");
  document.documentElement.classList.remove("ob-lock");
  clearInterval(clockTimer);
  keepAwake(false);
  lastFocus?.focus?.({ preventScroll: true });
}
document.querySelectorAll("#passSheet [data-close]").forEach((el) => el.addEventListener("click", closePassSheet));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closePassSheet();
});
$("showPassBtn").addEventListener("click", openPassSheet);

// The gate just scanned their pass: make the moment theirs
let cheerTimer;
function celebrate(entered, { done, target, streak, minutes }) {
  if (document.hidden) {
    notify({
      title: entered ? "You're in!" : "Checked out",
      body: entered ? `Day ${done} of ${target} this week. Go get it.` : minutes > 0 ? `${fmtSpan(minutes)} done. Nice work.` : "See you next time.",
      tag: "gate",
    });
    return;
  }
  chime("ok");
  closePassSheet();
  document.querySelector(".verdict")?.remove();
  const el = document.createElement("div");
  el.className = `verdict mine ${entered ? "entry" : "exit"}`;
  el.setAttribute("role", "status");
  el.style.setProperty("--hold", "4500ms");
  const first = escapeHtml((state.currentPassStudent?.name || "").split(/\s+/)[0]);
  const left = target - done;
  el.innerHTML = `
    <div class="vd-top"><strong>${entered ? "You're in!" : "Nice work!"}</strong></div>
    <div class="vd-rep" aria-hidden="true">${mascot(entered ? "fired" : "proud", { size: 270 })}</div>
    <div class="vd-who">
      <h2>${entered ? `Go get it, ${first}` : minutes > 0 ? `${fmtSpan(minutes)} done` : "That was quick"}</h2>
      <p class="vd-note">${entered ? (left > 0 ? `Day ${done} of ${target} this week` : "Weekly goal done. This one's a bonus!") : streak > 1 ? `${streak}-day streak and counting` : "Your streak starts here"}</p>
    </div>
    <div class="vd-actions"><button type="button" class="vd-next">${entered ? "Let's go" : "See you soon"}</button></div>`;
  document.body.appendChild(el);
  const bye = () => {
    clearTimeout(cheerTimer);
    el.remove();
  };
  el.querySelector("button").addEventListener("click", bye);
  clearTimeout(cheerTimer);
  cheerTimer = setTimeout(bye, 4500);
  navigator.vibrate?.(entered ? [30, 50, 60] : 40);
}
// Back from another app: catch up with anything that happened at the gate
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.currentPassStudent && state.authUser) loadWeekSummary();
});

let gymName = "IIIT-NR Gym";
let onboardingOpen = false;

async function loadWeekSummary() {
  const box = $("weekSummary");
  if (!box) return;
  try {
    const roll = state.viewing ? state.currentPassStudent?.roll_no : "";
    const a = await api(roll ? `/api/me/activity?roll=${encodeURIComponent(roll)}` : "/api/me/activity");
    const s = a.stats;
    const target = s.weeklyTarget || 3;
    const done = Math.min(s.thisWeekDays, 7);
    const trained = new Set(a.days.map((d) => d.date));
    const today = new Date();
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const plan = daysToSet(s.trainingDays);
    state.plan = plan;
    const pad = (n) => String(n).padStart(2, "0");
    const dots = ["M", "T", "W", "T", "F", "S", "S"]
      .map((label, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        const isToday = d.toDateString() === today.toDateString();
        return `<span class="wk-dot ${trained.has(key) ? "on" : ""} ${isToday ? "today" : ""} ${plan.size && !plan.has(i + 1) ? "rest" : ""}">${label}</span>`;
      })
      .join("");
    const left = Math.max(0, target - done);
    $("weekLine").innerHTML = `<strong>${done}</strong> of ${target} days`;
    $("weekSummaryText").textContent = left ? `${left} more ${left === 1 ? "plate" : "plates"} to load` : "Bar fully loaded!";
    $("weekBarbell").innerHTML = barbell(done, target);
    $("hsStreak").textContent = s.currentStreak;
    $("hsStreakUnit").textContent = s.currentStreak === 1 ? "day" : "days";
    $("weekSummaryStreak").textContent = s.currentStreak ? `Best so far: ${s.longestStreak}` : "Start one today";
    $("duoSip").innerHTML = mascot(s.currentStreak ? "cheer" : "happy", { size: 118, who: "sip" });
    $("streakTile").classList.remove("hidden");
    $("weekSummaryDots").innerHTML = dots;
    box.classList.remove("hidden");
    const was = state.inside;
    state.inside = Boolean(s.isInside);
    state.insideSince = a.recent.find((v) => !v.exit_time)?.entry_time || "";
    if (!state.viewing && was !== undefined && was !== state.inside) celebrate(state.inside, { done, target, streak: s.currentStreak, minutes: a.recent[0]?.duration_minutes });
    state.streak = s.currentStreak;
    state.trainedToday = trained.has(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
    renderStatus();
  } catch {
    box.classList.add("hidden");
  }
}

// ---- Install as an app (phones only: a computer is never asked) ----
const isApp = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone === true ||
  document.referrer.startsWith("android-app://");
const isAndroid = /android/i.test(navigator.userAgent);
const isIos = !isAndroid && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
// The APK lives on the site itself. Android asks once to allow installs from the browser.
function downloadApk() {
  const a = document.createElement("a");
  a.href = "/app/iiitnr-gym.apk";
  a.download = "IIITNR-Pass.apk";
  document.body.appendChild(a);
  a.click();
  a.remove();
  showDialog({
    title: "Downloading the app",
    message: "When it's done, open IIITNR-Pass.apk and tap Install. If Android asks, allow installs from your browser.",
    icon: "download",
    confirmText: "Got it",
    cancelText: "",
  });
}

const APK_URL = `${/^(localhost|127\.)/.test(location.hostname) ? "https://iiitnr-gym.vercel.app" : location.origin}/app/iiitnr-gym.apk`;
const TWO_WEEKS = 14 * 86400000;
const recently = (key) => {
  try {
    return Date.now() - Number(localStorage.getItem(key) || 0) < TWO_WEEKS;
  } catch {
    return false; // private mode
  }
};
const remember = (key) => {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // private mode
  }
};

// Signed in, but in a phone's browser. Android downloads the app, and an
// iPhone adds the site to its home screen.
function offerInstall() {
  const show = (isAndroid || isIos) && !isApp() && Boolean(state.currentPassStudent) && !state.viewing && !recently("installLater");
  $("installCard").classList.toggle("hidden", !show);
  if (!show) return;
  if (isAndroid) {
    $("installTitle").textContent = "Get the Android app";
    $("installText").textContent = "Your pass, pings and notices in one tap.";
    $("installBtn").textContent = "Download";
    clearTimeout(appPopupTimer);
    appPopupTimer = setTimeout(() => afterHub().then(maybeAppPopup), 1600); // once the launch screen has gone
  }
}

// The popup comes once after signing in, and never over something they're using
let appPopupTimer = null;
function maybeAppPopup() {
  const busy = onboardingOpen || $("passSheet").classList.contains("open") || document.querySelector(".verdict, .dlg");
  if (busy || !state.currentPassStudent?.onboarded_at || recently("appPopupAt")) return;
  remember("appPopupAt");
  openAppPopup();
}

// A sheet of paper taped to the screen, with the app drawn on it
function openAppPopup() {
  if (document.querySelector(".pp")) return;
  let code = "";
  if (typeof window.qrcode === "function") {
    const qr = window.qrcode(0, "M");
    qr.addData(APK_URL);
    qr.make();
    code = qr.createDataURL(6, 6);
  }
  const wrap = document.createElement("div");
  wrap.className = "dlg pp";
  wrap.innerHTML = `
    <div class="dlg-backdrop"></div>
    <div class="pp-sheet" role="dialog" aria-modal="true" aria-labelledby="ppTitle" aria-describedby="ppText">
      <i class="pp-tape"></i>
      <button type="button" class="pp-x" aria-label="Close">&times;</button>
      <div class="pp-art" aria-hidden="true">
        <div class="pp-phone">
          <b>Your gym pass</b>
          <span class="pp-pass">
            ${mascot("happy", { size: 92 })}
            ${code ? `<img src="${code}" alt="" />` : ""}
          </span>
        </div>
      </div>
      <div class="pp-copy">
        <h2 id="ppTitle">Your gym pass, <mark>in your pocket</mark></h2>
        <p id="ppText">Get the Android app. Your pass, pings and notices in one tap.</p>
        <button type="button" class="pp-get">${icon("download")}<span>Download the app</span></button>
        <button type="button" class="pp-no">Not now</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  const before = document.activeElement;
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    wrap.classList.remove("open");
    setTimeout(() => wrap.remove(), 300);
    before?.focus?.({ preventScroll: true });
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      return close();
    }
    if (e.key !== "Tab") return;
    // keep the keyboard inside the sheet
    const stops = [...wrap.querySelectorAll("button")];
    const edge = e.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement === edge || !wrap.contains(document.activeElement)) {
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0]).focus();
    }
  };
  document.addEventListener("keydown", onKey, true);
  wrap.querySelector(".dlg-backdrop").addEventListener("click", close);
  wrap.querySelector(".pp-x").addEventListener("click", close);
  wrap.querySelector(".pp-no").addEventListener("click", close);
  wrap.querySelector(".pp-get").addEventListener("click", () => {
    close();
    downloadApk();
  });
  requestAnimationFrame(() => wrap.classList.add("open"));
  setTimeout(() => wrap.querySelector(".pp-get").focus({ preventScroll: true }), 60);
}

// Our own card does the asking, so the browser's banner stays away
window.addEventListener("beforeinstallprompt", (e) => e.preventDefault());
window.addEventListener("appinstalled", () => $("installCard").classList.add("hidden"));
$("installLater").addEventListener("click", () => {
  remember("installLater");
  $("installCard").classList.add("hidden");
});
$("installBtn").addEventListener("click", () => {
  if (isAndroid) return downloadApk();
  // iPhone has no install button for websites: show the two taps
  showDialog({
    title: "Add it in two taps",
    message: "1. Tap the Share button in Safari. 2. Choose \u201cAdd to Home Screen\u201d.",
    icon: "pass",
    confirmText: "Got it",
    cancelText: "Later",
  });
});

// ---- The top layer: gym pass or gate pass ----
const hubOn = () => document.documentElement.classList.contains("hub-on");
let hubWaiting = [];
// Anything that pops up by itself waits until they have picked the gym
const afterHub = () => (hubOn() ? new Promise((go) => hubWaiting.push(go)) : Promise.resolve());
function setHub(on) {
  const d = document.documentElement;
  if (on === hubOn()) return;
  d.classList.remove("hub-bye");
  if (on) {
    d.classList.add("hub-on");
    return $("hubGym").focus({ preventScroll: true });
  }
  try {
    sessionStorage.setItem("hub", "1");
  } catch {
    // private mode: it asks again after a reload
  }
  d.classList.add("hub-bye"); // fades while the gym is already there underneath
  setTimeout(() => {
    if (!d.classList.contains("hub-bye")) return;
    d.classList.remove("hub-on", "hub-bye");
    hubWaiting.splice(0).forEach((go) => go());
  }, 260);
}
// Once per opening, after signing in. Links that already know where they're going
// (?view=pass, a ping's #buddies) skip it.
function hubDue() {
  if (new URLSearchParams(location.search).has("passes")) return true; // "All passes", from another page
  try {
    return sessionStorage.getItem("hub") !== "1" && !location.search && !location.hash;
  } catch {
    return false; // storage is off: asking on every page load would be worse
  }
}
let gymIsDashboard = false; // an admin opening the app: their side of the gym is the dashboard
$("hubGym").addEventListener("click", () => {
  if (!gymIsDashboard) return setHub(false);
  try {
    sessionStorage.setItem("hub", "1");
  } catch {
    // can't be: hubDue() needed it
  }
  location.replace("/admin");
});
$("hubGate").addEventListener("click", () => {
  if ($("hubGate").target) return; // the college's app opens beside this; stay on the choice
  try {
    sessionStorage.setItem("hub", "1"); // Home is the gym from here on
  } catch {
    // private mode
  }
});
// "All passes" in the menus: already here, so it just comes up
document.addEventListener("click", (e) => {
  const link = e.target.closest?.('a[href="/?passes"]');
  if (!link || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  setHub(true);
});

async function maybeOnboard(data) {
  await afterHub();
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
        offerInstall();
      }
      loadWeekSummary();
    },
  });
}

const presetRollParam = new URLSearchParams(window.location.search).get("roll");
$("duoDisk").innerHTML = mascot("happy", { size: 124, who: "disk" });
$("weekTwins").innerHTML = mascot("happy", { size: 112, who: "twins" });
// Keep "time left" and the now marker honest while the page stays open
setInterval(renderStatus, 60000);

initShell("home", (snap) => {
  gymName = snap.gymName;
  state.snap = snap;
  $("passGymName").textContent = snap.gymName;
  // Their pass is up, or the app is in the background with notifications on,
  // and something changed at the gate: it may be them
  if ($("passSheet").classList.contains("open") || (document.hidden && state.authUser && !state.viewing && getPref("notify"))) loadWeekSummary();
  if (snap.timing) renderSchedule(snap.timing);
  renderHeader();
});

// Someone was checked in or out at the gate: if it was them, the week card,
// streak and "You're inside" update at once (and they get the celebration)
onLive((reason) => {
  if (["entry", "exit", "force-exit", "student-updated"].includes(reason) && state.authUser && state.currentPassStudent) loadWeekSummary();
});

function showPassCard(student, isInside = false) {
  state.currentPassStudent = student;
  state.isInside = isInside;
  $("showPassBtn").classList.remove("hidden");

  $("passStudentName").textContent = student.name;
  $("passStudentMeta").textContent =
    student.member_type === "staff" ? "Staff" : `${student.roll_no}${student.branch ? `  ·  ${student.branch}` : ""}`;
  // Their face on the pass helps the guard; initials stay off it
  $("passPhoto").classList.toggle("hidden", !student.photo);
  $("passWho").classList.toggle("with-photo", Boolean(student.photo));
  if (student.photo) $("passPhoto").src = student.photo;
  else $("passPhoto").removeAttribute("src");

  renderPassState();

  const qrBox = $("passQrBox");
  qrBox.innerHTML = "";
  if (typeof window.qrcode === "function") {
    const qr = window.qrcode(0, "M");
    qr.addData(student.qr_token);
    qr.make();
    const dataUrl = qr.createDataURL(8, 32);
    state.currentPassQrDataUrl = dataUrl;
    const img = document.createElement("img");
    img.src = dataUrl;
    img.alt = `QR Pass for ${student.roll_no}`;
    qrBox.appendChild(img);
  }
}

async function getFirebaseAuth() {
  if (!state.firebaseConfig) {
    throw new Error("Firebase config missing. Add it in Admin Settings.");
  }
  if (state.firebaseAuthInstance) return state.firebaseAuthInstance;
  if (state.firebaseAuthPromise) return state.firebaseAuthPromise;

  state.firebaseAuthPromise = (async () => {
    try {
      const [{ initializeApp, getApps }, authMod] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js"),
      ]);

      const fbConfig = { ...state.firebaseConfig };
      // Popup inside the Android TWA APK works best against Firebase's native authDomain
      if (isApp() && fbConfig.projectId && fbConfig.authDomain === location.host) {
        fbConfig.authDomain = `${fbConfig.projectId}.firebaseapp.com`;
      }

      const app = getApps().length ? getApps()[0] : initializeApp(fbConfig);
      const auth = authMod.getAuth(app);
      state.firebaseAuthInstance = { auth, authMod };
      return state.firebaseAuthInstance;
    } catch (err) {
      state.firebaseAuthPromise = null;
      throw err;
    }
  })();

  return state.firebaseAuthPromise;
}

async function completeFirebaseLogin(fbUser, auth, authMod) {
  try {
    const idToken = await fbUser.getIdToken(true);
    await api("/api/auth/firebase", {
      method: "POST",
      body: JSON.stringify({ idToken }),
    });
    await loadAuth();
  } catch (err) {
    await authMod.signOut(auth).catch(() => {});
    throw err;
  }
}

// ---- Signing in ----
// 1. Same screen: the browser slides up its own list of Google accounts over
//    this page. Needs Chrome or Edge, and Google to know this site.
// 2. Same tab: over to Google and straight back. Works everywhere, so it is
//    what any trouble with the first falls back to. No pop-up window in either.
const signInUi = {
  say(text) {
    $("authErrorBanner").textContent = text;
    $("authErrorBanner").classList.remove("hidden");
  },
  busy(on, text = "Signing you in…") {
    $("googleLoginBtn").disabled = on;
    $("staffLoginBtn").disabled = on;
    $("googleLoginBtnText").textContent = on ? text : "Continue with Google";
  },
};
const goToGoogle = (staff) => {
  signInUi.busy(true, "Opening Google…");
  location.assign(`/api/auth/google/start${staff ? "?staff=1" : ""}`);
};
// Back with the browser's Back button: the page may be restored mid-"Opening Google…"
window.addEventListener("pageshow", (e) => e.persisted && signInUi.busy(false));

const hasAccountSheet = () => Boolean(state.googlePopup && "IdentityCredential" in window && navigator.credentials?.get);
async function fetchNonce() {
  state.nonce = (await api("/api/auth/google/nonce")).nonce;
}
// mode "active": they tapped, so it opens whatever happened before.
// mode "passive": offered by itself, and the browser may decide not to.
async function accountSheet(mode, { staff = false, signal } = {}) {
  if (!state.nonce) await fetchNonce();
  const cred = await navigator.credentials.get({
    signal,
    mediation: mode === "active" ? "required" : "optional",
    identity: {
      context: "signin",
      mode,
      providers: [
        {
          configURL: "https://accounts.google.com/gsi/fedcm.json",
          clientId: state.googleClientId,
          nonce: state.nonce,
          params: { nonce: state.nonce },
          ...(staff ? {} : { domainHint: state.allowedDomain }),
        },
      ],
    },
  });
  return cred?.token || "";
}
async function useToken(idToken) {
  signInUi.busy(true);
  try {
    await api("/api/auth/google", { method: "POST", body: JSON.stringify({ idToken, way: "screen" }) });
    try {
      localStorage.removeItem("signedOut");
    } catch {
      // private mode
    }
    await loadAuth();
  } finally {
    signInUi.busy(false);
  }
}

let offered = null; // the sheet that came up by itself, so a tap can take over from it
async function offerAccounts() {
  let left = false;
  try {
    left = localStorage.getItem("signedOut") === "1";
  } catch {
    // private mode
  }
  if (left || offered || !hasAccountSheet()) return; // they just signed out: wait to be asked
  offered = new AbortController();
  let token = "";
  try {
    token = await accountSheet("passive", { signal: offered.signal });
  } catch {
    return; // closed, or the browser said no: the button is right there
  }
  if (token) useToken(token).catch((err) => signInUi.say(err.message));
}

// Apps like Instagram open links in a browser of their own, where Google refuses to sign anyone in
const trappedIn = /Instagram/.test(navigator.userAgent) ? "Instagram" : /FBAN|FBAV/.test(navigator.userAgent) ? "Facebook" : /Snapchat/.test(navigator.userAgent) ? "Snapchat" : /LinkedInApp/.test(navigator.userAgent) ? "LinkedIn" : /; wv\)/.test(navigator.userAgent) ? "this app"
  // an iPhone app's own browser says neither Safari nor Chrome (and neither does our Home Screen app, which is fine)
  : isIos && !navigator.standalone && !/Safari\//.test(navigator.userAgent) ? "this app" : "";

async function signInWithCollegeGoogle({ staff = false } = {}) {
  $("authErrorBanner").classList.add("hidden");
  // A copy on someone's computer: Google only sends people back to the real address
  if (!state.googleClientId || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return signInWithFirebase(staff);
  if (trappedIn) {
    if (isAndroid) location.href = `intent://${location.host}/#Intent;scheme=https;package=com.android.chrome;end`;
    return signInUi.say(`Google can't sign you in inside ${trappedIn}. Open ${location.host} in ${isIos ? "Safari" : "Chrome"}.`);
  }
  if (!hasAccountSheet()) return goToGoogle(staff);

  offered?.abort();
  const asked = performance.now();
  let token = "";
  signInUi.busy(true, "Choose your account…");
  try {
    token = await accountSheet("active", { staff });
  } catch (err) {
    console.warn("Account sheet:", err?.name, err?.message);
    // Gone before anyone could have read it: it never opened. Take the sure way.
    if (performance.now() - asked < 1500) return goToGoogle(staff);
  }
  if (!token) return signInUi.busy(false); // they closed it
  try {
    await useToken(token);
  } catch (err) {
    signInUi.say(err.message);
  }
}

// Only for local copies: Firebase's pop-up window
async function signInWithFirebase(staff) {
  signInUi.busy(true);
  try {
    const { auth, authMod } = await getFirebaseAuth();
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account", ...(staff ? {} : { hd: state.allowedDomain }) });
    const cred = await authMod.signInWithPopup(auth, provider);
    await completeFirebaseLogin(cred.user, auth, authMod);
  } catch (err) {
    signInUi.say(err?.code === "auth/popup-closed-by-user" ? "Sign-in was closed. Tap Continue with Google to try again." : err?.message || "Google sign-in failed");
  } finally {
    signInUi.busy(false);
  }
}

// Phone sign-in: Rep stands on the sheet, however tall an error makes it
const sheet = document.querySelector(".lg-sheet");
if (sheet && "ResizeObserver" in window) new ResizeObserver(() => sheet.offsetHeight && $("loginFlowCard").style.setProperty("--sheet-h", `${sheet.offsetHeight}px`)).observe(sheet);

// Rep talks on the sign-in screen: how the gym is right now, then a nudge
let sayTimer = null;
let sayTurn = 0;
function repLines() {
  const t = state.timing;
  const inside = crowdOf(state.snap || {}).n;
  const till = String(t?.activeRange || "").split(/\s*[–-]\s*/).pop().replace(":00", "");
  const lines = [];
  const said = matchMedia("(min-width: 1024px)").matches; // the desktop poster already has this in words
  if (!said && t?.activeSession === "Closed") lines.push("Gym's closed. I'm still here!");
  else if (!said && till) lines.push(`Open till ${till}. Coming?`);
  if (inside && !said) lines.push(inside === 1 ? "1 person's in. Join them!" : `${inside} people are in. Join them!`);
  return [...lines, "I'll hold this. You sign in.", "Just one more rep!", "Skipping today? Not allowed."];
}
function repSays(text) {
  const el = $("lgSay");
  if (!el) return;
  el.textContent = text;
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
}
function repTalks() {
  clearTimeout(sayTimer);
  if (!document.body.classList.contains("is-landing")) return;
  if (!document.hidden) {
    const lines = repLines();
    repSays(lines[sayTurn++ % lines.length]);
  }
  sayTimer = setTimeout(repTalks, 4600);
}
function repReplies(text) {
  clearTimeout(sayTimer);
  repSays(text);
  sayTimer = setTimeout(repTalks, 6000);
}

// The launch screen goes once the first real screen is ready: Home or Sign-in.
// It doesn't fade away, it becomes that screen: Rep walks into his place there
// and the lime closes in to the card he belongs to.
const SPLASH_MIN = 1750; // ms; the passes are ticked and the name is out by then
let leaving = false;
function bootDone() {
  const d = document.documentElement;
  if (leaving || !d.classList.contains("booting")) return;
  leaving = true;
  const { quick = true, start = 0 } = window.splash || {};
  const shown = start ? performance.now() - start : 0;
  setTimeout(() => leaveSplash(d, quick), quick ? 0 : Math.max(0, SPLASH_MIN - shown));
}
function leaveSplash(d, quick) {
  const splash = $("splash");
  const gone = () => {
    splash?.remove();
    d.classList.add("splash-gone");
    sayTimer = setTimeout(repTalks, 650);
    // Whatever happened to the animations (a hidden tab, a phone saving power), from here everything is simply there
    setTimeout(() => d.classList.add("settled"), 1500);
  };
  d.classList.add("booted");
  d.classList.remove("booting");
  if (!splash || matchMedia("(prefers-reduced-motion: reduce)").matches) return gone();
  splash.classList.add("is-leaving");
  const landing = document.body.classList.contains("is-landing");
  const phone = matchMedia("(max-width: 1023px)").matches;
  const fade = (ms, delay = 0) => {
    splash.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: ms, delay, easing: "ease-out", fill: "forwards" });
    setTimeout(gone, delay + ms);
  };
  // Each pass becomes the thing it opens. Sign-in is one lime screen, so there the lime pass becomes all of it.
  const full = { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const goals = hubOn()
    ? [[$("hubGate"), 293, 250, 206, 316, 13, "#8ea0ff"], [$("hubGym"), 226, 262, 232, 332, -7, "#cbf266"]]
    : landing && phone ? [[$("loginFlowCard"), 226, 262, 232, 332, -7, "#cbf266", full]] : [];
  if (quick || !goals.length || !splash.animate) return fade(quick ? 150 : 260);

  const mark = splash.querySelector(".sp-mark").getBoundingClientRect();
  const k = mark.width / 512;
  const move = { duration: 560, easing: "cubic-bezier(0.7, 0, 0.16, 1)", fill: "forwards" };
  for (const [el, cx, cy, w, h, turn, colour, rect] of goals) {
    const to = rect || el.getBoundingClientRect();
    const look = getComputedStyle(el);
    const fly = document.createElement("span");
    fly.className = "sp-fly";
    splash.append(fly);
    fly.animate(
      [
        { left: `${mark.left + (cx - w / 2) * k}px`, top: `${mark.top + (cy - h / 2) * k}px`, width: `${w * k}px`, height: `${h * k}px`, borderRadius: `${46 * k}px`, transform: `rotate(${turn}deg)`, backgroundColor: colour },
        { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, borderRadius: rect ? "0px" : look.borderTopLeftRadius, transform: "none", backgroundColor: look.backgroundColor },
      ],
      move
    );
  }
  if (hubOn()) splash.animate([{ backgroundColor: "#14161d" }, { backgroundColor: getComputedStyle($("hub")).backgroundColor }], move);
  splash.querySelectorAll(".sp-mark, .sp-name, .sp-foot, .sp-glow, .bg-seal").forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: el.matches(".sp-mark") ? 1 : 180, fill: "forwards" }));
  fade(200, 540);
}

async function loadAuth() {
  try {
    const data = await api("/api/auth/me");
    state.authUser = data.user;

    // Staff land on their own screens; ?view=pass or ?roll= keeps them here
    const params = new URLSearchParams(window.location.search);
    // Staff go to their own screen; the launch screen stays up until it opens
    if (data.user && data.isGatekeeper && !data.isAdmin) return window.location.replace("/gate");
    if (data.user && data.isAdmin && !params.has("view") && !params.has("roll")) {
      if (!hubDue()) return window.location.replace("/admin");
      gymIsDashboard = true;
    }
    state.isAdmin = Boolean(data.isAdmin);
    state.firebaseConfig = data.firebaseConfig;
    state.googleClientId = data.googleClientId || "";
    if (data.gatePass === "here") {
      $("hubGate").href = "/gatepass";
      $("hubGate").removeAttribute("target");
    }
    state.googlePopup = Boolean(data.googlePopup);
    state.allowedDomain = data.allowedDomain || "iiitnr.edu.in";

    $("authSetupHint").classList.toggle("hidden", Boolean(data.firebaseConfigured || data.googleClientId));

    if (data.user) {
      $("authUserPill").classList.remove("hidden");
      $("authUserEmail").textContent = data.isAdmin
        ? `${data.user.email} · Admin`
        : data.user.email;
      $("loginFlowCard").classList.add("hidden");
      document.body.classList.remove("is-landing");
      if (hubDue()) {
        setHub(true);
        if (params.has("passes")) history.replaceState(null, "", "/"); // a reload is not asking again
      }
      // An admin opened someone else's pass from Members: show that one, not their own
      const own = String(data.student?.roll_no || "").toUpperCase();
      state.viewing = Boolean(presetRollParam && data.isAdmin && presetRollParam.trim().toUpperCase() !== own);
      if (state.viewing) {
        await showRollPass(presetRollParam);
      } else if (data.student) {
        initBuddies();
        showPassCard(data.student);
        loadWeekSummary();
        maybeOnboard(data);
        offerInstall();
        // "My pass", from the menu or the app icon's shortcut
        if (params.get("view") === "pass" && data.student.onboarded_at) openPassSheet();
      }
      renderHeader();
      renderStatus();
      bootDone();
    } else {
      if ($("weekSummary")) $("weekSummary").classList.add("hidden");
      renderHeader();
      $("authUserPill").classList.add("hidden");
      $("loginFlowCard").classList.remove("hidden");
      // A pass opened by roll number (?roll=) keeps the normal page
      document.body.classList.toggle("is-landing", !presetRollParam);
      const btnText = $("googleLoginBtnText");
      if (btnText) btnText.textContent = "Continue with Google";
      // Back from Google with a problem: say what it was
      const problem = sessionStorage.getItem("signInProblem");
      if (problem) {
        sessionStorage.removeItem("signInProblem");
        signInUi.say(problem);
      }
      if (!presetRollParam && hasAccountSheet()) {
        fetchNonce().catch(() => {}); // ready before the tap
        if (!problem) setTimeout(offerAccounts, 1400); // after the launch screen
      }
      bootDone();
    }
  } catch (err) {
    console.error("Auth check error:", err);
    bootDone();
  }
}

$("googleLoginBtn").addEventListener("click", () => {
  repReplies("Let's go!");
  signInWithCollegeGoogle();
});
// Something went wrong and the sheet says what: he says it's fine
new MutationObserver(() => !$("authErrorBanner").classList.contains("hidden") && repReplies("Oops. One more try?")).observe($("authErrorBanner"), { attributes: true, attributeFilter: ["class"] });
$("staffLoginBtn").addEventListener("click", () => signInWithCollegeGoogle({ staff: true }));

$("logoutBtn").addEventListener("click", async () => {
  try {
    localStorage.setItem("signedOut", "1");
    sessionStorage.removeItem("hub"); // the next one to sign in is asked again
    localStorage.removeItem("appPopupAt"); // the next sign-in may show the app popup again
  } catch {
    // private mode
  }
  if (state.firebaseAuthInstance) {
    try {
      await state.firebaseAuthInstance.authMod.signOut(state.firebaseAuthInstance.auth);
    } catch {
      // ignore
    }
  }
  await stopPush();
  await api("/api/auth/logout", { method: "POST" });
  state.authUser = null;
  state.currentPassStudent = null;
  closePassSheet();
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

function saveQr() {
  if (!state.currentPassStudent || !state.currentPassQrDataUrl) return;
  const a = document.createElement("a");
  a.href = state.currentPassQrDataUrl;
  a.download = `${state.currentPassStudent.roll_no}-gym-qr.png`;
  a.click();
}


async function showRollPass(roll) {
  if ($("lookupRollInput")) $("lookupRollInput").value = roll;
  try {
    const d = await api(`/api/students/pass?roll=${encodeURIComponent(roll)}`);
    state.inside = undefined;
    showPassCard(d.student, d.isInside);
    renderStatus();
    openPassSheet();
    loadWeekSummary();
  } catch (err) {
    toast(err.message, "error");
  }
}

loadAuth();
