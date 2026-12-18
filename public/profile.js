import { $, api, avatarColor, initials, initShell } from "/shared.js?v=21";

let gymTitle = "IIIT-NR GYM";
let currentStudent = null;
let latestTiming = null;

initShell("profile", (snap) => {
  gymTitle = snap.gymName.toUpperCase();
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
  $("idCardRoll").textContent = student.roll_no;
  $("idCardBranch").textContent = student.branch || "IIIT-NR";
  $("idCardGender").textContent = student.gender || "Not chosen";
  $("idCardGender").parentElement.classList.toggle("muted", !student.gender);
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
  slotsEl.textContent = slots.length
    ? slots.join("  ·  ")
    : student.gender
    ? "No hours set"
    : "Choose Male or Female below";
  slotsEl.classList.toggle("muted", !slots.length);

  const roleLabel = { student: "Student", gatekeeper: "Gatekeeper", admin: "Admin" };
  const pill = $("idCardRolePill");
  pill.textContent = student.is_banned ? "Banned" : roleLabel[student.role] || "Student";
  pill.classList.toggle("banned", Boolean(student.is_banned));

  $("idCardAvatar").textContent = initials(student.name);
  $("idCardAvatar").style.background = avatarColor(student.name);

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
    $("profileHeaderName").textContent = name;
    $("verifiedEmailBadge").textContent = data.user.email;
    $("profileAvatar").textContent = initials(name);
    $("profileAvatar").style.background = avatarColor(name);
    $("profileRoleBadge").textContent = (data.role || "student").toUpperCase();

    const regForm = $("registerForm");
    $("regEmailInput").value = data.user.email;
    if (data.student) {
      regForm.querySelector('input[name="roll_no"]').value = data.student.roll_no || "";
      regForm.querySelector('input[name="branch"]').value = data.student.branch || "";
      regForm.querySelector('input[name="phone"]').value = data.student.phone || "";
      regForm.querySelector('input[name="name"]').value = name;
      setGenderSelection(data.student.gender || "");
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
  try {
    const res = await api("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    $("profileHeaderName").textContent = res.student.name;
    $("profileAvatar").textContent = initials(res.student.name);
    msgEl.className = "success-text";
    msgEl.textContent = `Saved. Your ID card is up to date.`;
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

// Renders the same dark card face as the page, at 2x, as a PNG.
$("downloadIdBtn").addEventListener("click", async () => {
  if (!currentStudent) return;
  await document.fonts.ready;
  const s = currentStudent;
  const W = 1012;
  const H = 638;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const SANS = '"Geist", system-ui, sans-serif';
  const MONO = '"Geist Mono", ui-monospace, monospace';
  const ACCENT = "#ffffff";
  const BRAND_DEEP = "#000000";
  const gender = "#ffffff";

  // Card body
  roundRect(ctx, 0, 0, W, H, 44);
  ctx.save();
  ctx.clip();
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#000000");
  bg.addColorStop(0.45, "#111111");
  bg.addColorStop(1, "#2b2b2b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 56;
  ctx.beginPath();
  ctx.arc(W - 40, H + 30, 210, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();

  const P = 48;
  ctx.textBaseline = "alphabetic";

  // Brand mark: volt square with a dumbbell
  roundRect(ctx, P, P, 60, 60, 18);
  ctx.fillStyle = ACCENT;
  ctx.fill();
  ctx.strokeStyle = BRAND_DEEP;
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  const bx = P + 30;
  const by = P + 30;
  [[-13, -11, 11], [-19, -6, 6], [13, -11, 11], [19, -6, 6]].forEach(([dx, y1, y2]) => {
    ctx.beginPath();
    ctx.moveTo(bx + dx, by + y1);
    ctx.lineTo(bx + dx, by + y2);
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.moveTo(bx - 13, by);
  ctx.lineTo(bx + 13, by);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = `600 22px ${SANS}`;
  ctx.letterSpacing = "3px";
  ctx.fillText(fitText(ctx, gymTitle, 520), P + 80, P + 28);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = `400 20px ${SANS}`;
  ctx.fillText("Member ID", P + 80, P + 54);

  // Role pill
  const roleText = (s.is_banned ? "BANNED" : (s.role || "student")).toUpperCase();
  ctx.font = `700 19px ${SANS}`;
  ctx.letterSpacing = "1.5px";
  const rw = ctx.measureText(roleText).width + 40;
  roundRect(ctx, W - P - rw, P + 8, rw, 46, 23);
  ctx.fillStyle = s.is_banned ? "#1a1530" : ACCENT;
  ctx.fill();
  ctx.fillStyle = s.is_banned ? "#ffffff" : BRAND_DEEP;
  ctx.fillText(roleText, W - P - rw + 20, P + 38);
  ctx.letterSpacing = "0px";

  // QR tile
  const qrSize = 196;
  const qx = W - P - qrSize - 32;
  const qy = 190;
  roundRect(ctx, qx, qy, qrSize + 32, qrSize + 32, 26);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  const qrImg = $("idCardQrBox").querySelector("img");
  if (qrImg) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImg, qx + 16, qy + 16, qrSize, qrSize);
  }

  // Avatar + name
  roundRect(ctx, P, 196, 92, 92, 28);
  ctx.fillStyle = avatarColor(s.name);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 32px ${SANS}`;
  ctx.textAlign = "center";
  ctx.fillText(initials(s.name), P + 46, 254);
  ctx.textAlign = "left";

  ctx.font = `600 54px ${SANS}`;
  ctx.letterSpacing = "-1.5px";
  ctx.fillText(fitText(ctx, s.name, qx - P - 30), P, 360);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = `400 26px ${MONO}`;
  ctx.fillText(s.roll_no, P, 400);

  // Dashed divider
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(P, 468);
  ctx.lineTo(W - P, 468);
  ctx.stroke();
  ctx.setLineDash([]);

  // Meta row
  const slots = !latestTiming
    ? []
    : s.gender === "Male"
    ? latestTiming.maleSlots
    : s.gender === "Female"
    ? latestTiming.femaleSlots
    : [];
  const cols = [
    ["BRANCH", s.branch || "IIIT-NR", P],
    ["HOURS", s.gender || "Not chosen", P + 230],
    ["ALLOWED", slots.join("  ·  ") || "–", P + 460],
  ];
  cols.forEach(([k, v, x], i) => {
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = `600 17px ${SANS}`;
    ctx.letterSpacing = "2.5px";
    ctx.fillText(k, x, 520);
    ctx.letterSpacing = "0px";
    let vx = x;
    if (i === 1) {
      ctx.fillStyle = gender;
      ctx.beginPath();
      ctx.arc(x + 7, 556, 7, 0, Math.PI * 2);
      ctx.fill();
      vx = x + 24;
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = `500 ${i === 2 ? 22 : 26}px ${SANS}`;
    ctx.fillText(fitText(ctx, v, i === 2 ? W - P - x : 200), vx, 565);
  });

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
