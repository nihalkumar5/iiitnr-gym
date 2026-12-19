import { $, api, applyLook, dayPicker, daysToSet, escapeHtml, initShell } from "/shared.js?v=21";
import { mascot } from "/mascot.js?v=21";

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
  $("idCardRoll").textContent = student.roll_no;
  $("idCardBranch").textContent = student.branch || "IIIT-NR";
  $("idCardGender").textContent = student.gender || "Not chosen";
  $("idCardGender").classList.toggle("muted", !student.gender);
  $("idCardEmail").textContent = student.email || "–";
  $("idCardPhone").textContent = student.phone || "–";

  const slotsEl = $("idCardSlots");
  const slots = !latestTiming
    ? []
    : student.gender === "Male"
    ? latestTiming.maleSlots
    : student.gender === "Female"
    ? latestTiming.femaleSlots
    : [];
  if (slots.length) slotsEl.innerHTML = slots.map((x) => `<span>${escapeHtml(x)}</span>`).join("");
  else slotsEl.textContent = student.gender
    ? "No hours set"
    : "Choose Male or Female below";
  slotsEl.classList.toggle("muted", !slots.length);

  const pill = $("idCardRolePill");
  pill.textContent = student.is_banned ? "Banned" : ROLE_LABEL[student.role] || "Student";
  pill.classList.toggle("banned", Boolean(student.is_banned));

  $("idCardRep").innerHTML = mascot(student.is_banned ? "sad" : "happy", { size: 126 });

  const qrBox = $("idCardQrBox");
  qrBox.innerHTML = "";
  if (typeof window.qrcode === "function") {
    const qr = window.qrcode(0, "M");
    qr.addData(student.qr_token);
    qr.make();
    const img = document.createElement("img");
    img.src = qr.createDataURL(6, 0);
    img.alt = `QR code for ${student.roll_no}`;
    img.width = 96;
    img.height = 96;
    qrBox.appendChild(img);
  }
}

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
    $("profileEditCard").classList.remove("hidden");

    const name = data.student?.name || data.user.name || "";
    $("verifiedEmailBadge").textContent = data.user.email;

    const regForm = $("registerForm");
    $("regEmailInput").value = data.user.email;
    if (data.student) {
      regForm.querySelector('input[name="roll_no"]').value = data.student.roll_no || "";
      regForm.querySelector('input[name="branch"]').value = data.student.branch || "";
      regForm.querySelector('input[name="phone"]').value = data.student.phone || "";
      regForm.querySelector('input[name="name"]').value = name;
      setGenderSelection(data.student.gender || "");
      gymDays = daysToSet(data.student.training_days);
      dayPicker($("regDays"), gymDays);
      renderIdCard(data.student);
    }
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
    msgEl.className = "success-text";
    msgEl.textContent = `Saved. Your ID card is up to date.`;
    applyLook(res.student.gender);
    renderIdCard(res.student);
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
  text(s.roll_no, P, top + (lines.length - 1) * 70 + 48, 500, 30, "#2f3670");

  // Panel: QR and details
  box(28, panelY, W - 56, H - panelY - 28, 40, "#ffffff");
  const qrImg = $("idCardQrBox").querySelector("img");
  if (qrImg) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImg, 56, panelY + 24, 184, 184);
    ctx.imageSmoothingEnabled = true;
  }
  const slots = !latestTiming
    ? []
    : s.gender === "Male"
    ? latestTiming.maleSlots
    : s.gender === "Female"
    ? latestTiming.femaleSlots
    : [];
  const field = (k, v, x, y, w) => {
    text(k, x, y, 500, 22, "#78716c");
    ctx.font = `700 30px ${FONT}`;
    ctx.letterSpacing = "-0.6px";
    text(fitText(ctx, v, w), x, y + 36, 700, 30, INK, -0.6);
  };
  field("Branch", s.branch || "IIIT-NR", 280, panelY + 52, 300);
  field("Hours", s.gender || "Not chosen", 620, panelY + 52, 320);
  field("You can come at", slots.join("   ") || "–", 280, panelY + 146, W - 280 - 60);

  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `${s.roll_no}-gym-id-card.png`;
  a.click();
});

$("printIdBtn").addEventListener("click", () => window.print());

$("logoutBtn").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST" });
  window.location.href = "/";
});

loadProfile();
