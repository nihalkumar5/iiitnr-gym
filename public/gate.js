import {
  $,
  api,
  avatarColor,
  beep,
  escapeHtml,
  initials,
  initShell,
  renderGenderBadge,
  renderSessionPill,
  icon,
  fmtTime,
  toast,
} from "/shared.js?v=21";

const cam = {
  stream: null,
  facing: "environment",
  timer: null,
  lastCode: "",
  lastAt: 0,
};

let currentFilter = "inside";
let latestSnap = null;
let hasAccess = false;

function renderSessionBanner(timing) {
  const banner = $("gateSessionBanner");
  if (!banner || !timing) return;
  banner.classList.remove("male", "female", "closed");
  if (timing.activeSession === "Male") banner.classList.add("male");
  else if (timing.activeSession === "Female") banner.classList.add("female");
  else banner.classList.add("closed");

  const title =
    timing.activeSession === "Closed"
      ? "No session right now"
      : `Until ${String(timing.activeRange).split("–").pop().trim()}`;

  banner.innerHTML = `${renderSessionPill(timing)}<span class="sb-until">${escapeHtml(title)}</span>`;
  banner.title = timing.enforceGenderTiming ? "Hours enforced at the gate" : "Hours not enforced";
}

function renderSnapshot(snap) {
  latestSnap = snap;
  if (!hasAccess) return;
  renderSessionBanner(snap.timing);
  if ($("todayVisitsCount")) $("todayVisitsCount").textContent = snap.todayVisits ?? 0;
  if ($("gateInsideCount")) $("gateInsideCount").textContent = `${snap.insideCount}/${snap.maxCapacity}`;
  const pct = Math.min(100, Math.round((snap.insideCount / snap.maxCapacity) * 100));
  const badge = $("occupancyBadge") || document.createElement("span");
  if (snap.insideCount >= snap.maxCapacity) {
    badge.className = "badge badge-red";
    badge.textContent = "Full";
  } else if (pct >= 75) {
    badge.className = "badge badge-amber";
    badge.textContent = "Busy";
  } else {
    badge.className = "badge badge-green";
    badge.textContent = "Room available";
  }
  renderLiveTables();
}

function renderLiveTables() {
  if (!latestSnap || !$("rosterTableBody")) return;
  const insideList = latestSnap.insideList || [];
  const todayList = latestSnap.todayList || [];
  $("cntInside").textContent = insideList.length;
  $("cntToday").textContent = todayList.length;

  const q = $("rosterSearch").value.trim().toLowerCase();
  const source = currentFilter === "inside" ? insideList : todayList;
  const filtered = source.filter((row) => {
    if (!q) return true;
    return `${row.name} ${row.roll_no} ${row.branch || ""}`.toLowerCase().includes(q);
  });

  const tbody = $("rosterTableBody");
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">${
      currentFilter === "inside"
        ? "No one is inside right now."
        : "No one has come in yet today."
    }</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((row) => {
      const bg = avatarColor(row.name);
      const ini = initials(row.name);
      const isInside = !row.exit_time;
      const exitCol = isInside
        ? `<span class="badge badge-green">Inside</span>`
        : `${escapeHtml(fmtTime(row.exit_time))} <span style="color:var(--ink-3)">· ${row.duration_minutes ?? 0} min</span>`;
      const methodText = [row.entry_method, row.exit_method]
          .filter(Boolean)
          .map((m) => (m === "QR" ? "QR" : m[0] + m.slice(1).toLowerCase()))
          .join(" / ");
      const actionCell = isInside
        ? `<button class="btn btn-ghost btn-xs" onclick="forceExit(${row.visit_id})">Check out</button>`
        : `<span class="badge badge-gray">Done</span>`;

      return `
      <tr>
        <td>
          <div class="member-cell">
            <div class="avatar" style="background:${bg}">${escapeHtml(ini)}</div>
            <div class="member-meta">
              <span class="member-name">${escapeHtml(row.name)}</span>
              <span class="member-sub">${escapeHtml(row.roll_no)}</span>
            </div>
          </div>
        </td>
        <td>${escapeHtml(row.branch || "-")}</td>
        <td>${renderGenderBadge(row.gender)}</td>
        <td class="tabular">${escapeHtml(fmtTime(row.entry_time))}</td>
        <td class="tabular">${exitCol}</td>
        <td><span class="badge badge-method">${escapeHtml(methodText)}</span></td>
        <td>${actionCell}</td>
      </tr>`;
    })
    .join("");
}

