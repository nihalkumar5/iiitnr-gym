import { $, api, applyLook, dayPicker, daysToSet, escapeHtml, initShell, slotsFor, DAY_NAMES, toast, setAvatar, showDialog, icon } from "/shared.js?v=29";
import { mascot } from "/mascot.js?v=23";

let gymTitle = "IIIT-NR Gym";
const ROLE_LABEL = { student: "Student", gatekeeper: "Gate guard", admin: "Admin" };
let currentStudent = null;
let gymDays = new Set();
let latestTiming = null;

initShell("profile", (snap) => {
  gymTitle = snap.gymName;
  if ($("idCardGymTitle")) $("idCardGymTitle").textContent = gymTitle;
  if (snap.timing) {
    latestTiming = snap.timing;
    if (currentStudent) renderIdCard(currentStudent);
  }
});

function setGenderSelection(gender) {
  $("regGenderInput").value = gender || "";
  document.querySelectorAll("#genderToggle .gender-opt").forEach((btn) => {
    btn.classList.remove("active-male", "active-female");
    if (btn.dataset.gender === "Male" && gender === "Male") {
      btn.classList.add("active-male");
    }
    if (btn.dataset.gender === "Female" && gender === "Female") {
      btn.classList.add("active-female");
    }
  });
}

// Staff have no roll number or branch: hide those, and don't send them
function setTypeSelection(type) {
  const staff = type === "staff";
  $("regTypeInput").value = staff ? "staff" : "student";
  document.querySelectorAll("#typeToggle .gender-opt").forEach((btn) => {
    const on = btn.dataset.type === $("regTypeInput").value;
    btn.classList.toggle("active-male", on);
    btn.setAttribute("aria-pressed", on);
  });
  $("studentOnlyRow").classList.toggle("hidden", staff);
  $("studentOnlyRow").querySelectorAll("input").forEach((i) => (i.disabled = staff));
}
document.querySelectorAll("#typeToggle .gender-opt").forEach((btn) => {
  btn.addEventListener("click", () => setTypeSelection(btn.dataset.type));
});

document.querySelectorAll("#genderToggle .gender-opt").forEach((btn) => {
  btn.addEventListener("click", () => setGenderSelection(btn.dataset.gender));
});

function renderIdCard(student) {
  currentStudent = student;
  $("digitalIdCard").classList.remove("hidden");
  const face = $("idCardFace");
  face.classList.remove("male", "female");
  if (student.gender === "Male") face.classList.add("male");
  if (student.gender === "Female") face.classList.add("female");

  $("idCardName").textContent = student.name;
  // Long names get a smaller size so they always fit beside Rep
  const longest = Math.max(...student.name.split(/\s+/).map((w) => w.length));
  $("idCardName").classList.toggle("is-long", student.name.length > 18 || longest > 10);
  const staff = student.member_type === "staff";
  $("idCardRoll").textContent = staff ? student.email || student.roll_no : student.roll_no;
  $("idCardBranch").textContent = staff ? "Staff" : student.branch || "IIIT-NR";
  $("idCardGender").textContent = student.gender || "Not chosen";
  $("idCardGender").classList.toggle("muted", !student.gender);
  $("idCardGender").textContent = student.gender || "Not set";
  $("idCardEmail").textContent = student.email || "–";
  $("idCardPhone").textContent = student.phone || "Not added";
  const days = [...daysToSet(student.training_days)];
  $("idCardDays").textContent = days.length === 7 ? "Every day" : days.map((n) => DAY_NAMES[n - 1].slice(0, 3)).join(", ") || "Not chosen";

  const slotsEl = $("idCardSlots");
  const slots = student.gender ? slotsFor(latestTiming, student.gender) : [];
  if (slots.length) slotsEl.innerHTML = slots.map((x) => `<span>${escapeHtml(x)}</span>`).join("");
  else slotsEl.textContent = student.gender
    ? "No hours set"
    : "Choose Male or Female below";
  slotsEl.classList.toggle("muted", !slots.length);

  const pill = $("idCardRolePill");
  pill.textContent = student.is_banned ? "Banned" : (student.role !== "student" && ROLE_LABEL[student.role]) || (staff ? "Staff" : "Student");
  pill.classList.toggle("banned", Boolean(student.is_banned));

  $("idCardRep").innerHTML = student.photo
    ? `<img class="id-photo" src="${escapeHtml(student.photo)}" alt="" />`
    : mascot(student.is_banned ? "sad" : "happy", { size: 120 });
  renderPhoto(student);

  const qrBox = $("idCardQrBox");
  qrBox.innerHTML = "";
  if (typeof window.qrcode === "function") {
    const qr = window.qrcode(0, "M");
    qr.addData(student.qr_token);
    qr.make();
    const img = document.createElement("img");
    img.src = qr.createDataURL(6, 24);
    img.alt = `QR code for ${student.roll_no}`;
    img.width = 96;
    img.height = 96;
    qrBox.appendChild(img);
  }
}

