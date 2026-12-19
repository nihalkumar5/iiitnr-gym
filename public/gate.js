import { $, api, beep, escapeHtml, face, fmtSpan, initShell, icon, fmtTime, toast, crowdOf, showDialog } from "/shared.js?v=32";
import { mascot } from "/mascot.js?v=23";

const cam = {
  stream: null,
  starting: false,
  wanted: false, // the guard has it open: bring it back after a phone call or another app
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
  const crowd = crowdOf(snap);
  banner.innerHTML = `
    <div><strong>${on === "Closed" ? "Gym is closed" : on === "Mixed" ? "Open to everyone" : on === "Female" ? "Women's hours" : "Men's hours"}</strong>
      <span>${on === "Closed" ? "No hours right now" : `Until ${escapeHtml(until)}${!timing.enforceGenderTiming ? "" : on === "Female" ? ", women only" : on === "Male" ? ", women can come too" : ""}`}${timing.enforceGenderTiming ? "" : " · not enforced"}</span></div>
    <p class="${crowd.full ? "is-full" : ""}" title="${crowd.split}"><strong>${crowd.n}</strong><span>${crowd.cap ? `of ${crowd.cap}` : `${crowd.men}M · ${crowd.women}W`}</span></p>`;
}

// Women's hours have started and a man is still inside: the desk sees who,
// and can check him out right there
function renderWrongHours(snap) {
  const banner = $("gateSessionBanner");
  if (!banner) return;
  let box = $("wrongHours");
  const t = snap.timing;
  const men = t?.enforceGenderTiming && t.activeSession === "Female" ? (snap.insideList || []).filter((r) => r.gender === "Male") : [];
  if (!men.length) {
    box?.remove();
    return;
  }
  if (!box) {
    box = document.createElement("section");
    box.id = "wrongHours";
    box.className = "wrong-hours";
    box.setAttribute("role", "alert");
    banner.after(box);
  }
  box.innerHTML = `
    <div class="wh-head">${icon("ban")}<div><strong>${men.length === 1 ? "A man is" : `${men.length} men are`} still inside</strong><span>It's women's hours now. Ask ${men.length === 1 ? "him" : "them"} to leave.</span></div></div>
    <ul>${men
      .map((r) => `<li><span>${escapeHtml(r.name)}<small>In since ${escapeHtml(fmtTime(r.entry_time))}</small></span><button type="button" data-out-now="${Number(r.visit_id)}">Check out</button></li>`)
      .join("")}</ul>`;
}
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-out-now]");
  if (!btn) return;
  btn.disabled = true;
  try {
    await api(`/api/visits/${btn.dataset.outNow}/force-exit`, { method: "POST" });
    toast("Checked out");
    await refresh();
  } catch (err) {
    btn.disabled = false;
    toast(err.message, "error");
  }
});

// End of the day: one button checks out everyone still inside
function renderCloseGym(snap) {
  const btn = $("closeGymBtn");
  if (!btn) return;
  const n = snap.insideCount || 0;
  btn.classList.toggle("hidden", !n);
  $("closeGymNote").textContent = `Checks out ${n === 1 ? "the 1 person" : `all ${n} people`} still inside`;
}
$("closeGymBtn")?.addEventListener("click", async () => {
  const n = latestSnap?.insideCount || 0;
  const ok = await showDialog({
    title: "Close the gym?",
    message: `This checks out ${n === 1 ? "the 1 person" : `all ${n} people`} still inside. Do it once everyone has left.`,
    icon: "lock",
    tone: "danger",
    confirmText: "Close the gym",
  });
  if (!ok) return;
  try {
    const res = await api("/api/visits/close-all", { method: "POST" });
    toast(res.closed ? `Gym closed. ${res.closed} checked out.` : "Nobody was inside", "ok", "Closed");
    await refresh();
  } catch (err) {
    toast(err.message, "error");
  }
});

// Rep's line in the scan card, matching what's going on at the gym
function renderRepLine(snap) {
  const el = $("gateSay");
  if (!el) return;
  const t = snap.timing;
  const n = snap.insideCount || 0;
  const closed = !t || t.activeSession === "Closed";
  el.textContent = closed
    ? n ? "Closed. Send 'em home!" : "Zzz… gym's closed"
    : t.activeSession === "Female"
    ? "Women's hours. Ladies only!"
    : n >= 25
    ? "Busy day, boss!"
    : n
    ? `${n} in. Keep 'em coming!`
    : "Ready, boss!";
}