const { refresh } = initShell(document.body.dataset.page || "gate", renderSnapshot, (auth) => {
  hasAccess = Boolean(auth.isGatekeeper);
  $("gateRestrictedBox").classList.toggle("hidden", hasAccess);
  $("gateContent").classList.toggle("hidden", !hasAccess);
  if ($("gateHeaderActions")) {
    $("gateHeaderActions").classList.toggle("hidden", !hasAccess);
  }
  if (hasAccess) refresh();
});

window.forceExit = async function (visitId) {
  try {
    await api(`/api/visits/${visitId}/force-exit`, { method: "POST" });
    await refresh();
  } catch (err) {
    toast(err.message, "error");
  }
};

document.querySelectorAll("#gateFilterTabs .pill-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentFilter = btn.dataset.filter;
    document.querySelectorAll("#gateFilterTabs .pill-tab").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    renderLiveTables();
  });
});

$("rosterSearch")?.addEventListener("input", renderLiveTables);

let resultTimer = null;

// Flash the camera stage green / orange / red for instant feedback
function flashStage(kind) {
  const stage = $("scanStage");
  if (!stage) return;
  stage.classList.remove("flash-in", "flash-out", "flash-bad");
  void stage.offsetWidth;
  stage.classList.add(`flash-${kind}`);
}

function showResult(kind, html) {
  const box = $("scanFeedback");
  box.className = `scan-result ${kind}`;
  box.innerHTML = html;
  clearTimeout(resultTimer);
  // Successful scans fade after a while; problems stay until the next scan
  if (kind !== "error") {
    resultTimer = setTimeout(() => box.classList.add("faded"), 9000);
  }
}

async function submitScan(code, method = "QR", override = false) {
  try {
    const res = await api("/api/scan", {
      method: "POST",
      body: JSON.stringify({ code, method, override }),
    });

    const isEntry = res.action === "ENTRY";
    const s = res.student;
    beep(isEntry ? "entry" : "exit");
    flashStage(isEntry ? "in" : "out");
    if (navigator.vibrate) navigator.vibrate(isEntry ? 40 : [30, 40, 30]);
    const note = isEntry
      ? res.capacityWarning
        ? "The gym is now at full capacity"
        : `${s.branch ? `${s.branch} · ` : ""}${s.gender || "Member"}`
      : `${res.visit.duration_minutes} min in the gym`;
    const now = new Date();
    const time = `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")} ${now.getHours() < 12 ? "AM" : "PM"}`;

    showResult(
      isEntry ? "entry" : "exit",
      `<span class="sr-status">${icon(isEntry ? "check" : "logout")}${isEntry ? "Checked in" : "Checked out"}</span>
       <div class="sr-row">
         <span class="avatar sr-avatar" style="background:${avatarColor(s.name)}">${escapeHtml(initials(s.name))}</span>
         <div class="sr-who">
           <strong>${escapeHtml(s.name)}</strong>
           <span class="mono">${escapeHtml(s.roll_no)}</span>
         </div>
         <span class="sr-time">${time}</span>
       </div>
       <p class="sr-note">${escapeHtml(note)}</p>`
    );

    if (res.snapshot) renderSnapshot(res.snapshot);
  } catch (err) {
    beep("error");
    flashStage("bad");
    if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
    const reason = err.data?.banReason ? `Reason: ${err.data.banReason}` : "";
    const who = err.data?.student;
    showResult(
      "error",
      `<span class="sr-status">${icon("ban")}Not allowed</span>
       ${who ? `<div class="sr-row">
         <span class="avatar sr-avatar" style="background:${avatarColor(who.name)}">${escapeHtml(initials(who.name))}</span>
         <div class="sr-who"><strong>${escapeHtml(who.name)}</strong><span class="mono">${escapeHtml(who.roll_no)}</span></div>
       </div>` : ""}
       <p class="sr-note">${escapeHtml(err.message)}${reason ? `<br/>${escapeHtml(reason)}` : ""}</p>
       ${err.data?.canOverride ? `<button type="button" class="btn btn-dark btn-sm sr-override" id="overrideEntryBtn">Let them in anyway</button>` : ""}`
    );
    $("overrideEntryBtn")?.addEventListener("click", () => submitScan(code, method, true));
  }
}