// ---- QR, big: for the guard's scanner, or a phone held at arm's length ----
let zoomEl = null;
let zoomFrom = null;
function openQrZoom() {
  const s = currentStudent;
  if (!s || typeof window.qrcode !== "function") return;
  const qr = window.qrcode(0, "M");
  qr.addData(s.qr_token);
  qr.make();
  const staff = s.member_type === "staff";
  zoomFrom = document.activeElement;
  zoomEl = document.createElement("div");
  zoomEl.className = "qr-zoom";
  zoomEl.setAttribute("role", "dialog");
  zoomEl.setAttribute("aria-modal", "true");
  zoomEl.setAttribute("aria-label", "Your QR code");
  const initialsOf = (n) => String(n || "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  zoomEl.innerHTML = `
    <div class="qz-ticket">
      <button type="button" class="qz-close" aria-label="Close">${icon("x")}</button>
      <div class="qz-top">
        <div class="qz-head">
          <img src="/iiitnr-logo.png" alt="" width="36" height="36" />
          <span><b>IIIT-NR Gym</b><small>Member pass</small></span>
          <i class="qz-ready"><em></em>Ready</i>
        </div>
        <div class="qz-qr"><img src="${qr.createDataURL(12, 48)}" alt="QR code for ${escapeHtml(s.name)}" /></div>
      </div>
      <div class="qz-bottom">
        <span class="qz-face">${s.photo ? `<img src="${escapeHtml(s.photo)}" alt="" />` : escapeHtml(initialsOf(s.name))}</span>
        <span class="qz-who"><b>${escapeHtml(s.name)}</b><small>${escapeHtml(staff ? "Staff" : s.roll_no)}</small></span>
        <span class="qz-hint">Show at<br />the gate</span>
      </div>
    </div>`;
  zoomEl.addEventListener("click", closeQrZoom);
  document.body.appendChild(zoomEl);
  document.documentElement.classList.add("ob-lock");
  requestAnimationFrame(() => zoomEl.classList.add("open"));
  zoomEl.querySelector(".qz-close").focus({ preventScroll: true });
}
function closeQrZoom() {
  if (!zoomEl) return;
  const el = zoomEl;
  zoomEl = null;
  el.classList.remove("open");
  document.documentElement.classList.remove("ob-lock");
  setTimeout(() => el.remove(), 220);
  zoomFrom?.focus?.({ preventScroll: true });
}
$("idCardQrBox").addEventListener("click", openQrZoom);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeQrZoom();
});

function fillForm(student, user, name) {
  const form = $("registerForm");
  $("regEmailInput").value = user.email;
  if (!student) return;
  form.querySelector('input[name="roll_no"]').value = student.roll_no || "";
  form.querySelector('input[name="branch"]').value = student.branch || "";
  form.querySelector('input[name="phone"]').value = student.phone || "";
  form.querySelector('input[name="name"]').value = name || student.name;
  setGenderSelection(student.gender || "");
  setTypeSelection(student.member_type);
  gymDays = daysToSet(student.training_days);
  dayPicker($("regDays"), gymDays);
}

// ---- Profile photo: placed by hand, then cropped and shrunk here so it stays small ----
function renderPhoto(student) {
  setAvatar($("profilePhoto"), student.name, student.photo);
  $("photoBtn").textContent = student.photo ? "Change" : "Add photo";
  $("photoRemove").classList.toggle("hidden", !student.photo);
}
function openPicture(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      reject(new Error("That file isn't a picture we can open."));
    };
    img.src = URL.createObjectURL(file);
  });
}

// The preview: drag to move, pinch, scroll or slide to zoom. What's in the
// circle is what gets saved, and nothing is saved until "Set photo".
let photoEditor = null;
function openPhotoEditor(first) {
  const before = document.activeElement;
  const wrap = document.createElement("div");
  wrap.className = "dlg ph";
  wrap.innerHTML = `
    <div class="dlg-backdrop"></div>
    <div class="dlg-panel ph-panel" role="dialog" aria-modal="true" aria-labelledby="phTitle">
      <button type="button" class="ph-x" aria-label="Close without saving">${icon("x")}</button>
      <h3 id="phTitle">Set your photo</h3>
      <p class="dlg-msg">Drag to move, pinch to zoom</p>
      <div class="ph-stage" tabindex="0" role="group" aria-label="Photo position. Use the arrow keys to move it."><span class="ph-ring"></span></div>
      <label class="ph-zoom"><span class="ph-small" aria-hidden="true"></span><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom" /><span class="ph-big" aria-hidden="true"></span></label>
      <p class="ph-err" role="alert"></p>
      <div class="dlg-actions"><button type="button" class="btn btn-ghost ph-other">Choose another</button><button type="button" class="btn btn-primary ph-set">Set photo</button></div>
    </div>`;
  const q = (c) => wrap.querySelector(c);
  const stage = q(".ph-stage");
  const slider = q(".ph-zoom input");
  let img = null;
  let x = 0; // where the picture's middle sits, from the middle of the circle
  let y = 0;
  let zoom = 1;
  let busy = false;

  const side = () => stage.clientWidth;
  const scale = () => (side() / Math.min(img.naturalWidth, img.naturalHeight)) * zoom;
  function place() {
    const k = scale();
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    // the circle is always full: no empty edges
    const mx = Math.max(0, (w - side()) / 2);
    const my = Math.max(0, (h - side()) / 2);
    x = Math.min(mx, Math.max(-mx, x));
    y = Math.min(my, Math.max(-my, y));
    Object.assign(img.style, { width: `${w}px`, height: `${h}px`, transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` });
    slider.value = zoom;
    slider.style.setProperty("--at", `${((zoom - 1) / 3) * 100}%`);
  }
  // Zoom towards a point (from the middle of the circle), so what's under it stays put
  function zoomTo(z, px = 0, py = 0) {
    const next = Math.min(4, Math.max(1, z));
    x = px - (px - x) * (next / zoom);
    y = py - (py - y) * (next / zoom);
    zoom = next;
    place();
  }
  function show(picture) {
    if (img) {
      URL.revokeObjectURL(img.src);
      img.remove();
    }
    img = picture;
    img.alt = "";
    img.draggable = false;
    stage.prepend(img);
    x = y = 0;
    zoom = 1;
    q(".ph-err").textContent = "";
    place();
  }

  const fingers = new Map();
  const middle = () => {
    const r = stage.getBoundingClientRect();
    const p = [...fingers.values()];
    const cx = p.reduce((t, f) => t + f.x, 0) / p.length;
    const cy = p.reduce((t, f) => t + f.y, 0) / p.length;
    return { x: cx - r.left - r.width / 2, y: cy - r.top - r.height / 2, gap: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  };
  stage.addEventListener("pointerdown", (e) => {
    if (busy || fingers.size > 1) return;
    stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.classList.add("moving");
  });
  stage.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    const was = middle();
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = middle();
    x += now.x - was.x;
    y += now.y - was.y;
    if (was.gap && now.gap) zoomTo(zoom * (now.gap / was.gap), now.x, now.y);
    else place();
  });
  for (const type of ["pointerup", "pointercancel"]) {
    stage.addEventListener(type, (e) => {
      fingers.delete(e.pointerId);
      if (!fingers.size) stage.classList.remove("moving");
    });
  }
  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (busy) return;
      const r = stage.getBoundingClientRect();
      zoomTo(zoom * Math.exp(-e.deltaY * 0.002), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    },
    { passive: false }
  );
  slider.addEventListener("input", () => zoomTo(Number(slider.value)));

  function close() {
    if (busy) return;
    photoEditor = null;
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", place);
    URL.revokeObjectURL(img.src);
    wrap.classList.remove("open");
    setTimeout(() => wrap.remove(), 300);
    before?.focus?.({ preventScroll: true });
  }
  const STEP = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] };
  function onKey(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      return close();
    }
    if (STEP[e.key] && document.activeElement === stage && !busy) {
      e.preventDefault();
      x += STEP[e.key][0];
      y += STEP[e.key][1];
      return place();
    }
    if (e.key !== "Tab") return;
    const stops = [q(".ph-x"), stage, slider, q(".ph-other"), q(".ph-set")];
    const edge = e.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement === edge || !wrap.contains(document.activeElement)) {
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0]).focus();
    }
  }
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", place);
  q(".dlg-backdrop").addEventListener("click", close);
  q(".ph-x").addEventListener("click", close);
  q(".ph-other").addEventListener("click", () => $("photoInput").click());

  q(".ph-set").addEventListener("click", async () => {
    if (busy) return;
    const k = scale();
    const crop = side() / k; // the circle's width, in the picture's own pixels
    const size = Math.round(Math.min(360, Math.max(160, crop)));
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; // see-through pictures get a white back, not black
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, img.naturalWidth / 2 - (side() / 2 + x) / k, img.naturalHeight / 2 - (side() / 2 + y) / k, crop, crop, 0, 0, size, size);
    busy = true;
    wrap.classList.add("saving");
    q(".ph-set").textContent = "Saving…";
    q(".ph-err").textContent = "";
    try {
      await savePhoto(canvas.toDataURL("image/jpeg", 0.85));
      busy = false;
      close();
      toast("Photo updated");
    } catch (err) {
      busy = false;
      q(".ph-err").textContent = err.message;
    }
    wrap.classList.remove("saving");
    q(".ph-set").textContent = "Set photo";
  });

  document.body.appendChild(wrap);
  show(first);
  photoEditor = { show };
  requestAnimationFrame(() => wrap.classList.add("open"));
  setTimeout(() => q(".ph-set").focus({ preventScroll: true }), 60);
}
async function savePhoto(photo) {
  const res = await api("/api/auth/profile", { method: "PATCH", body: JSON.stringify({ photo }) });
  renderIdCard(res.student);
  setAvatar($("accountAvatar"), res.student.name, res.student.photo);
  setAvatar($("accountAvatarLg"), res.student.name, res.student.photo);
  return res.student;
}
$("photoBtn").addEventListener("click", () => $("photoInput").click());
$("photoInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    const picture = await openPicture(file);
    if (photoEditor) photoEditor.show(picture); // "Choose another"
    else openPhotoEditor(picture);
  } catch (err) {
    toast(err.message, "error");
  }
});
$("photoRemove").addEventListener("click", async () => {
  const ok = await showDialog({ title: "Remove your photo?", message: "Your initials will show instead.", icon: "user", confirmText: "Remove" });
  if (!ok) return;
  try {
    await savePhoto("");
    toast("Photo removed");
  } catch (err) {
    toast(err.message, "error");
  }
});

