import { $, api, escapeHtml, face, fmtSpan, fmtTime, initShell } from "/shared.js?v=31";
import { mascot } from "/mascot.js?v=23";

let currentStatus = "all";
let hasAccess = false;

function getHistoryQuery() {
  const params = new URLSearchParams();
  const q = $("historySearch").value.trim();
  const date = $("historyDate").value;
  if (q) params.set("q", q);
  if (currentStatus) params.set("status", currentStatus);
  if (date) params.set("date", date);
  return params.toString();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function dayName(key) {
  const d = new Date(`${key}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const ago = Math.round((today - d) / 86400000);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === today.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}

let loadId = 0;
async function loadHistory() {
  if (!hasAccess) return;
  const box = $("historyList");
  const id = ++loadId; // an older, slower answer must not replace a newer one
  const filtered = Boolean($("historySearch").value.trim() || $("historyDate").value || currentStatus !== "all");
  $("clearHistoryFiltersBtn").classList.toggle("hidden", !filtered);
  try {
    const data = await api(`/api/visits?${getHistoryQuery()}`);
    if (id !== loadId) return;
    if (!data.visits.length) {
      box.innerHTML = `<div class="lv-empty fl-card">${mascot(filtered ? "curious" : "sleepy", { size: 150 })}<strong>${filtered ? "Nothing matches that." : "No visits yet."}</strong></div>`;
      return;
    }
    const days = new Map();
    for (const v of data.visits) {
      const key = String(v.entry_time).slice(0, 10);
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(v);
    }
    box.innerHTML = [...days]
      .map(
        ([key, list]) => `<section class="hs-day">
          <div class="fl-head"><h3>${dayName(key)}</h3><span>${list.length} ${list.length === 1 ? "visit" : "visits"}</span></div>
          <ul class="rows">${list
            .map((v) => {
              const out = v.exit_time;
              const typed = v.entry_method === "MANUAL" ? " · typed in" : "";
              const how = v.exit_method === "AUTO" ? " · forgot to scan out" : v.exit_method === "CLOSE" ? " · gym closed" : "";
              return `<li>${face(v.name, v.photo)}
                <div class="who"><strong>${escapeHtml(v.name)}</strong><span>${escapeHtml(v.roll_no)}${v.branch ? ` · ${escapeHtml(v.branch)}` : ""}</span>
                <span>${escapeHtml(fmtTime(v.entry_time))}${out ? ` – ${escapeHtml(fmtTime(out))}` : ""}${typed}${how}</span></div>
                <em class="${out ? "" : "in"}">${out ? fmtSpan(v.duration_minutes ?? 0) : "Inside"}</em></li>`;
            })
            .join("")}</ul></section>`
      )
      .join("");
  } catch (err) {
    if (id === loadId) box.innerHTML = `<div class="lv-empty fl-card"><strong>${escapeHtml(err.message)}</strong></div>`;
  }
}

initShell(
  "history",
  () => loadHistory(),
  (auth) => {
    hasAccess = Boolean(auth.isAdmin);
    $("historyRestrictedBox").classList.toggle("hidden", hasAccess);
    $("historyContent").classList.toggle("hidden", !hasAccess);
    if (hasAccess) loadHistory();
  }
);

document.querySelectorAll("#historyFilterTabs .pill-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentStatus = btn.dataset.status;
    document.querySelectorAll("#historyFilterTabs .pill-tab").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    loadHistory();
  });
});

$("historySearch").addEventListener("input", loadHistory);
$("historyDate").addEventListener("change", loadHistory);
$("clearHistoryFiltersBtn").addEventListener("click", () => {
  $("historySearch").value = "";
  $("historyDate").value = "";
  currentStatus = "all";
  document.querySelectorAll("#historyFilterTabs .pill-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.status === "all");
  });
  loadHistory();
});
$("exportPdfBtn").addEventListener("click", () => {
  window.location.href = `/api/visits/export.pdf?${getHistoryQuery()}`;
});

$("exportCsvBtn").addEventListener("click", () => {
  window.location.href = `/api/visits/export?${getHistoryQuery()}`;
});

