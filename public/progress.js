import { $, api, escapeHtml, fmtTime, initShell, daysToSet, onLive } from "/shared.js?v=32";
import { mascot } from "/mascot.js?v=23";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT_MONTHS = MONTHS.map((m) => m.slice(0, 3));
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

let activity = null;
let trained = new Map(); // date -> { visits, minutes }
const today = new Date();
today.setHours(0, 0, 0, 0);
let view = new Date(today.getFullYear(), today.getMonth(), 1);

initShell("progress", null, (auth) => {
  if (!auth.user) {
    $("progressRestricted").classList.remove("hidden");
    $("progressContent").classList.add("hidden");
    return;
  }
  load();
  // A scan at the gate, or a change to their plan: show it right away
  onLive((reason) => {
    if (["entry", "exit", "force-exit", "student-updated"].includes(reason)) load({ quiet: true });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") load({ quiet: true });
  });
});

function fmtDuration(min) {
  if (!min) return "0m";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

// Animate a number counting up from 0
function countUp(el, to, format = (n) => String(n)) {
  if (quietLoad) {
    el.textContent = format(to);
    return;
  }
  const start = performance.now();
  const dur = 700;
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(Math.round(to * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// quiet: a live refresh, so numbers jump to their new value instead of counting up again
let quietLoad = false;
async function load({ quiet = false } = {}) {
  quietLoad = quiet;
  try {
    activity = await api("/api/me/activity");
  } catch (err) {
    $("progressRestricted").classList.remove("hidden");
    $("progressRestricted").querySelector("h2").textContent =
      err.status === 404 ? "No member profile yet" : "Sign in to see your progress";
    return;
  }
  trained = new Map(activity.days.map((d) => [d.date, d]));
  $("progressContent").classList.remove("hidden");
  renderHero();
  renderStats();
  renderCalendar();
  renderRecent();
}

function renderHero() {
  const s = activity.stats;
  countUp($("prStreak"), s.currentStreak);
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const mood = trained.has(todayKey) ? "excited" : s.currentStreak >= 7 ? "lift" : s.currentStreak >= 3 ? "fired" : s.currentStreak ? "happy" : "sleepy";
  $("prMascot").innerHTML = mascot(mood, { size: 156 });
  $("prStreakLabel").textContent = s.currentStreak ? "day streak" : "Train today to start your streak";

  const target = s.weeklyTarget || 3;
  const plan = daysToSet(s.trainingDays);
  const done = s.thisWeekDays;
  $("prWeekText").textContent = done;
  $("prWeekOf").textContent = `of ${target} days this week`;
  $("prGoal").textContent = `Goal: ${target} days a week`;
  const bar = $("prWeekBar");
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      bar.style.width = `${Math.min(100, Math.round((done / target) * 100))}%`;
    })
  );

  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  $("prWeekDots").innerHTML = ["M", "T", "W", "T", "F", "S", "S"]
    .map((label, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const on = trained.has(keyOf(d));
      const isToday = d.getTime() === today.getTime();
      return `<span class="wk-dot ${on ? "on" : ""} ${isToday ? "today" : ""} ${plan.size && !plan.has(i + 1) ? "rest" : ""}" style="--i:${i}">${label}</span>`;
    })
    .join("");
}

function renderStats() {
  const s = activity.stats;
  countUp($("prTotalDays"), s.totalDays);
  countUp($("prTotalTime"), s.totalMinutes, fmtDuration);
  countUp($("prAvg"), s.avgMinutes, fmtDuration);
  countUp($("prBest"), s.longestStreak, (n) => `${n} ${n === 1 ? "day" : "days"}`);
}

function renderCalendar() {
  const year = view.getFullYear();
  const month = view.getMonth();
  $("calTitle").textContent = `${MONTHS[month]} ${year}`;

  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let count = 0;
  let html = "";
  for (let i = 0; i < lead; i++) html += `<span class="cal-day blank"></span>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, month, day);
    const info = trained.get(keyOf(d));
    if (info) count++;
    const cls = [
      "cal-day",
      info ? "on" : "",
      d.getTime() === today.getTime() ? "today" : "",
      d > today ? "future" : "",
    ].join(" ");
    const title = info
      ? `${day} ${SHORT_MONTHS[month]}: ${info.visits} visit${info.visits > 1 ? "s" : ""}, ${fmtDuration(info.minutes)}`
      : "";
    html += `<span class="${cls}" style="--i:${lead + day}"${title ? ` title="${title}"` : ""}>${day}</span>`;
  }
  const grid = $("calGrid");
  grid.innerHTML = html;
  grid.classList.remove("swap");
  void grid.offsetWidth;
  grid.classList.add("swap");

  $("calMonthCount").textContent = `${count} ${count === 1 ? "day" : "days"} trained`;
  const isCurrent = year === today.getFullYear() && month === today.getMonth();
  $("calNext").disabled = isCurrent;
}

function renderRecent() {
  const list = $("recentList");
  if (!activity.recent.length) {
    list.innerHTML = `<li class="session-empty">No sessions yet. Your first check-in will show up here.</li>`;
    return;
  }
  list.innerHTML = activity.recent
    .map((v) => {
      const date = String(v.entry_time).slice(0, 10);
      const d = new Date(`${date}T00:00:00`);
      const day = d.getTime() === today.getTime() ? "Today" : `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
      const range = v.exit_time
        ? `${fmtTime(v.entry_time)} – ${fmtTime(v.exit_time)}`
        : `${fmtTime(v.entry_time)} – now`;
      const right = v.exit_time
        ? `<strong>${fmtDuration(v.duration_minutes)}</strong>`
        : `<span class="badge badge-green">Inside</span>`;
      return `
        <li>
          <span class="session-date"><strong>${d.getDate()}</strong><small>${SHORT_MONTHS[d.getMonth()]}</small></span>
          <span class="session-mid"><strong>${escapeHtml(day)}</strong><small>${escapeHtml(range)}</small></span>
          <span class="session-right">${right}</span>
        </li>`;
    })
    .join("");
}

$("calPrev").addEventListener("click", () => {
  view = new Date(view.getFullYear(), view.getMonth() - 1, 1);
  renderCalendar();
});
$("calNext").addEventListener("click", () => {
  view = new Date(view.getFullYear(), view.getMonth() + 1, 1);
  renderCalendar();
});