// Details are for reading; the form only opens when asked for
let signedIn = null;
function openEdit(open) {
  $("profileEditCard").classList.toggle("hidden", !open);
  $("editOpen").classList.toggle("hidden", open);
  $("editOpen").setAttribute("aria-expanded", open);
  $("registerMessage").className = "hidden";
  if (open && currentStudent) $("profileEditCard").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("editOpen").addEventListener("click", () => openEdit(true));
$("editClose").addEventListener("click", () => {
  fillForm(currentStudent, signedIn); // drop anything typed but not saved
  openEdit(false);
  $("editOpen").focus({ preventScroll: true });
});

async function loadProfile() {
  try {
    const data = await api("/api/auth/me");
    if (!data.user) {
      $("authUserPill").classList.add("hidden");
      $("profileSignedOutCard").classList.remove("hidden");
      $("profileEditCard").classList.add("hidden");
      $("digitalIdCard").classList.add("hidden");
      return;
    }

    $("authUserPill").classList.remove("hidden");
    $("authUserEmail").textContent = data.isAdmin
      ? `${data.user.email} (Admin)`
      : data.user.email;
    $("profileSignedOutCard").classList.add("hidden");

    signedIn = data.user;
    const name = data.student?.name || data.user.name || "";
    $("verifiedEmailBadge").textContent = data.user.email;

    if (!data.student) {
      $("noMemberEmail").textContent = data.user.email;
      $("noMemberRep").innerHTML = mascot("curious", { size: 190 });
      $("noMemberCard").classList.remove("hidden");
      return;
    }
    fillForm(data.student, data.user, name);
    // The gate needs their hours: go straight to the form
    if (!data.student.gender) openEdit(true);
    renderIdCard(data.student);
  } catch (err) {
    console.error("Profile load error:", err);
  }
}

$("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const msgEl = $("registerMessage");
  msgEl.className = "hidden";

  const payload = Object.fromEntries(new FormData(form).entries());
  payload.training_days = [...gymDays];
  try {
    const res = await api("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    applyLook(res.student.gender);
    renderIdCard(res.student);
    openEdit(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast("Saved");
  } catch (err) {
    msgEl.className = "error-text";
    msgEl.textContent = err.message;
  }
});

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  let t = String(text || "");
  if (ctx.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

const loadImage = (src) =>
  new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });

// Break a name over at most two lines
function twoLines(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/);
  let first = words.shift() || "";
  while (words.length && ctx.measureText(`${first} ${words[0]}`).width <= maxWidth) first += ` ${words.shift()}`;
  return [first, words.join(" ")].filter(Boolean).map((t) => fitText(ctx, t, maxWidth));
}