$("manualScanForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("manualCodeInput");
  const code = input.value.trim();
  if (!code) return;
  await submitScan(code, "MANUAL");
  input.value = "";
  input.focus();
});

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    const msg = "The camera needs HTTPS or localhost. Use Scan a photo instead.";
    $("cameraStatus").textContent = msg;
    if ($("scannerOverlayMsg")) $("scannerOverlayMsg").textContent = msg;
    return;
  }

  try {
    stopCamera();
    $("cameraStatus").textContent = "Asking for camera access…";
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: cam.facing } },
        audio: false,
      });
    } catch {
      // Fallback for desktop webcams without rear facingMode support
      stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
    }

    cam.stream = stream;
    const video = $("qrVideo");
    video.setAttribute("playsinline", "true");
    video.muted = true;
    video.srcObject = stream;
    await video.play();

    video.classList.remove("hidden");
    $("scannerOverlay").classList.add("hidden");
    $("scanLaser").classList.remove("hidden");
    $("switchCameraBtn").classList.remove("hidden");
    $("toggleCameraBtn").innerHTML = `${icon("camera")}<span>Stop camera</span>`;
    $("cameraStatus").textContent = "Scanning…";

    scanLoop();
  } catch (err) {
    const msg =
      err?.name === "NotAllowedError"
        ? "Camera access was blocked. Allow it in your browser settings, or use Scan a photo."
        : err?.name === "NotFoundError"
        ? "No camera found. Use Scan a photo or enter the roll number."
        : `Camera error: ${err?.message || err}`;
    $("cameraStatus").textContent = msg;
    if ($("scannerOverlayMsg")) $("scannerOverlayMsg").textContent = msg;
    showResult("error", `<span class="sr-status">${icon("camera")}Camera problem</span><p class="sr-note">${escapeHtml(msg)}</p>`);
  }
}

function stopCamera() {
  if (cam.timer) {
    cancelAnimationFrame(cam.timer);
    cam.timer = null;
  }
  if (cam.stream) {
    cam.stream.getTracks().forEach((t) => t.stop());
    cam.stream = null;
  }
  $("qrVideo").classList.add("hidden");
  $("scannerOverlay").classList.remove("hidden");
  $("scanLaser").classList.add("hidden");
  $("switchCameraBtn").classList.add("hidden");
  $("toggleCameraBtn").innerHTML = `${icon("camera")}<span>Start camera</span>`;
  $("cameraStatus").textContent = "Camera off";
}

function scanLoop() {
  const video = $("qrVideo");
  const canvas = $("qrCanvas");
  if (!cam.stream) return;

  if (video.readyState === video.HAVE_ENOUGH_DATA && typeof window.jsQR === "function") {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = window.jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: "attemptBoth",
    });

    if (decoded && decoded.data) {
      const now = Date.now();
      const sameCodeRecent =
        decoded.data === cam.lastCode && now - cam.lastAt < 2800;
      if (!sameCodeRecent) {
        cam.lastCode = decoded.data;
        cam.lastAt = now;
        submitScan(decoded.data, "QR");
      }
    }
  }
  cam.timer = requestAnimationFrame(scanLoop);
}

$("toggleCameraBtn")?.addEventListener("click", () => {
  if (cam.stream) stopCamera();
  else startCamera();
});

if ($("inlineStartCamBtn")) {
  $("inlineStartCamBtn").addEventListener("click", startCamera);
}

$("switchCameraBtn")?.addEventListener("click", () => {
  cam.facing = cam.facing === "environment" ? "user" : "environment";
  startCamera();
});

$("qrFileInput")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file || typeof window.jsQR !== "function") return;
  const img = new Image();
  img.onload = () => {
    const canvas = $("qrCanvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = window.jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: "attemptBoth",
    });
    if (decoded && decoded.data) {
      submitScan(decoded.data, "QR");
    } else {
      showResult("error", `<span class="sr-status">${icon("image")}No QR found</span><p class="sr-note">Try a sharper photo of the pass.</p>`);
    }
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(file);
});
