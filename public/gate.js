import { $, api, beep, escapeHtml, face, fmtSpan, initShell, icon, fmtTime, toast } from "/shared.js?v=21";
import { mascot } from "/mascot.js?v=21";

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

// Whose hours are on, and how full it is: the two things a guard checks all day
function renderSessionBanner(snap) {
  const banner = $("gateSessionBanner");
  const timing = snap.timing;
  if (!banner || !timing) return;
  const on = timing.activeSession;
  banner.className = `gt-session ${on === "Male" ? "male" : on === "Female" ? "female" : on === "Closed" ? "closed" : "mixed"}`;
  const until = String(timing.activeRange || "").split("–").pop().trim();
  const full = snap.insideCount >= snap.maxCapacity;
  banner.innerHTML = `
    <div><strong>${on === "Closed" ? "Gym is closed" : on === "Mixed" ? "Open to everyone" : `${escapeHtml(on)} hours`}</strong>
      <span>${on === "Closed" ? "No hours right now" : `Until ${escapeHtml(until)}`}${timing.enforceGenderTiming ? "" : " · not enforced"}</span></div>
    <p class="${full ? "is-full" : ""}"><strong>${snap.insideCount}</strong><span>of ${snap.maxCapacity}</span></p>`;
}

function renderSnapshot(snap) {
  latestSnap = snap;
  if (!hasAccess) return;
  renderSessionBanner(snap);
  if ($("todayVisitsCount")) $("todayVisitsCount").textContent = snap.todayVisits ?? 0;
  const free = snap.maxCapacity - snap.insideCount;
  if ($("occupancyBadge")) $("occupancyBadge").textContent = free > 0 ? `${free} spots free` : "Gym is full";
  renderRoster();
}

function renderRoster() {
  const list = $("rosterList");
  if (!latestSnap || !list) return;
  const insideList = latestSnap.insideList || [];
  const todayList = latestSnap.todayList || [];
  $("cntInside").textContent = insideList.length;
  $("cntToday").textContent = todayList.length;

  const find = $("rosterSearch").value.trim().toLowerCase();
  const rows = (currentFilter === "inside" ? insideList : todayList).filter(
    (row) => !find || `${row.name} ${row.roll_no} ${row.branch || ""}`.toLowerCase().includes(find)
  );
  if (!rows.length) {
    const line = find ? "No one matches that." : currentFilter === "inside" ? "No one is inside right now." : "No one has come in yet today.";
    list.innerHTML = `<li class="lv-empty">${mascot(find ? "curious" : "sleepy", { size: 150 })}<strong>${line}</strong></li>`;
    return;
  }
  const now = Date.now();
  list.innerHTML = rows
    .map((row) => {
      const inside = !row.exit_time;
      const mins = inside ? Math.max(0, Math.round((now - new Date(String(row.entry_time).replace(" ", "T"))) / 60000)) : row.duration_minutes ?? 0;
      const when = inside ? `In at ${fmtTime(row.entry_time)}` : `${fmtTime(row.entry_time)} – ${fmtTime(row.exit_time)}`;
      return `<li>
        ${face(row.name)}
        <div class="who"><strong>${escapeHtml(row.name)}</strong><span>${escapeHtml(row.roll_no)}</span><span>${escapeHtml(when)} · ${fmtSpan(mins)}</span></div>
        ${inside ? `<button type="button" data-out="${Number(row.visit_id)}" aria-label="Check out ${escapeHtml(row.name)}">Check out</button>` : `<em>Left</em>`}
      </li>`;
    })
    .join("");
}

const { refresh } = initShell(document.body.dataset.page || "gate", renderSnapshot, (auth) => {
  hasAccess = Boolean(auth.isGatekeeper);
  $("gateRestrictedBox").classList.toggle("hidden", hasAccess);
  $("gateContent").classList.toggle("hidden", !hasAccess);
  const badge = $("occupancyBadge")?.parentElement;
  if (badge) badge.classList.toggle("hidden", !hasAccess);
  if (hasAccess) {
    if ($("gateRep")) $("gateRep").innerHTML = mascot("curious", { size: 150 });
    refresh();
    autoStartCamera();
  }
});

// First tap asks, second tap checks out, so a stray thumb can't send someone out
$("rosterList")?.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-out]");
  if (!btn) return;
  if (!btn.classList.contains("sure")) {
    btn.classList.add("sure");
    btn.textContent = "Sure?";
    setTimeout(() => {
      if (!btn.isConnected || btn.disabled) return;
      btn.classList.remove("sure");
      btn.textContent = "Check out";
    }, 3000);
    return;
  }
  btn.disabled = true;
  try {
    await api(`/api/visits/${btn.dataset.out}/force-exit`, { method: "POST" });
    await refresh();
  } catch (err) {
    btn.disabled = false;
    toast(err.message, "error");
  }
});

document.querySelectorAll("#gateFilterTabs .pill-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentFilter = btn.dataset.filter;
    document.querySelectorAll("#gateFilterTabs .pill-tab").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    renderRoster();
  });
});

$("rosterSearch")?.addEventListener("input", renderRoster);

let resultTimer = null;
const lastScans = [];