// Draws the same badge as the page, at print size, as a PNG. Wide on a computer,
// like a printed card; tall on a phone, so it fills the screen at the gate.
$("downloadIdBtn").addEventListener("click", async () => {
  if (!currentStudent) return;
  const s = currentStudent;
  const FONT = '"Bricolage Grotesque", "Inter Tight", system-ui, sans-serif';
  const tall = matchMedia("(max-width: 860px)").matches;
  const [seal, photo, rep] = await Promise.all([
    loadImage("/iiitnr-logo.png"),
    s.photo && !s.is_banned ? loadImage(s.photo) : null,
    loadImage(`/rep/${s.gender === "Female" ? "her" : "rep"}-${s.is_banned ? "sad" : "happy"}.webp`),
    document.fonts.load(`700 60px ${FONT}`),
    document.fonts.load(`500 24px ${FONT}`),
  ]);
  const INK = "#1c1917";
  const W = tall ? 1080 : 1012;
  const H = tall ? 1720 : 660;
  const P = tall ? 64 : 44;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const text = (t, x, y, weight, size, color = INK, track = 0) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.letterSpacing = `${track}px`;
    ctx.fillStyle = color;
    ctx.fillText(t, x, y);
  };
  const box = (x, y, w, h, r, color) => {
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
  };

  // Their photo in a white ring, or Rep
  const portrait = (cx, cy, r) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#dfe4ff";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (photo) ctx.drawImage(photo, cx - r, cy - r, r * 2, r * 2);
    else if (rep) ctx.drawImage(rep, cx - r * 1.05, cy - r * 1.2, r * 2, r * 2); // his picture sits low in its frame
    ctx.restore();
  };
  const save = () => {
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${s.roll_no}-gym-id-card.png`;
    a.click();
  };
  const slots = s.gender ? slotsFor(latestTiming, s.gender) : [];
  const who = s.member_type === "staff" ? s.email || s.roll_no : s.roll_no;
  const branch = s.member_type === "staff" ? "Staff" : s.branch || "IIIT-NR";
  const role = s.is_banned ? "Banned" : (s.role !== "student" && ROLE_LABEL[s.role]) || (s.member_type === "staff" ? "Staff" : "Student");

  // Card, flower and lanyard slot
  roundRect(ctx, 0, 0, W, H, 56);
  ctx.clip();
  const face = getComputedStyle($("idCardFace"));
  ctx.fillStyle = face.backgroundColor;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = getComputedStyle($("idCardFace").querySelector(".fl-flower")).fill;
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate(W - 150, tall ? 330 : 130);
    ctx.rotate((i * Math.PI) / 4);
    if (tall) ctx.scale(1.9, 1.9);
    ctx.beginPath();
    ctx.ellipse(0, -150, 48, 122, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  box(W / 2 - 70, 24, 140, 16, 8, INK);
  if (tall) {
    drawTall();
    return save();
  }

  // Seal and gym name
  ctx.beginPath();
  ctx.arc(P + 36, 102, 36, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  if (seal) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(P + 36, 102, 33, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(seal, P + 3, 69, 66, 66);
    ctx.restore();
  }
  ctx.font = `700 30px ${FONT}`;
  text(fitText(ctx, gymTitle, 420), P + 88, 98, 700, 30, INK, -0.6);
  text("Member ID", P + 88, 128, 500, 23, "#2f3670");

  // Role pill
  ctx.font = `700 24px ${FONT}`;
  ctx.letterSpacing = "0px";
  const rw = ctx.measureText(role).width + 48;
  box(W - P - rw, 76, rw, 52, 26, s.is_banned ? "#c42032" : "#ffffff");
  text(role, W - P - rw + 24, 110, 700, 24, s.is_banned ? "#ffffff" : INK);

  // Rep stands on the white panel
  const panelY = 400;
  if (photo) portrait(W - P - 130, panelY - 130, 104);
  else if (rep) ctx.drawImage(rep, W - P - 300, panelY - 283, 300, 300);

  // Name and roll number
  ctx.font = `700 72px ${FONT}`;
  ctx.letterSpacing = "-2.5px";
  const lines = twoLines(ctx, s.name, 560);
  const top = lines.length > 1 ? 224 : 268;
  lines.forEach((l, i) => text(l, P, top + i * 70, 700, 72, INK, -2.5));
  text(who, P, top + (lines.length - 1) * 70 + 48, 500, 30, "#2f3670");

  // Panel: QR and details
  box(28, panelY, W - 56, H - panelY - 28, 40, "#ffffff");
  const qrImg = $("idCardQrBox").querySelector("img");
  if (qrImg) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImg, 56, panelY + 24, 184, 184);
    ctx.imageSmoothingEnabled = true;
  }
  const field = (k, v, x, y, w) => {
    text(k, x, y, 500, 22, "#78716c");
    ctx.font = `700 30px ${FONT}`;
    ctx.letterSpacing = "-0.6px";
    text(fitText(ctx, v, w), x, y + 36, 700, 30, INK, -0.6);
  };
  field("Branch", branch, 280, panelY + 52, 300);
  field("Hours", s.gender || "Not chosen", 620, panelY + 52, 320);
  field("You can come at", slots.join("   ") || "–", 280, panelY + 146, W - 280 - 60);

  save();

  // Tall card: everything on one middle line, with a QR big enough to scan off the screen
  function drawTall() {
    const mid = W / 2;
    const centre = (t, y, weight, size, color = INK, track = 0, max = W - P * 2) => {
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.letterSpacing = `${track}px`;
      const fit = fitText(ctx, t, max);
      text(fit, mid - ctx.measureText(fit).width / 2, y, weight, size, color, track);
    };
    // Seal, gym name, role
    ctx.beginPath();
    ctx.arc(P + 46, 136, 46, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    if (seal) ctx.drawImage(seal, P + 5, 95, 82, 82);
    ctx.font = `700 42px ${FONT}`;
    ctx.letterSpacing = "-0.8px";
    text(fitText(ctx, gymTitle, 480), P + 112, 130, 700, 42, INK, -0.8);
    text("Member ID", P + 112, 170, 500, 30, "#2f3670");
    ctx.font = `700 32px ${FONT}`;
    ctx.letterSpacing = "0px";
    const rw = ctx.measureText(role).width + 60;
    box(W - P - rw, 102, rw, 68, 34, s.is_banned ? "#c42032" : "#ffffff");
    text(role, W - P - rw + 30, 147, 700, 32, s.is_banned ? "#ffffff" : INK);

    portrait(mid, 400, 160);

    // Name on one line if it fits, else two; then everything below follows it
    let size = 92;
    let lines;
    for (; ; size -= 6) {
      ctx.font = `800 ${size}px ${FONT}`;
      ctx.letterSpacing = `${-size * 0.045}px`;
      const words = s.name.trim().split(/\s+/);
      const whole = ctx.measureText(s.name).width <= W - P * 2;
      lines = whole ? [s.name] : twoLines(ctx, s.name, W - P * 2);
      if (whole || size <= 62 || (words.length > 1 && !lines.some((l) => l.endsWith("…")))) break;
    }
    let y = 690;
    if (lines.length > 1) y -= 34;
    lines.forEach((l, i) => centre(l, y + i * size, 800, size, INK, -size * 0.045));
    y += (lines.length - 1) * size + 60;
    centre(who, y, 700, 40, "#2f3670", s.member_type === "staff" ? 0 : 2.4);

    // Panel: the QR, then their details
    const top = 850;
    box(28, top, W - 56, H - top - 28, 56, "#ffffff");
    if (typeof window.qrcode === "function") {
      const qr = window.qrcode(0, "M");
      qr.addData(s.qr_token);
      qr.make();
      const n = qr.getModuleCount();
      const cell = Math.floor(470 / n); // whole pixels, so every square is sharp
      const x0 = Math.round(mid - (n * cell) / 2);
      ctx.fillStyle = "#000000";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(x0 + c * cell, top + 56 + r * cell, cell, cell);
    }
    const line = top + 590;
    const pair = (k, v, x, w) => {
      text(k, x, line, 500, 30, "#78716c");
      ctx.font = `700 44px ${FONT}`;
      ctx.letterSpacing = "-1px";
      text(fitText(ctx, v, w), x, line + 52, 700, 44, INK, -1);
    };
    pair("Branch", branch, 92, 400);
    pair("Hours", s.gender || "Not chosen", mid + 40, 400);
    text("You can come at", 92, line + 124, 500, 30, "#78716c");
    ctx.font = `700 40px ${FONT}`;
    ctx.letterSpacing = "-0.8px";
    text(fitText(ctx, slots.join("   ") || "–", W - 184), 92, line + 174, 700, 40, INK, -0.8);
  }
});

$("printIdBtn").addEventListener("click", () => window.print());

loadProfile();