function renderSnapshot(snap) {
  latestSnap = snap;
  if (!hasAccess) return;
  renderRepLine(snap);
  // The scanner card wears the colour of the hours that are on
  if ($("scanStage")) $("scanStage").dataset.session = snap.timing?.activeSession || "Closed";
  renderSessionBanner(snap);
  renderWrongHours(snap);
  renderCloseGym(snap);
  if ($("todayVisitsCount")) $("todayVisitsCount").textContent = snap.todayVisits ?? 0;
  const crowd = crowdOf(snap);
  if ($("occupancyBadge")) $("occupancyBadge").textContent = crowd.full ? "Gym is full" : crowd.cap ? `${crowd.free} spots free` : crowd.split;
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
        ${face(row.name, row.photo)}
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
    if ($("gateRep")) $("gateRep").innerHTML = mascot("happy", { size: 96 });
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
  wait: { mood: "curious", hold: 0 },
};
// A different friend cheers each scan, so the guard (and the queue) can tell
// one scan from the next at a glance. Women get Rep in the violet kit.
const CHEERS = {
  entry: [["rep", "excited"], ["disk", "cheer"], ["rep", "fired"], ["sip", "cheer"], ["twins", "happy"]],
  exit: [["rep", "proud"], ["sip", "happy"], ["rep", "happy"], ["disk", "happy"], ["twins", "happy"]],
};
let cheerTurn = 0;
function cheerFor(kind, who) {
  if (kind === "error") return mascot("sad", { size: 230, her: who?.gender === "Female" });
  if (kind === "wait") return mascot("curious", { size: 230, her: who?.gender === "Female" });
  const list = CHEERS[kind];
  const [name, mood] = list[cheerTurn++ % list.length];
  return mascot(mood, { size: 230, who: name, her: who?.gender === "Female" });
}

function showVerdict(kind, { title, who, note, actions = "" }) {
  const box = $("scanFeedback");
  if (!box) return;
  const v = VERDICTS[kind];
  box.className = `verdict ${kind}`;
  box.style.setProperty("--hold", `${v.hold}ms`);
  box.innerHTML = `
    <div class="vd-top"><span class="vd-mark">${icon(kind === "error" ? "ban" : kind === "wait" ? "clock" : kind === "entry" ? "check" : "logout")}</span><strong>${escapeHtml(title)}</strong></div>
    <div class="vd-rep" aria-hidden="true">${cheerFor(kind, who)}</div>
    <div class="vd-who">
      ${who ? `<h2>${escapeHtml(who.name)}</h2><p class="vd-roll">${who.member_type === "staff" ? "Staff" : escapeHtml(who.roll_no)}</p>` : ""}
      ${note ? `<p class="vd-note">${escapeHtml(note)}</p>` : ""}
    </div>
    <div class="vd-actions">${actions}<button type="button" class="vd-next" data-close>${kind === "error" ? "Scan next" : kind === "wait" ? "No, keep them in" : "Next"}</button></div>`;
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

function remember(kind, name, roll, photo = "") {
  if (!$("lastScans")) return;
  lastScans.unshift({ kind, name, roll, photo, at: new Date() });
  lastScans.length = Math.min(lastScans.length, 5);
  $("lastScans").innerHTML = lastScans
    .map((x) => {
      const t = `${x.at.getHours() % 12 || 12}:${String(x.at.getMinutes()).padStart(2, "0")} ${x.at.getHours() < 12 ? "AM" : "PM"}`;
      const word = x.kind === "entry" ? "In" : x.kind === "exit" ? "Out" : "Stopped";
      return `<li>${face(x.name, x.photo)}<div class="who"><strong>${escapeHtml(x.name)}</strong><span>${escapeHtml(x.roll)} · ${t}</span></div><em class="${x.kind}">${word}</em></li>`;
    })
    .join("");
}

let scanBusy = false;
async function submitScan(code, method = "QR", override = false, confirmExit = false) {
  if (scanBusy) return;
  scanBusy = true;
  try {
    const res = await api("/api/scan", {
      method: "POST",
      body: JSON.stringify({ code, method, override, confirmExit }),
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
    remember(isEntry ? "entry" : "exit", s.name, s.roll_no, s.photo || "");
    if (res.snapshot) renderSnapshot(res.snapshot);
  } catch (err) {
    beep("error");
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([80, 60, 80]);
    const who = err.data?.student;
    // A double scan: not an error, just a check with the guard
    if (err.data?.rescan) {
      beep("ok");
      showVerdict("wait", {
        title: "Just came in",
        who,
        note: err.message,
        actions: `<button type="button" class="vd-over" id="confirmExitBtn">Yes, check out</button>`,
      });
      $("confirmExitBtn")?.addEventListener("click", () => {
        closeVerdict();
        submitScan(code, method, false, true);
      });
      return;
    }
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
    // Allowed later, in the browser's settings: open without another tap
    p.onchange = () => p.state === "granted" && !cam.stream && startCamera();
  } catch {
    // Not supported everywhere: the Start camera button still works
  }
}

function cameraSays(msg, problem = false) {
  $("cameraStatus").textContent = msg;
  if (!$("scannerOverlayMsg")) return;
  $("scannerOverlayMsg").textContent = msg;
  $("scannerOverlayMsg").classList.toggle("is-problem", problem);
}

const CAMERA_PROBLEMS = {
  NotAllowedError: "The camera is blocked. Tap the icon beside the web address, open Permissions, and allow Camera.",
  NotFoundError: "No camera found. Use Photo, or type the roll number.",
  NotReadableError: "Another app is using the camera. Close it, then tap the frame again.",
  AbortError: "The camera stopped. Tap the frame to try again.",
  TimeoutError: "The camera didn't start. Tap the frame to try again.",
};
CAMERA_PROBLEMS.SecurityError = CAMERA_PROBLEMS.NotAllowedError;

async function openStream() {
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: cam.facing } }, audio: false });
  } catch (err) {
    // "No" means no: don't ask a second time. Anything else, take any camera there is.
    if (["NotAllowedError", "SecurityError"].includes(err?.name)) throw err;
    return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }
}

