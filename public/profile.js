import { $, api, applyLook, dayPicker, daysToSet, escapeHtml, initShell, slotsFor, DAY_NAMES, toast, setAvatar, showDialog, icon } from "/shared.js?v=28";
import { mascot } from "/mascot.js?v=23";

let gymTitle = "IIIT-NR Gym";
const ROLE_LABEL = { student: "Student", gatekeeper: "Gatekeeper", admin: "Admin" };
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

// ---- Profile photo: cropped to a square and shrunk here, so it stays small ----
function renderPhoto(student) {
  setAvatar($("profilePhoto"), student.name, student.photo);
  $("photoBtn").textContent = student.photo ? "Change" : "Add photo";
  $("photoRemove").classList.toggle("hidden", !student.photo);
}
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const size = Math.min(360, side);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      canvas.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't a picture we can open."));
    };
    img.src = url;
  });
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
  $("photoBtn").disabled = true;
  try {
    await savePhoto(await shrinkPhoto(file));
    toast("Photo updated");
  } catch (err) {
    toast(err.message, "error");
  } finally {
    $("photoBtn").disabled = false;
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

// Draws the same badge as the page, at print size, as a PNG.
$("downloadIdBtn").addEventListener("click", async () => {
  if (!currentStudent) return;
  const s = currentStudent;
  const FONT = '"Bricolage Grotesque", "Inter Tight", system-ui, sans-serif';
  const [seal, rep] = await Promise.all([
    loadImage("/iiitnr-logo.png"),
    loadImage(`/rep/${s.gender === "Female" ? "her" : "rep"}-${s.is_banned ? "sad" : "happy"}.webp`),
    document.fonts.load(`700 60px ${FONT}`),
    document.fonts.load(`500 24px ${FONT}`),
  ]);
  const INK = "#1c1917";
  const W = 1012;
  const H = 660;
  const P = 44;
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

  // Card, flower and lanyard slot
  roundRect(ctx, 0, 0, W, H, 56);
  ctx.clip();
  const face = getComputedStyle($("idCardFace"));
  ctx.fillStyle = face.backgroundColor;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = getComputedStyle($("idCardFace").querySelector(".fl-flower")).fill;
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate(W - 150, 130);
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.ellipse(0, -150, 48, 122, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  box(W / 2 - 70, 24, 140, 16, 8, INK);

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
  const role = s.is_banned ? "Banned" : ROLE_LABEL[s.role] || "Student";
  ctx.font = `700 24px ${FONT}`;
  ctx.letterSpacing = "0px";
  const rw = ctx.measureText(role).width + 48;
  box(W - P - rw, 76, rw, 52, 26, s.is_banned ? "#c42032" : "#ffffff");
  text(role, W - P - rw + 24, 110, 700, 24, s.is_banned ? "#ffffff" : INK);

  // Rep stands on the white panel
  const panelY = 400;
  if (rep) ctx.drawImage(rep, W - P - 300, panelY - 283, 300, 300);

  // Name and roll number
  ctx.font = `700 72px ${FONT}`;
  ctx.letterSpacing = "-2.5px";
  const lines = twoLines(ctx, s.name, 560);
  const top = lines.length > 1 ? 224 : 268;
  lines.forEach((l, i) => text(l, P, top + i * 70, 700, 72, INK, -2.5));
  text(s.member_type === "staff" ? s.email || s.roll_no : s.roll_no, P, top + (lines.length - 1) * 70 + 48, 500, 30, "#2f3670");

  // Panel: QR and details
  box(28, panelY, W - 56, H - panelY - 28, 40, "#ffffff");
  const qrImg = $("idCardQrBox").querySelector("img");
  if (qrImg) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImg, 56, panelY + 24, 184, 184);
    ctx.imageSmoothingEnabled = true;
  }
  const slots = s.gender ? slotsFor(latestTiming, s.gender) : [];
  const field = (k, v, x, y, w) => {
    text(k, x, y, 500, 22, "#78716c");
    ctx.font = `700 30px ${FONT}`;
    ctx.letterSpacing = "-0.6px";
    text(fitText(ctx, v, w), x, y + 36, 700, 30, INK, -0.6);
  };
  field("Branch", s.member_type === "staff" ? "Staff" : s.branch || "IIIT-NR", 280, panelY + 52, 300);
  field("Hours", s.gender || "Not chosen", 620, panelY + 52, 320);
  field("You can come at", slots.join("   ") || "–", 280, panelY + 146, W - 280 - 60);

  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `${s.roll_no}-gym-id-card.png`;
  a.click();
});

$("printIdBtn").addEventListener("click", () => window.print());

loadProfile();