// The verdict covers the screen. Good news clears itself; a problem waits for the guard.
const VERDICTS = {
  entry: { mood: "excited", hold: 3200 },
  exit: { mood: "happy", hold: 3200 },
  error: { mood: "sad", hold: 0 },
};
function showVerdict(kind, { title, who, note, actions = "" }) {
  const box = $("scanFeedback");
  if (!box) return;
  const v = VERDICTS[kind];
  box.className = `verdict ${kind}`;
  box.style.setProperty("--hold", `${v.hold}ms`);
  box.innerHTML = `
    <div class="vd-top"><span class="vd-mark">${icon(kind === "error" ? "ban" : kind === "entry" ? "check" : "logout")}</span><strong>${escapeHtml(title)}</strong></div>
    <div class="vd-rep" aria-hidden="true">${mascot(v.mood, { size: 230 })}</div>
    <div class="vd-who">
      ${who ? `<h2>${escapeHtml(who.name)}</h2><p class="vd-roll">${escapeHtml(who.roll_no)}</p>` : ""}
      ${note ? `<p class="vd-note">${escapeHtml(note)}</p>` : ""}
    </div>
    <div class="vd-actions">${actions}<button type="button" class="vd-next" data-close>${kind === "error" ? "Scan next" : "Next"}</button></div>`;
  clearTimeout(resultTimer);
  if (v.hold) resultTimer = setTimeout(closeVerdict, v.hold);
}
function closeVerdict() {
  clearTimeout(resultTimer);
  $("scanFeedback").className = "verdict hidden";
}
$("scanFeedback")?.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) closeVerdict();
});

function remember(kind, name, roll, note) {
  if (!$("lastScans")) return;
  lastScans.unshift({ kind, name, roll, note, at: new Date() });
  lastScans.length = Math.min(lastScans.length, 5);
  $("lastScans").innerHTML = lastScans
    .map((x) => {
      const t = `${x.at.getHours() % 12 || 12}:${String(x.at.getMinutes()).padStart(2, "0")} ${x.at.getHours() < 12 ? "AM" : "PM"}`;
      const word = x.kind === "entry" ? "In" : x.kind === "exit" ? "Out" : "Stopped";
      return `<li>${face(x.name)}<div class="who"><strong>${escapeHtml(x.name)}</strong><span>${escapeHtml(x.roll)} · ${t}</span></div><em class="${x.kind}">${word}</em></li>`;
    })
    .join("");
}

let scanBusy = false;
async function submitScan(code, method = "QR", override = false) {
  if (scanBusy) return;
  scanBusy = true;
  try {
    const res = await api("/api/scan", {
      method: "POST",
      body: JSON.stringify({ code, method, override }),
    });
    const isEntry = res.action === "ENTRY";
    const s = res.student;
    beep(isEntry ? "entry" : "exit");
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(isEntry ? 40 : [30, 40, 30]);
    showVerdict(isEntry ? "entry" : "exit", {
      title: isEntry ? "Come on in" : "See you soon",
      who: s,
      note: isEntry ? (res.capacityWarning ? "The gym is full now" : "") : `${fmtSpan(res.visit.duration_minutes)} in the gym`,
    });
    remember(isEntry ? "entry" : "exit", s.name, s.roll_no);
    if (res.snapshot) renderSnapshot(res.snapshot);
  } catch (err) {
    beep("error");
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([80, 60, 80]);
    const who = err.data?.student;
    showVerdict("error", {
      title: "Not allowed",
      who,
      note: `${err.message}${err.data?.banReason ? ` Reason: ${err.data.banReason}` : ""}`,
      actions: err.data?.canOverride ? `<button type="button" class="vd-over" id="overrideEntryBtn">Let them in anyway</button>` : "",
    });
    if (who) remember("error", who.name, who.roll_no);
    $("overrideEntryBtn")?.addEventListener("click", () => submitScan(code, method, true));
  } finally {
    scanBusy = false;
  }
}

$("manualScanForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("manualCodeInput");
  const code = input.value.trim();
  if (!code) return;
  await submitScan(code, "MANUAL");
  input.value = "";
  input.blur();
});

// Skip the tap when this phone already allowed the camera
async function autoStartCamera() {
  if (!$("qrVideo") || cam.stream) return;
  try {
    const p = await navigator.permissions.query({ name: "camera" });
    if (p.state === "granted") startCamera();
  } catch {
    // Not supported everywhere: the Start camera button still works
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    const msg = "The camera needs HTTPS or localhost. Use the photo button instead.";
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
    $("scanStage").classList.add("live");
    $("toggleCameraBtn").innerHTML = `<span>Stop</span>`;
    $("cameraStatus").textContent = "Scanning…";

    scanLoop();
  } catch (err) {
    const msg =
      err?.name === "NotAllowedError"
        ? "Camera access was blocked. Allow it in your browser settings, or use the photo button."
        : err?.name === "NotFoundError"
        ? "No camera found. Use the photo button or enter the roll number."
        : `Camera error: ${err?.message || err}`;
    $("cameraStatus").textContent = msg;
    if ($("scannerOverlayMsg")) $("scannerOverlayMsg").textContent = msg;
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
  $("scanStage").classList.remove("live");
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
      // A pass counts again only after it has left the frame for a moment.
      // Otherwise holding it up a little too long would check them straight out.
      const stillThere = decoded.data === cam.lastCode && now - cam.lastAt < 2800;
      cam.lastAt = now;
      if (!stillThere && !scanBusy) {
        cam.lastCode = decoded.data;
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
      showVerdict("error", { title: "No QR found", note: "Try a sharper photo of the pass." });
    }
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(file);
});