async function startCamera() {
  if (cam.starting) return; // a tap while it's already opening
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraSays("This browser can't open the camera here. Use Photo, or type the roll number.", true);
    return;
  }
  cam.starting = true;
  let stream = null;
  try {
    if (cam.stream) stopCamera();
    cam.wanted = true;
    cameraSays("Opening the camera…");
    stream = await openStream();
    cam.stream = stream;
    stream.getVideoTracks()[0]?.addEventListener("ended", () => cam.stream === stream && resumeCamera());

    // On screen first: Safari never starts a video that is hidden
    const video = $("qrVideo");
    video.classList.remove("hidden");
    $("scannerOverlay").classList.add("hidden");
    $("scanLaser").classList.remove("hidden");
    $("switchCameraBtn").classList.remove("hidden");
    $("scanStage").classList.add("live");
    document.documentElement.classList.add("ob-lock"); // full screen: the page behind stays put
    $("toggleCameraBtn").innerHTML = `<span>Stop</span>`;
    video.setAttribute("playsinline", "true");
    video.muted = true;
    video.srcObject = stream;
    await Promise.race([
      video.play(),
      new Promise((_, no) => setTimeout(() => no(Object.assign(new Error("slow camera"), { name: "TimeoutError" })), 8000)),
    ]);
    $("cameraStatus").textContent = "Scanning…";
    scanLoop();
  } catch (err) {
    console.error("Camera:", err?.name, err?.message);
    stream?.getTracks().forEach((t) => t.stop());
    stopCamera();
    cameraSays(CAMERA_PROBLEMS[err?.name] || `The camera didn't open (${err?.message || err}). Use Photo, or type the roll number.`, true);
  } finally {
    cam.starting = false;
  }
}

// A call, the lock screen or another app takes the camera away: when the guard
// is back, so is the scanner
function resumeCamera() {
  if (!cam.wanted || cam.starting || document.hidden) return;
  const track = cam.stream?.getVideoTracks()[0];
  if (track?.readyState === "live" && !track.muted) return void $("qrVideo").play().catch(() => {});
  startCamera();
}
document.addEventListener("visibilitychange", () => !document.hidden && setTimeout(resumeCamera, 300));

function stopCamera() {
  cam.wanted = false;
  if (cam.timer) {
    cancelAnimationFrame(cam.timer);
    cam.timer = null;
  }
  if (cam.stream) {
    cam.stream.getTracks().forEach((t) => t.stop());
    cam.stream = null;
  }
  $("qrVideo").srcObject = null;
  $("qrVideo").classList.add("hidden");
  $("scannerOverlay").classList.remove("hidden");
  $("scanLaser").classList.add("hidden");
  $("switchCameraBtn").classList.add("hidden");
  $("scanStage").classList.remove("live");
  document.documentElement.classList.remove("ob-lock");
  $("toggleCameraBtn").innerHTML = `${icon("camera")}<span>Start camera</span>`;
  cameraSays("Hold their phone in the frame. In or out, it knows.");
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
      // Not while a result is up: the guard reads it first
      if (!stillThere && !scanBusy && $("scanFeedback").classList.contains("hidden")) {
        cam.lastCode = decoded.data;
        submitScan(decoded.data, "QR");
      }
    }
  }
  cam.timer = requestAnimationFrame(scanLoop);
}

$("scannerOverlay")?.addEventListener("click", () => startCamera());
$("tapToScan")?.addEventListener("click", (e) => {
  e.stopPropagation();
  startCamera();
});
$("typeRollBtn")?.addEventListener("click", () => {
  const input = $("manualCodeInput");
  input?.scrollIntoView({ behavior: "smooth", block: "center" });
  input?.focus({ preventScroll: true });
});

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
