import { $, api, avatarColor, escapeHtml, fmtTime, initials, initShell } from "/shared.js?v=21";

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

async function loadHistory() {
  if (!hasAccess) return;
  const qs = getHistoryQuery();
  const tbody = $("historyTableBody");
  try {
    const data = await api(`/api/visits?${qs}`);
    if (!data.visits.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">No matching records.</td></tr>`;
      return;
    }
    tbody.innerHTML = data.visits
      .map((v) => {
        const isInside = !v.exit_time;
        const badge = isInside
          ? `<span class="badge badge-green">Inside</span>`
          : `<span class="badge badge-gray">Done</span>`;
        const methodText = [v.entry_method, v.exit_method]
          .filter(Boolean)
          .map((m) => (m === "QR" ? "QR" : m[0] + m.slice(1).toLowerCase()))
          .join(" / ");
        const bg = avatarColor(v.name);
        const ini = initials(v.name);
        return `
        <tr>
          <td>
            <div class="member-cell">
              <div class="avatar" style="background:${bg}">${escapeHtml(ini)}</div>
              <div class="member-meta">
                <span class="member-name">${escapeHtml(v.name)}</span>
                <span class="member-sub">${escapeHtml(v.roll_no)}</span>
              </div>
            </div>
          </td>
          <td>${escapeHtml(v.branch || "-")}</td>
          <td class="tabular">${escapeHtml(fmtTime(v.entry_time, true))}</td>
          <td class="tabular">${v.exit_time ? escapeHtml(fmtTime(v.exit_time)) : "–"}</td>
          <td class="tabular">${v.duration_minutes != null ? `${v.duration_minutes} min` : "–"}</td>
          <td><span class="badge badge-method">${escapeHtml(methodText)}</span></td>
          <td>${badge}</td>
        </tr>`;
      })
      .join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">${escapeHtml(err.message)}</td></tr>`;
  }
}

initShell(
  "history",
  () => loadHistory(),
  (auth) => {
    hasAccess = Boolean(auth.isAdmin);
    $("historyRestrictedBox").classList.toggle("hidden", hasAccess);
    $("historyContent").classList.toggle("hidden", !hasAccess);
    document.querySelector(".export-group")?.classList.toggle("hidden", !hasAccess);
    if (hasAccess) loadHistory();
  }
);

document.querySelectorAll("#historyFilterTabs .pill-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentStatus = btn.dataset.status;
    document.querySelectorAll("#historyFilterTabs .pill-tab").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    // initialized via onAuthReady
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
  // initialized via onAuthReady
});
$("exportPdfBtn").addEventListener("click", () => {
  window.location.href = `/api/visits/export.pdf?${getHistoryQuery()}`;
});

$("exportCsvBtn").addEventListener("click", () => {
  window.location.href = `/api/visits/export?${getHistoryQuery()}`;
});

// initialized via onAuthReady
