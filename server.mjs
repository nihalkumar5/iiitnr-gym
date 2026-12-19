import "./lib/boot.mjs";
import crypto from "node:crypto";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { URL, fileURLToPath } from "node:url";
import { buildTablePdf } from "./lib/pdf.mjs";
import {
  detectBranchFromEmail,
  generateQrToken,
  getActiveTimingInfo,
  normalizeRollNo,
  isRollNo,
  closingTimeFor,
  nowLocalIso,
  settingsFromMap,
  cleanTrainingDays,
  computeStreaks,
} from "./lib/util.mjs";
import { gateApi, gateSignIn } from "./lib/gate.mjs";
import { CALLBACK_PAGE, googleStartUrl, verifyGoogleIdToken } from "./lib/google.mjs";
import { isPushSubscription, sendPush, vapidKeys } from "./lib/push.mjs";
import { store } from "./lib/store/index.mjs";
import {
  ALLOWED_DOMAIN,
  getSessionSecret,
  getSessionUser,
  isAllowedCollegeEmail,
  signToken,
  verifyFirebaseIdToken,
  verifyToken,
  parseCookies,
  emailInToken,
} from "./lib/auth.mjs";

const PORT = parseInt(process.env.PORT || "3000", 10);
// Cookies only travel over HTTPS on the live site
const SECURE_COOKIE = process.env.NODE_ENV === "production" ? "; Secure" : "";
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");

async function getSettingsMap() {
  return settingsFromMap(await store.getSettingsRaw());
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".apk": "application/vnd.android.package-archive",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const sseClients = new Set();

// Tell open pages something changed: over SSE locally, through Firestore live.
async function broadcastUpdate(reason = "update") {
  try {
    await store.publishChange(reason);
  } catch (err) {
    console.error("Live update failed:", err.message);
  }
  const payload = `data: ${JSON.stringify({ reason, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

const VALID_ROLES = new Set(["student", "gatekeeper", "admin"]);
// In and out within this many minutes is a double scan, not a workout
const RESCAN_MINUTES = 2;
// What a friend can send. Fixed lines keep pings friendly and spam-free.
const PING_MESSAGES = ["Gym chalein?", "I'm at the gym. Come!", "Leg day today?", "Skipping today? Not allowed.", "On my way!", "Not today"];
// Minutes a ping lasts. Until then the sender waits and the message shows; after
// it both sides are back to normal.
const PING_LASTS = 15;
const firstName = (name) => String(name || "").trim().split(/\s+/)[0];

// Minutes until `mine` (my last ping to them) allows another. Answering is always allowed.
function pingWait(mine, theirs, now) {
  if (!mine || (theirs && theirs.at >= mine.at)) return 0;
  return Math.max(0, PING_LASTS - diffMinutes(mine.at, now));
}

// What the buddy list shows: their last ping to me while it lasts,
// whether I've answered it, and how long until I can ping them again
function pingState(mine, theirs, now) {
  const ago = theirs ? diffMinutes(theirs.at, now) : Infinity;
  return {
    wait: pingWait(mine, theirs, now),
    ping: ago < PING_LASTS ? { message: theirs.message, ago, answered: Boolean(mine && mine.at > theirs.at) } : null,
  };
}

const pushAccepted = (link, by) =>
  pushTo(link.from_id, { kind: "friend", title: `${by.name} is your gym buddy now`, body: "Ping them when you're going.", tag: `buddy-${link.id}`, url: "/#buddies" });

// Notify every device this member turned notifications on for. Returns how many
// it reached. Awaited, because a serverless function stops once it has answered.
async function pushTo(studentId, payload, devices = store.pushSubsOf(studentId)) {
  try {
    const subs = await devices;
    const results = await Promise.all(
      subs.map(async (sub) => {
        const r = await sendPush(sub, payload, {
          secret: getSessionSecret(),
          subject: "https://iiitnr-gym.vercel.app",
          ttl: payload.kind === "ping" ? 2 * 3600 : 3 * 86400, // an old "Gym chalein?" helps nobody
        });
        if (r === "gone") await store.deletePushSub(sub.endpoint, studentId);
        return r;
      })
    );
    return results.filter((r) => r === "ok").length;
  } catch (err) {
    console.error("Push failed:", err.message);
    return 0;
  }
}
const VALID_GOALS = new Set(["muscle", "fat-loss", "strength", "fitness", "active"]);
const VALID_EXPERIENCE = new Set(["beginner", "intermediate", "advanced"]);

// ---- Personal activity (which days a member trained) ----
function dayKey(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function getStudentActivity(student) {
  const visits = await store.visitsForStudent(student.id);

  // One entry per calendar day with total minutes that day
  // A visit still going counts the minutes so far, so "Time in gym" moves while they're in
  const now = nowLocalIso();
  const minutesOf = (v) => (v.exit_time ? v.duration_minutes || 0 : diffMinutes(v.entry_time, now));
  const days = {};
  for (const v of visits) {
    if (v.exit_time && (v.duration_minutes || 0) < RESCAN_MINUTES) continue; // a double scan
    const key = String(v.entry_time).slice(0, 10);
    if (!days[key]) days[key] = { date: key, visits: 0, minutes: 0 };
    days[key].visits += 1;
    days[key].minutes += minutesOf(v);
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const { current: currentStreak, longest: longestStreak } = computeStreaks(
    Object.keys(days), student.training_days, today, dayKey
  );

  // Week starts Monday
  const weekStart = new Date(today);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const monthPrefix = dayKey(today).slice(0, 7);
  const dayList = Object.values(days);
  const thisWeekDays = dayList.filter((d) => d.date >= dayKey(weekStart)).length;
  const thisMonthDays = dayList.filter((d) => d.date.startsWith(monthPrefix)).length;

  const completed = visits.filter((v) => v.duration_minutes != null && v.duration_minutes >= RESCAN_MINUTES);
  const doneMinutes = completed.reduce((sum, v) => sum + (v.duration_minutes || 0), 0);
  const totalMinutes = visits.reduce((sum, v) => sum + minutesOf(v), 0);

  return {
    days: dayList,
    recent: visits.slice(0, 12),
    stats: {
      totalDays: dayList.length,
      totalVisits: visits.length,
      totalMinutes,
      avgMinutes: completed.length ? Math.round(doneMinutes / completed.length) : 0,
      currentStreak,
      longestStreak,
      thisWeekDays,
      thisMonthDays,
      weeklyTarget: student.weekly_target || 3,
      trainingDays: student.training_days || "",
      memberSince: String(student.created_at || "").slice(0, 10),
      lastVisit: visits[0]?.entry_time || null,
      isInside: visits.some((v) => !v.exit_time),
    },
  };
}

async function getAuthContext(req) {
  const settings = await getSettingsMap();
  const user = getSessionUser(req);
  let student = null;
  if (user) {
    student = await store.findStudentForUser(user.sub, user.email);
  }

  let role = "guest";
  if (user) {
    if (
      settings.adminEmails.includes(String(user.email || "").toLowerCase()) ||
      student?.role === "admin"
    ) {
      role = "admin";
    } else if (student?.role === "gatekeeper") {
      role = "gatekeeper";
    } else {
      role = "student";
    }
  }

  const isAdmin = role === "admin";
  const isGatekeeper = isAdmin || role === "gatekeeper";

  return {
    user,
    student,
    role,
    isAdmin,
    isGatekeeper,
    settings,
  };
}

const photoVer = (photo) => (photo ? `${photo.length}${photo.slice(-6).replace(/[^A-Za-z0-9]/g, "")}` : "");
const photoUrl = (s) => (s?.photo ? `/api/students/${s.id}/photo?v=${encodeURIComponent(photoVer(s.photo))}` : "");
async function photoMapFor(rows) {
  const ids = new Set(rows.map((r) => Number(r.student_id)).filter(Boolean));
  if (!ids.size) return new Map();
  const all = await store.listStudents("");
  const map = new Map();
  for (const s of all) {
    if (ids.has(Number(s.id)) && s.photo) map.set(Number(s.id), photoUrl(s));
  }
  return map;
}

// Google says who they are; this says whether they may come in, makes their
// member record the first time, and starts their session.
async function finishSignIn(res, fbUser, settings, gate = "") {
  const listedAdmin = settings.adminEmails.includes(String(fbUser.email).toLowerCase());
  let student = await store.findStudentForUser(fbUser.sub, fbUser.email);

  const detectedBranch = detectBranchFromEmail(fbUser.email);

  if (student) {
    student = await store.updateStudent(student.id, {
      google_sub: fbUser.sub,
      email: fbUser.email,
      name: student.name || fbUser.name,
      branch: student.branch || detectedBranch,
    });
  } else {
    // Auto-register student immediately on first @iiitnr.edu.in login
    const baseRoll = normalizeRollNo(fbUser.email.split("@")[0]).replace(/[^A-Z0-9_-]/g, "");
    let rollNo = baseRoll || `IIITNR${Date.now().toString().slice(-6)}`;
    if (await store.findStudentByRoll(rollNo)) {
      rollNo = `${rollNo}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    }
    const qrToken = generateQrToken(rollNo);
    student = await store.insertStudent({
      roll_no: rollNo,
      name: fbUser.name,
      email: fbUser.email,
      phone: "",
      branch: detectedBranch,
      qr_token: qrToken,
      google_sub: fbUser.sub,
      role: listedAdmin ? "admin" : "student",
    });
    await broadcastUpdate("student-added");
  }

  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Set-Cookie": [sessionCookie(fbUser), gateCookie(gate)] });
  res.end(JSON.stringify({ user: fbUser, student }));
}
// Students need a college account. Admins and gate guards may use any Google account.
async function mayEnter(email, settings) {
  if (isAllowedCollegeEmail(email) || settings.adminEmails.includes(email)) return true;
  return ["gatekeeper", "admin"].includes((await store.findStudentByEmail(email))?.role);
}
// Why a sign-in failed, for the logs. Never the address, only its domain.
const logRefusal = (way, why, email = "") => console.warn(`Sign-in refused (${way}): ${why}${email ? ` [${email.split("@")[1]}]` : ""}`);

const SESSION_SECONDS = 30 * 24 * 3600;
const sessionCookie = ({ sub, email, name, picture }) =>
  `iiitnr_gym_session=${encodeURIComponent(signToken({ sub, email, name, picture }, SESSION_SECONDS))}; Path=/; HttpOnly; SameSite=Lax${SECURE_COOKIE}; Max-Age=${SESSION_SECONDS}`;

// The hostel side of the same sign-in, sealed (lib/gate.mjs). Empty clears it.
const gateCookie = (value) => `gym_gate=${value}; Path=/api/; HttpOnly; SameSite=Lax${SECURE_COOKIE}; Max-Age=${value ? SESSION_SECONDS : 0}`;

function googleClientFor(settings) {
  return (
    process.env.GOOGLE_CLIENT_ID ||
    (settings.firebaseProjectId === "iiitnr-gym-app" ? "344752749340-jt07sa8careh1gs61t4q8eoprsjdmf41.apps.googleusercontent.com" : "")
  );
}
// One nonce per browser, kept a while so two tabs or a retry don't cancel each other
// Google is given its hash, so the value itself can vouch for the token later (Firebase asks for it)
const nonceFor = (n) => (n ? crypto.createHash("sha256").update(n).digest("hex") : "");
function signInNonce(req, res) {
  const had = verifyToken(parseCookies(req).gym_nonce)?.n;
  const n = had || crypto.randomBytes(18).toString("base64url");
  res.setHeader("Set-Cookie", `gym_nonce=${encodeURIComponent(signToken({ n }, 3600))}; Path=/; HttpOnly; SameSite=Lax${SECURE_COOKIE}; Max-Age=3600`);
  return nonceFor(n);
}

// The front desk only needs to know who someone is, so that is all it gets.
const forGuard = (student) => ({ name: student.name, roll_no: student.roll_no, member_type: student.member_type || "student", gender: student.gender || "", photo: photoUrl(student) });
function snapshotForGuard(snap) {
  // gender: so the desk can see a man still inside when women's hours begin
  const row = ({ visit_id, name, roll_no, entry_time, exit_time, gender, photo }) => ({ visit_id, name, roll_no, entry_time, exit_time, gender, photo: photo || "" });
  return {
    gymName: snap.gymName,
    maxCapacity: snap.maxCapacity,
    insideCount: snap.insideCount,
    insideMale: snap.insideMale,
    insideFemale: snap.insideFemale,
    insideStaff: snap.insideStaff,
    todayVisits: snap.todayVisits,
    insideList: snap.insideList.map(row),
    todayList: snap.todayList.map(row),
    timing: snap.timing,
  };
}

async function requireAdmin(req) {
  return (await getAuthContext(req)).isAdmin;
}

async function requireGatekeeper(req) {
  return (await getAuthContext(req)).isGatekeeper;
}

function diffMinutes(startIso, endIso) {
  const s = new Date(startIso.replace(" ", "T")).getTime();
  const e = new Date(endIso.replace(" ", "T")).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return 0;
  return Math.max(0, Math.round((e - s) / 60000));
}

function csvCell(val) {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// Who is inside, by the hours they use, and how many of them are staff
function insideSplit(rows) {
  let insideMale = 0;
  let insideFemale = 0;
  let insideStaff = 0;
  for (const r of rows) {
    if (r.gender === "Male") insideMale += 1;
    else if (r.gender === "Female") insideFemale += 1;
    if (r.member_type === "staff") insideStaff += 1;
  }
  return { insideMale, insideFemale, insideStaff };
}

// Nobody scanned them out: once the opening they came in during has been over
// for a while, check them out at its closing time. Runs on ordinary requests
// (there is no clock on a serverless host), at most once a minute.
const AUTO_GRACE_MIN = 30;
let autoCheckedAt = 0;
async function autoCheckOut() {
  if (Date.now() - autoCheckedAt < 60 * 1000) return 0;
  autoCheckedAt = Date.now();
  const settings = await getSettingsMap();
  const now = nowLocalIso();
  let closed = 0;
  for (const v of await store.insideVisits()) {
    const closeAt = closingTimeFor(v.entry_time, settings);
    if (!closeAt || diffMinutes(closeAt, now) < AUTO_GRACE_MIN) continue;
    const exit = closeAt < v.entry_time ? v.entry_time : closeAt;
    await store.closeVisit(v, exit, diffMinutes(v.entry_time, exit), "AUTO");
    closed += 1;
  }
  if (closed) await broadcastUpdate("auto-exit");
  return closed;
}

async function getStatusSnapshot() {
  const settings = await getSettingsMap();
  const timing = getActiveTimingInfo(settings);
  const [inside, recentVisits, today, totalStudents, bannedCount] = await Promise.all([
    store.insideVisits(),
    store.recentVisits(12),
    store.visitsOnDay(nowLocalIso().slice(0, 10)),
    store.countStudents(),
    store.countBanned(),
  ]);
  const photos = await photoMapFor([...inside, ...recentVisits, ...today]);
  const withPhoto = (v) => photos.get(Number(v.student_id)) || "";
  const insideList = inside.map((v) => ({
    visit_id: v.id,
    entry_time: v.entry_time,
    entry_method: v.entry_method,
    student_id: v.student_id,
    roll_no: v.roll_no,
    name: v.name,
    branch: v.branch,
    gender: v.gender,
    member_type: v.member_type || "student",
    photo: withPhoto(v),
  }));
  const recentWithPhoto = recentVisits.map((v) => ({ ...v, photo: withPhoto(v) }));
  const todayList = today.map(({ id, ...rest }) => ({ visit_id: id, ...rest, photo: withPhoto(rest) }));

  return {
    gymName: settings.gymName,
    maxCapacity: settings.maxCapacity,
    insideCount: insideList.length,
    ...insideSplit(insideList),
    totalStudents,
    bannedCount,
    todayVisits: todayList.length,
    insideList,
    todayList,
    recentVisits: recentWithPhoto,
    timing,
  };
}

async function findStudentByCode(rawCode) {
  const code = String(rawCode || "").trim();
  if (!code) return null;

  // Exact QR token first
  const byToken = await store.findStudentByToken(code);
  if (byToken) return byToken;

  // A QR payload (IIITNR-GYM:ROLL:HEX) only counts if it is that member's current token
  if (code.startsWith("IIITNR-GYM:")) return null;

  return store.findStudentByRoll(normalizeRollNo(code));
}

// How a page should hear about changes: SSE here, a Firestore listener live
function liveConfig(settings) {
  if (store.kind !== "firestore") return { mode: "sse" };
  if (!settings.firebaseApiKey || !settings.firebaseProjectId) return { mode: "poll" };
  return {
    mode: "firestore",
    firebaseConfig: {
      apiKey: settings.firebaseApiKey,
      authDomain: settings.firebaseAuthDomain,
      projectId: settings.firebaseProjectId,
    },
  };
}

function visitFilters(url) {
  return {
    q: (url.searchParams.get("q") || "").trim(),
    status: (url.searchParams.get("status") || "all").toLowerCase(),
    date: (url.searchParams.get("date") || "").trim(),
  };
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method;

  // ---------------- FIREBASE GOOGLE AUTH ----------------
  if (pathname === "/api/gate" || pathname.startsWith("/api/gate/")) {
    const ctx = await getAuthContext(req);
    if (!ctx.user) return sendJson(res, 401, { error: "Sign in first" });
    const body = method === "POST" ? await readJsonBody(req) : {};
    const out = await gateApi(method, pathname.slice("/api/gate".length) || "/", parseCookies(req).gym_gate, String(ctx.user.email).toLowerCase(), body || {});
    if (out.cookie) res.setHeader("Set-Cookie", gateCookie(out.cookie));
    return sendJson(res, out.status, out.body);
  }

  if (pathname === "/api/auth/me" && method === "GET") {
    const ctx = await getAuthContext(req);
    // Someone who uses the app stays signed in: the month starts over every day they do
    if (ctx.user && ctx.user.exp < Date.now() / 1000 + SESSION_SECONDS - 86400) res.setHeader("Set-Cookie", sessionCookie(ctx.user));
    const { settings } = ctx;
    // Same-screen sign-in needs <site>/__/auth/handler added to the Google
    // project's OAuth redirect URIs. Until that's done, AUTH_SAME_SCREEN stays
    // off and sign-in uses Google's pop-up, which needs nothing extra.
    const sameScreen = process.env.AUTH_SAME_SCREEN === "1";
    const firebaseConfig =
      settings.firebaseApiKey &&
      settings.firebaseAuthDomain &&
      settings.firebaseProjectId
        ? {
            apiKey: settings.firebaseApiKey,
            // Same screen: this site itself, whose /__/auth/* is passed through to Firebase
            authDomain: sameScreen
              ? String(req.headers["x-forwarded-host"] || req.headers.host || settings.firebaseAuthDomain).split(",")[0].trim()
              : settings.firebaseAuthDomain,
            projectId: settings.firebaseProjectId,
          }
        : null;

    const googleClientId = googleClientFor(settings);

    return sendJson(res, 200, {
      user: ctx.user || null,
      student: ctx.student,
      role: ctx.role,
      isAdmin: ctx.isAdmin,
      isGatekeeper: ctx.isGatekeeper,
      adminEmails: ctx.isAdmin ? settings.adminEmails : undefined,
      firebaseConfigured: Boolean(firebaseConfig),
      sameScreen,
      firebaseConfig,
      googleClientId,
      // On only once this site is listed in the client's "Authorized JavaScript origins"
      googlePopup: Boolean(googleClientId) && process.env.GOOGLE_POPUP === "1",
      allowedDomain: ALLOWED_DOMAIN,
    });
  }

  if (pathname === "/api/auth/firebase" && method === "POST") {
    const settings = await getSettingsMap();
    if (!settings.firebaseProjectId) {
      return sendJson(res, 400, {
        error: "Firebase is not configured yet. Add Firebase config in Admin Settings or .env.",
      });
    }
    const body = await readJsonBody(req);
    if (!body.idToken) {
      return sendJson(res, 400, { error: "Missing Firebase idToken" });
    }
    try {
      // Someone an admin has made staff may use a personal Google account. The email
      // read here is only a hint; the token itself is fully checked right after.
      const hint = emailInToken(body.idToken);
      const known = hint ? await store.findStudentByEmail(hint) : null;
      const staffEmails = ["gatekeeper", "admin"].includes(known?.role) ? [hint] : [];
      const fbUser = await verifyFirebaseIdToken(
        body.idToken,
        settings.firebaseProjectId,
        [...settings.adminEmails, ...staffEmails]
      );
      return await finishSignIn(res, fbUser, settings);
    } catch (err) {
      logRefusal("firebase", err.message);
      return sendJson(res, 403, { error: err.message || "Firebase auth failed" });
    }
  }

  // ---- Google, directly ----
  // Same tab: off to Google, back at /__/auth/handler
  if (pathname === "/api/auth/google/start" && method === "GET") {
    const clientId = googleClientFor(await getSettingsMap());
    if (!clientId) return sendJson(res, 400, { error: "Google sign-in isn't set up here" });
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    const nonce = signInNonce(req, res);
    res.writeHead(302, {
      Location: googleStartUrl({ clientId, nonce, redirectUri: `https://${host}/__/auth/handler`, hd: url.searchParams.has("staff") ? "" : ALLOWED_DOMAIN }),
      "Cache-Control": "no-store",
    });
    return res.end();
  }
  // Same screen: what the browser's account sheet has to sign
  if (pathname === "/api/auth/google/nonce" && method === "GET") return sendJson(res, 200, { nonce: signInNonce(req, res) });
  if (pathname === "/api/auth/google" && method === "POST") {
    const settings = await getSettingsMap();
    const body = await readJsonBody(req);
    const way = body.way === "screen" ? "screen" : "tab";
    const nonce = verifyToken(parseCookies(req).gym_nonce)?.n;
    let who;
    try {
      who = await verifyGoogleIdToken(body.idToken, { clientId: googleClientFor(settings), nonce: nonceFor(nonce) });
    } catch (err) {
      logRefusal(way, err.message);
      return sendJson(res, 403, { error: err.message });
    }
    if (!(await mayEnter(who.email, settings))) {
      logRefusal(way, "not a college account", who.email);
      return sendJson(res, 403, { error: `${who.email} isn't a college account. Choose your @${ALLOWED_DOMAIN} one.`, wrongAccount: true });
    }
    return finishSignIn(res, who, settings, await gateSignIn(body.idToken, nonce, who.email));
  }

  if (pathname === "/api/auth/logout" && method === "POST") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": [`iiitnr_gym_session=; Path=/; HttpOnly; SameSite=Lax${SECURE_COOKIE}; Max-Age=0`, gateCookie("")],
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === "/api/auth/profile" && method === "PATCH") {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { error: "Please login first" });
    }
    const student = await store.findStudentForUser(sessionUser.sub, sessionUser.email);
    if (!student) {
      return sendJson(res, 404, { error: "Student profile not found" });
    }
    const body = await readJsonBody(req);
    const newRoll = body.roll_no ? normalizeRollNo(body.roll_no) : student.roll_no;
    const newName = body.name ? String(body.name).trim() : student.name;
    const newBranch =
      body.branch !== undefined ? String(body.branch).trim().toUpperCase() : student.branch;
    const newPhone =
      body.phone !== undefined ? String(body.phone).trim() : student.phone;
    const newGender =
      body.gender !== undefined
        ? ["Male", "Female"].includes(String(body.gender))
          ? String(body.gender)
          : ""
        : student.gender || "";

    const newGoal =
      body.goal !== undefined && VALID_GOALS.has(String(body.goal))
        ? String(body.goal)
        : student.goal || "";
    const newExperience =
      body.experience !== undefined && VALID_EXPERIENCE.has(String(body.experience))
        ? String(body.experience)
        : student.experience || "";
    const targetNum = parseInt(body.weekly_target, 10);
    const newDays =
      body.training_days !== undefined ? cleanTrainingDays(body.training_days) : student.training_days || "";
    const newTarget = newDays
      ? newDays.split(",").length // the plan sets the weekly goal
      : targetNum >= 1 && targetNum <= 7 ? targetNum : student.weekly_target || 3;
    const newType =
      body.member_type !== undefined
        ? body.member_type === "staff" ? "staff" : "student"
        : student.member_type || "student";
    let newPhoto = student.photo || "";
    if (body.photo !== undefined) {
      const photo = String(body.photo || "");
      // A small picture the page has already cropped and shrunk; nothing else
      if (photo && !/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(photo)) {
        return sendJson(res, 400, { error: "That picture didn't work. Try a JPG or PNG." });
      }
      if (photo.length > 200 * 1024) {
        return sendJson(res, 400, { error: "That picture is too big. Try a smaller one." });
      }
      newPhoto = photo;
    }
    const onboardedAt =
      body.complete_onboarding && !student.onboarded_at
        ? nowLocalIso()
        : student.onboarded_at || "";

    if (!newName) {
      return sendJson(res, 400, { error: "Please enter your name" });
    }
    if (!newRoll) {
      return sendJson(res, 400, { error: "Please enter your roll number" });
    }
    // Students type the 9 digits on their college ID; staff keep the code made for them
    if (newType === "student" && body.roll_no !== undefined && !isRollNo(newRoll)) {
      return sendJson(res, 400, { error: "Roll number is 9 digits, like 263200113" });
    }
    if (body.complete_onboarding && !newGender) {
      return sendJson(res, 400, { error: "Please choose your gym hours" });
    }

    if (newRoll !== student.roll_no) {
      const dup = await store.findStudentByRoll(newRoll);
      if (dup && dup.id !== student.id) {
        return sendJson(res, 409, { error: "This roll number is already registered" });
      }
    }

    const updated = await store.updateStudent(student.id, {
      roll_no: newRoll,
      name: newName,
      branch: newBranch,
      phone: newPhone,
      gender: newGender,
      goal: newGoal,
      experience: newExperience,
      weekly_target: newTarget,
      training_days: newDays,
      onboarded_at: onboardedAt,
      member_type: newType,
      photo: newPhoto,
    });
    await broadcastUpdate("student-updated");
    return sendJson(res, 200, { student: updated });
  }

  // Signed-in member's own training days. Admins may look up anyone by ?roll=
  if (pathname === "/api/me/activity" && method === "GET") {
    const ctx = await getAuthContext(req);
    let student = ctx.student;
    const roll = normalizeRollNo(url.searchParams.get("roll"));
    if (roll && ctx.isAdmin) {
      student = await store.findStudentByRoll(roll);
    }
    if (!student) {
      return sendJson(res, ctx.user || ctx.isAdmin ? 404 : 401, {
        error: ctx.user || ctx.isAdmin ? "No member found" : "Please sign in first",
      });
    }
    return sendJson(res, 200, {
      student: {
        name: student.name,
        roll_no: student.roll_no,
        goal: student.goal,
        experience: student.experience,
        gender: student.gender,
      },
      ...(await getStudentActivity(student)),
    });
  }

  if (pathname === "/api/events" && method === "GET") {
    if (store.kind === "firestore") {
      return sendJson(res, 410, { error: "Live updates come from Firestore on this server" });
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write(`data: ${JSON.stringify({ reason: "connected", ts: Date.now() })}\n\n`);
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }

  if (pathname === "/api/status" && method === "GET") {
    await autoCheckOut();
    const ctx = await getAuthContext(req);
    const live = liveConfig(ctx.settings);
    if (!ctx.isGatekeeper) {
      // Visitors only need the head count: skip the heavier lists
      const inside = await store.insideVisits();
      return sendJson(res, 200, {
        gymName: ctx.settings.gymName,
        maxCapacity: ctx.settings.maxCapacity,
        insideCount: inside.length,
        ...insideSplit(inside),
        timing: getActiveTimingInfo(ctx.settings),
        role: ctx.role,
        live,
        announcement: ctx.settings.announcement,
      });
    }
    const snap = await getStatusSnapshot();
    if (!ctx.isAdmin) {
      return sendJson(res, 200, { ...snapshotForGuard(snap), role: ctx.role, live, announcement: ctx.settings.announcement });
    }
    return sendJson(res, 200, { ...snap, role: ctx.role, live, announcement: ctx.settings.announcement });
  }

  if (pathname === "/api/scan" && method === "POST") {
    const ctx = await getAuthContext(req);
    if (!ctx.isGatekeeper) {
      return sendJson(res, 403, { error: "Only gate guards and admins can do this" });
    }
    const seen = (st) => (ctx.isAdmin ? st : forGuard(st));
    const board = async () => {
      const snap = await getStatusSnapshot();
      return ctx.isAdmin ? snap : snapshotForGuard(snap);
    };
    const body = await readJsonBody(req);
    const rawCode = String(body.code || "").trim();
    const scanMethod = body.method === "MANUAL" ? "MANUAL" : "QR";

    if (!rawCode) {
      return sendJson(res, 400, { error: "QR code or Roll No is required" });
    }

    const student = await findStudentByCode(rawCode);
    if (!student) {
      return sendJson(res, 404, {
        error: "No member with this code. Ask them to sign up first.",
        code: rawCode,
      });
    }

    if (student.is_banned) {
      return sendJson(res, 403, {
        error: "This member is banned from the gym.",
        ...(ctx.isAdmin ? { banReason: student.ban_reason || "" } : {}),
        student: seen(student),
      });
    }

    if (student.role === "gatekeeper") {
      return sendJson(res, 403, { error: "This is a front-desk account. It has no gym pass.", student: seen(student) });
    }

    const openVisit = await store.openVisitFor(student.id);

    const now = nowLocalIso();

    if (openVisit) {
      const duration = diffMinutes(openVisit.entry_time, now);
      // Scanned in moments ago: most likely the same pass shown twice. Ask the
      // desk before turning it into a check-out.
      if (duration < RESCAN_MINUTES && !body.confirmExit) {
        return sendJson(res, 409, {
          error: `${student.name.split(/\s+/)[0]} came in just now. Check them out already?`,
          code: rawCode,
          rescan: true,
          student: seen(student),
        });
      }
      const updatedVisit = await store.closeVisit(openVisit, now, duration, scanMethod);

      await broadcastUpdate("exit");
      return sendJson(res, 200, {
        action: "EXIT",
        message: `Goodbye ${student.name}! Exit marked.`,
        student: seen(student),
        visit: updatedVisit,
        snapshot: await board(),
      });
    } else {
      const settings = await getSettingsMap();
      const timing = getActiveTimingInfo(settings);
      const override = Boolean(body.override);

      // Women's hours are for women only, and no one at the gate can override that.
      // Women may also come during the men's hours.
      if (timing.enforceGenderTiming && timing.activeSession === "Female" && student.gender === "Male") {
        return sendJson(res, 403, {
          error: "It's women's hours right now. Men can't come in.",
          student: seen(student),
          canOverride: false,
          code: rawCode,
          timing,
        });
      }

      if (timing.enforceGenderTiming && !override) {
        if (!student.gender) {
          return sendJson(res, 400, {
            error: "Their gym hours aren't set yet. An admin can set Male or Female in Members.",
            student: { name: student.name, roll_no: student.roll_no },
            canOverride: true,
            code: rawCode,
            timing,
          });
        }
        if (timing.activeSession === "Closed") {
          return sendJson(res, 403, {
            error: "The gym is closed right now.",
            student: { name: student.name, roll_no: student.roll_no },
            canOverride: true,
            code: rawCode,
            timing,
          });
        }
      }

      const { maxCapacity } = settings;
      const insideCount = await store.countInside();
      const createdVisit = await store.insertVisit(student, now, scanMethod);

      const capacityWarning = maxCapacity > 0 && insideCount + 1 > maxCapacity;
      await broadcastUpdate("entry");
      return sendJson(res, 200, {
        action: "ENTRY",
        message: `Welcome ${student.name}! Entry marked.`,
        capacityWarning,
        student: seen(student),
        visit: createdVisit,
        snapshot: await board(),
      });
    }
  }

  // End of the day: the desk checks out everyone still inside in one go
  if (pathname === "/api/visits/close-all" && method === "POST") {
    if (!(await requireGatekeeper(req))) {
      return sendJson(res, 403, { error: "Only gate guards and admins can do this" });
    }
    const now = nowLocalIso();
    const open = await store.insideVisits();
    for (const v of open) await store.closeVisit(v, now, diffMinutes(v.entry_time, now), "CLOSE");
    if (open.length) await broadcastUpdate("force-exit");
    return sendJson(res, 200, { closed: open.length });
  }

  const forceExitMatch = pathname.match(/^\/api\/visits\/(\d+)\/force-exit$/);
  if (forceExitMatch && method === "POST") {
    if (!(await requireGatekeeper(req))) {
      return sendJson(res, 403, { error: "Only gate guards and admins can do this" });
    }
    const visitId = Number(forceExitMatch[1]);
    const visit = await store.getVisit(visitId);
    if (!visit || visit.exit_time) {
      return sendJson(res, 404, { error: "Active visit not found" });
    }
    const now = nowLocalIso();
    const duration = diffMinutes(visit.entry_time, now);
    await store.closeVisit(visit, now, duration, "ADMIN");
    await broadcastUpdate("force-exit");
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/visits" && method === "GET") {
    if (!(await requireAdmin(req))) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const limit = Math.min(
      500,
      Math.max(1, parseInt(url.searchParams.get("limit") || "150", 10) || 150)
    );
    const rawRows = await store.queryVisits({ ...visitFilters(url), limit });
    const photos = await photoMapFor(rawRows);
    const rows = rawRows.map(
      ({ id, student_id, entry_time, exit_time, duration_minutes, entry_method, exit_method, roll_no, name, branch }) => ({
        id, entry_time, exit_time, duration_minutes, entry_method, exit_method, roll_no, name, branch,
        photo: photos.get(Number(student_id)) || "",
      })
    );
    return sendJson(res, 200, { visits: rows });
  }

  // Same filters as the CSV export, as a printable PDF report
  if (pathname === "/api/visits/export.pdf" && method === "GET") {
    if (!(await requireAdmin(req))) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const rows = (await store.queryVisits(visitFilters(url))).sort((a, b) =>
      String(b.entry_time).localeCompare(String(a.entry_time))
    );

    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const day = (iso) => {
      const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "";
    };
    const time = (iso) => {
      const m = String(iso || "").match(/[ T](\d{2}):(\d{2})/);
      if (!m) return "-";
      const h = Number(m[1]);
      return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
    };
    const dur = (min) => (min == null ? "-" : min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min} min`);

    const q = (url.searchParams.get("q") || "").trim();
    const status = (url.searchParams.get("status") || "all").toLowerCase();
    const date = (url.searchParams.get("date") || "").trim();
    const filters = [
      date ? day(date) : "All dates",
      status === "inside" ? "Inside now" : status === "completed" ? "Completed visits" : "All visits",
      q ? `Search "${q}"` : "",
    ].filter(Boolean);

    const settings = await getSettingsMap();
    const now = nowLocalIso();
    const totalMin = rows.reduce((a, r) => a + (r.duration_minutes || 0), 0);
    const members = new Set(rows.map((r) => r.roll_no)).size;

    const pdf = buildTablePdf({
      title: `${settings.gymName} - Visit history`,
      subtitle: `${filters.join("  \u00b7  ")}    |    Generated ${day(now)}, ${time(now)}`,
      summary: [
        `${rows.length} visits`,
        `${members} members`,
        `${dur(totalMin)} total`,
      ],
      columns: [
        { label: "#", width: 30 },
        { label: "Member", width: 150 },
        { label: "Roll no", width: 100 },
        { label: "Branch", width: 58 },
        { label: "Date", width: 82 },
        { label: "In", width: 66 },
        { label: "Out", width: 66 },
        { label: "Duration", width: 70, align: "right" },
        { label: "Method", width: 76 },
        { label: "Status", width: 62 },
      ],
      rows: rows.map((r, i) => [
        String(i + 1),
        { text: r.name, bold: true },
        r.roll_no,
        r.branch || "-",
        day(r.entry_time),
        time(r.entry_time),
        r.exit_time ? time(r.exit_time) : "-",
        dur(r.duration_minutes),
        [r.entry_method, r.exit_method].filter(Boolean).map((m) => (m === "QR" ? "QR" : m[0] + m.slice(1).toLowerCase())).join(" / "),
        r.exit_time ? "Done" : { text: "Inside", color: [0.071, 0.471, 0.29], bold: true },
      ]),
    });

    const stamp = date || now.slice(0, 10);
    res.writeHead(200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="iiitnr-gym-visits-${stamp}.pdf"`,
      "Content-Length": pdf.length,
      "Cache-Control": "no-store",
    });
    res.end(pdf);
    return;
  }

  if (pathname === "/api/visits/export" && method === "GET") {
    if (!(await requireAdmin(req))) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const rows = await store.queryVisits(visitFilters(url));

    const header = [
      "Visit ID",
      "Roll No",
      "Name",
      "Branch",
      "Entry Time",
      "Exit Time",
      "Duration (min)",
      "Entry Method",
      "Exit Method",
      "Status",
    ].join(",");

    const lines = rows.map((r) =>
      [
        r.id,
        r.roll_no,
        r.name,
        r.branch,
        r.entry_time,
        r.exit_time || "",
        r.duration_minutes ?? "",
        r.entry_method,
        r.exit_method || "",
        r.exit_time ? "Completed" : "Inside",
      ]
        .map(csvCell)
        .join(",")
    );

    const csv = [header, ...lines].join("\r\n");
    const today = nowLocalIso().slice(0, 10);
    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="iiitnr-gym-logs-${today}.csv"`,
      "Cache-Control": "no-store",
    });
    res.end(csv);
    return;
  }

  if (pathname === "/api/students/pass" && method === "GET") {
    const roll = normalizeRollNo(url.searchParams.get("roll"));
    if (!roll) return sendJson(res, 400, { error: "Roll No is required" });
    // A pass is as good as a key: only its owner or an admin may open it
    const ctx = await getAuthContext(req);
    if (!ctx.isAdmin && ctx.student?.roll_no !== roll) {
      return sendJson(res, 403, { error: "Sign in to see your own pass" });
    }
    const student = await store.findStudentByRoll(roll);
    if (!student) {
      return sendJson(res, 404, { error: "No student found with this Roll No" });
    }
    const open = await store.openVisitFor(student.id);
    const openVisit = open ? { id: open.id, entry_time: open.entry_time } : null;
    return sendJson(res, 200, { student, isInside: Boolean(openVisit), openVisit });
  }

  if (pathname === "/api/students" && method === "GET") {
    if (!(await requireAdmin(req))) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const rows = await store.listStudents((url.searchParams.get("q") || "").trim());
    // Show the role that actually applies: an email on the admin list is an admin
    // whatever the row says. `locked` tells the page why it can't be changed here.
    const me = await getAuthContext(req);
    const students = rows.map((row) => {
      const listed = me.settings.adminEmails.includes(String(row.email || "").toLowerCase());
      const locked = row.id === me.student?.id ? "self" : listed ? "listed" : "";
      const { photo, ...rest } = row;
      // photo_v changes when the picture does, so the browser fetches the new one
      const photo_v = photoVer(photo);
      return { ...rest, has_photo: Boolean(photo), photo_v, member_type: row.member_type || "student", role: listed ? "admin" : row.role || "student", locked };
    });
    return sendJson(res, 200, { students });
  }

  if (pathname === "/api/students" && method === "POST") {
    if (!(await requireAdmin(req))) {
      return sendJson(res, 403, { error: "Only admins can add members" });
    }
    const body = await readJsonBody(req);
    const role = VALID_ROLES.has(String(body.role || "").toLowerCase()) ? String(body.role).toLowerCase() : "student";
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    // Staff have no pass or roll number; the record just needs a unique code
    const rollNo = normalizeRollNo(body.roll_no) || (role === "student" ? "" : `STAFF-${Date.now().toString(36).toUpperCase()}`);
    const phone = String(body.phone || "").trim();
    const branch = (
      String(body.branch || "").trim() || detectBranchFromEmail(email)
    ).toUpperCase();
    const gender = ["Male", "Female"].includes(String(body.gender || ""))
      ? String(body.gender)
      : "";

    if (!rollNo || !name) {
      return sendJson(res, 400, { error: role === "student" ? "Name and roll number are required" : "Name is required" });
    }
    if (role === "student" && !isRollNo(rollNo)) {
      return sendJson(res, 400, { error: "Roll number is 9 digits, like 263200113" });
    }

    // The college email is how a member added here is matched to their
    // Google sign-in later; without it, signing in would create a duplicate.
    if (!email) {
      return sendJson(res, 400, {
        error: `College email is required, so they can sign in with Google later`,
      });
    }
    // Students use the college account; a guard may only have a personal one
    if (role === "student" && !isAllowedCollegeEmail(email)) {
      return sendJson(res, 400, { error: `Students need an @${ALLOWED_DOMAIN} email` });
    }

    const existing = await store.findStudentByRoll(rollNo);
    if (existing) {
      return sendJson(res, 409, {
        error: "Student with this Roll No already exists",
      });
    }
    const emailTaken = await store.findStudentByEmail(email);
    if (emailTaken && role !== "student") {
      // Same rules as changing a role in the list: not your own, not a listed admin
      const me = await getAuthContext(req);
      const current = emailTaken.role || "student";
      if (me.student?.id === emailTaken.id && role !== current) {
        return sendJson(res, 400, { error: "That's your own email. Ask another admin to change your role." });
      }
      if (role !== "admin" && me.settings.adminEmails.includes(email)) {
        return sendJson(res, 400, { error: "This email is on the admin list, so it's always an admin. Take it off the list in Settings, or in the server's ADMIN_EMAILS." });
      }
      const updated = await store.updateStudent(emailTaken.id, { role });
      await broadcastUpdate("student-updated");
      return sendJson(res, 200, { student: updated, existed: true });
    }
    if (emailTaken) {
      return sendJson(res, 409, {
        error: `This email already belongs to ${emailTaken.roll_no}`,
      });
    }

    const qrToken = generateQrToken(rollNo);
    const created = await store.insertStudent({
      roll_no: rollNo,
      name,
      email,
      phone,
      branch,
      gender,
      qr_token: qrToken,
      google_sub: "",
      role,
    });

    await broadcastUpdate("student-added");
    return sendJson(res, 201, { student: created });
  }

  // ---------------- NOTIFICATIONS ----------------
  // A device turns push on (POST) or off (DELETE). The key is public by design.
  if (pathname === "/api/push") {
    const { student: me } = await getAuthContext(req);
    if (!me) return sendJson(res, 401, { error: "Sign in first" });
    if (method === "GET") return sendJson(res, 200, { key: vapidKeys(getSessionSecret()).publicKey });
    const body = await readJsonBody(req);
    if (method === "POST") {
      const sub = { endpoint: String(body.endpoint || ""), p256dh: String(body.keys?.p256dh || ""), auth: String(body.keys?.auth || "") };
      if (!isPushSubscription(sub)) return sendJson(res, 400, { error: "This browser's notifications aren't supported" });
      await store.savePushSub(me.id, sub, nowLocalIso());
      return sendJson(res, 200, { ok: true });
    }
    if (method === "DELETE") {
      await store.deletePushSub(String(body.endpoint || ""), me.id);
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 405, { error: "Not allowed" });
  }

  // ---------------- GYM BUDDIES ----------------
  // Friends see whether each other is in the gym, and can send a "Gym chalein?" ping.
  if (pathname.startsWith("/api/friends") || pathname === "/api/pings") {
    const ctx = await getAuthContext(req);
    const me = ctx.student;
    if (!me) return sendJson(res, 401, { error: "Sign in first" });

    if (pathname === "/api/friends" && method === "GET") {
      const [links, visits] = await Promise.all([store.friendLinksOf(me.id), store.insideVisits()]);
      const inside = new Set(visits.map((v) => Number(v.student_id)));
      const now = nowLocalIso();
      const others = await Promise.all(links.map((l) => store.getStudent(Number(l.from_id) === Number(me.id) ? l.to_id : l.from_id)));
      const people = [];
      links.forEach((link, i) => {
        const other = others[i];
        if (!other) return;
        const status = link.status === "accepted" ? "friend" : Number(link.from_id) === Number(me.id) ? "outgoing" : "incoming";
        people.push({
          link_id: link.id,
          status,
          name: other.name,
          photo: other.photo || "",
          member_type: other.member_type || "student",
          // only friends learn whether you're in the gym
          inside: status === "friend" ? inside.has(Number(other.id)) : undefined,
          id: other.id,
          ...(status === "friend" ? pingState(link.pings?.[me.id], link.pings?.[other.id], now) : {}),
        });
      });
      const order = { incoming: 0, friend: 1, outgoing: 2 };
      people.sort((a, b) => order[a.status] - order[b.status] || Number(b.inside || 0) - Number(a.inside || 0) || a.name.localeCompare(b.name));
      return sendJson(res, 200, { friends: people });
    }

    if (pathname === "/api/friends" && method === "POST") {
      const body = await readJsonBody(req);
      const roll = normalizeRollNo(body.roll_no);
      if (!isRollNo(roll)) return sendJson(res, 400, { error: "Roll number is 9 digits, like 263200113" });
      const other = await store.findStudentByRoll(roll);
      if (!other || (other.role || "student") === "gatekeeper") {
        return sendJson(res, 404, { error: "No one with that roll number uses the app yet" });
      }
      if (Number(other.id) === Number(me.id)) return sendJson(res, 400, { error: "That's you!" });
      const existing = await store.friendLinkBetween(me.id, other.id);
      if (existing?.status === "accepted") return sendJson(res, 409, { error: `${other.name} is already your friend` });
      if (existing && Number(existing.from_id) === Number(me.id)) return sendJson(res, 409, { error: "Request already sent" });
      if (existing) {
        // They asked first: asking back means yes
        await store.acceptFriendLink(existing.id);
        await Promise.all([broadcastUpdate("friends"), pushAccepted(existing, me)]);
        return sendJson(res, 200, { ok: true, accepted: true, name: other.name });
      }
      const link = await store.addFriendLink(me.id, other.id);
      await Promise.all([
        broadcastUpdate("friends"),
        pushTo(other.id, { kind: "friend", title: `${me.name} wants to be gym buddies`, body: "Tap to accept.", tag: `friend-${link.id}`, url: "/#buddies" }),
      ]);
      return sendJson(res, 201, { ok: true, name: other.name });
    }

    const linkMatch = pathname !== "/api/friends/ping" && pathname.match(/^\/api\/friends\/([\w-]+)(\/accept)?$/);
    if (linkMatch) {
      const link = await store.getFriendLink(linkMatch[1]);
      const mine = link && [Number(link.from_id), Number(link.to_id)].includes(Number(me.id));
      if (!mine) return sendJson(res, 404, { error: "Request not found" });
      if (linkMatch[2] && method === "POST") {
        if (Number(link.to_id) !== Number(me.id)) return sendJson(res, 403, { error: "Only they can accept it" });
        if (link.status === "accepted") return sendJson(res, 200, { ok: true });
        await store.acceptFriendLink(link.id);
        await Promise.all([broadcastUpdate("friends"), pushAccepted(link, me)]);
        return sendJson(res, 200, { ok: true });
      }
      if (!linkMatch[2] && method === "DELETE") {
        await store.deleteFriendLink(link.id);
        await broadcastUpdate("friends");
        return sendJson(res, 200, { ok: true });
      }
    }

    if (pathname === "/api/friends/ping" && method === "POST") {
      const body = await readJsonBody(req);
      const toId = Number(body.to);
      // Everything that doesn't wait for something else goes at the same time
      const devices = store.pushSubsOf(toId);
      devices.catch(() => {}); // pushTo reports it
      const [to, link, last, lastBack] = await Promise.all([
        store.getStudent(toId),
        store.friendLinkBetween(me.id, toId),
        store.lastPing(me.id, toId),
        store.lastPing(toId, me.id),
      ]);
      if (!to || !link || link.status !== "accepted") return sendJson(res, 403, { error: "You can only ping your friends" });
      const at = (p) => p && { message: p.message, at: p.created_at };
      const now = nowLocalIso();
      const wait = pingWait(at(last), at(lastBack), now);
      if (wait > 0) return sendJson(res, 429, { error: `You just pinged ${firstName(to.name)}. Try again in ${wait} min.` });
      const message = PING_MESSAGES.includes(body.message) ? body.message : PING_MESSAGES[0];
      const { id, saved } = store.addPing(me.id, to.id, message, now);
      const [, reached] = await Promise.all([
        saved.then(() => broadcastUpdate("ping")), // open pages read it back, so it has to be saved first
        pushTo(to.id, { kind: "ping", title: `${firstName(me.name)}: ${message}`, body: "From your gym buddy", tag: `ping-${id}`, url: "/#buddies", from: Number(me.id) }, devices),
      ]);
      return sendJson(res, 200, { ok: true, devices: reached });
    }

    if (pathname === "/api/pings" && method === "GET") {
      const pings = await store.takeUnseenPings(me.id);
      const senders = await Promise.all(pings.map((p) => store.getStudent(p.from_id)));
      const out = [];
      pings.forEach((p, i) => {
        const from = senders[i];
        if (from) out.push({ id: String(p.id), from: from.name, photo: from.photo || "", message: p.message, at: p.created_at });
      });
      return sendJson(res, 200, { pings: out });
    }
    return sendJson(res, 404, { error: "Not found" });
  }

  // A notice for everyone ("Gym closed tomorrow"): post, replace or take down
  if (pathname === "/api/announcement" && method === "PUT") {
    if (!(await requireAdmin(req))) return sendJson(res, 403, { error: "Only admins can post notices" });
    const body = await readJsonBody(req);
    const text = String(body.text || "").trim().replace(/\s+/g, " ");
    if (text.length > 240) return sendJson(res, 400, { error: "Keep it under 240 characters" });
    const notice = text ? { id: Date.now().toString(36), text, at: nowLocalIso() } : null;
    await store.setSettings({ announcement: notice ? JSON.stringify(notice) : "" });
    await broadcastUpdate("announcement");
    return sendJson(res, 200, { announcement: notice });
  }

  // How the gym did this week or month, next to the one before
  if (pathname === "/api/insights" && method === "GET") {
    if (!(await requireAdmin(req))) return sendJson(res, 403, { error: "Admin access required" });
    const range = url.searchParams.get("range") === "month" ? "month" : "week";
    const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let start;
    let prevStart;
    if (range === "week") {
      start = new Date(today);
      start.setDate(today.getDate() - ((today.getDay() + 6) % 7)); // Monday
      prevStart = new Date(start);
      prevStart.setDate(start.getDate() - 7);
    } else {
      start = new Date(today.getFullYear(), today.getMonth(), 1);
      prevStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    }
    const end = new Date(today);
    end.setDate(today.getDate() + 1);
    // the earlier period, cut at the same point (so a half-done week is fair)
    const prevEnd = new Date(prevStart);
    prevEnd.setDate(prevStart.getDate() + Math.round((end - start) / 86400000));
    const real = (v) => !(v.exit_time && (v.duration_minutes || 0) < RESCAN_MINUTES);
    const [now, before, students] = await Promise.all([
      store.visitsBetween(day(start), day(end)),
      store.visitsBetween(day(prevStart), day(prevEnd)),
      store.listStudents(""),
    ]);
    const cur = now.filter(real);
    const prev = before.filter(real);
    const people = (list) => new Set(list.map((v) => Number(v.student_id))).size;
    const timed = cur.filter((v) => v.exit_time && v.exit_method !== "AUTO");
    const byWeekday = [0, 0, 0, 0, 0, 0, 0];
    const byHour = {};
    const perMember = new Map();
    let men = 0;
    let women = 0;
    for (const v of cur) {
      const d = new Date(String(v.entry_time).replace(" ", "T"));
      byWeekday[(d.getDay() + 6) % 7] += 1;
      byHour[d.getHours()] = (byHour[d.getHours()] || 0) + 1;
      if (v.gender === "Male") men += 1;
      else if (v.gender === "Female") women += 1;
      const key = Number(v.student_id);
      const m = perMember.get(key) || { id: key, name: v.name, days: new Set() };
      m.days.add(String(v.entry_time).slice(0, 10));
      perMember.set(key, m);
    }
    const regulars = [...perMember.values()]
      .map((m) => ({ id: m.id, name: m.name, days: m.days.size }))
      .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name))
      .slice(0, 5);
    const peakHour = Object.entries(byHour).sort((a, b) => b[1] - a[1])[0];
    const joined = students.filter((s) => String(s.created_at || "") >= day(start) && (s.role || "student") === "student");
    return sendJson(res, 200, {
      range,
      from: day(start),
      visits: cur.length,
      prevVisits: prev.length,
      members: people(cur),
      prevMembers: people(prev),
      avgMinutes: timed.length ? Math.round(timed.reduce((t, v) => t + (v.duration_minutes || 0), 0) / timed.length) : 0,
      men,
      women,
      byWeekday,
      peakHour: peakHour ? Number(peakHour[0]) : null,
      regulars,
      newMembers: joined.length,
      newNames: joined.slice(0, 3).map((s) => s.name),
    });
  }

  // One member, everything an admin needs: profile, stats, recent visits
  const detailMatch = pathname.match(/^\/api\/students\/(\d+)\/details$/);
  if (detailMatch && method === "GET") {
    if (!(await requireAdmin(req))) return sendJson(res, 403, { error: "Admin access required" });
    const member = await store.getStudent(Number(detailMatch[1]));
    if (!member) return sendJson(res, 404, { error: "Member not found" });
    const me = await getAuthContext(req);
    const listed = me.settings.adminEmails.includes(String(member.email || "").toLowerCase());
    const activity = await getStudentActivity(member);
    const all = await store.visitsForStudent(member.id);
    const { qr_token, google_sub, ...safe } = member;
    return sendJson(res, 200, {
      member: { ...safe, role: listed ? "admin" : member.role || "student", member_type: member.member_type || "student", locked: member.id === me.student?.id ? "self" : listed ? "listed" : "" },
      stats: activity.stats,
      days: activity.days,
      visits: all.slice(0, 30),
      lastVisit: all[0]?.entry_time || null,
    });
  }

  const photoMatch = pathname.match(/^\/api\/students\/(\d+)\/photo$/);
  if (photoMatch && method === "GET") {
    if (!(await requireAdmin(req)) && !(await requireGatekeeper(req))) {
      return sendJson(res, 403, { error: "Staff access required" });
    }
    const member = await store.getStudent(Number(photoMatch[1]));
    const m = String(member?.photo || "").match(/^data:(image\/[a-z]+);base64,(.+)$/);
    if (!m) return sendJson(res, 404, { error: "No photo" });
    res.writeHead(200, { "Content-Type": m[1], "Cache-Control": "private, max-age=86400" });
    res.end(Buffer.from(m[2], "base64"));
    return;
  }

  const studentMatch = pathname.match(/^\/api\/students\/(\d+)$/);
  if (studentMatch && method === "PATCH") {
    if (!(await requireAdmin(req))) {
      return sendJson(res, 403, { error: "Only admins can do this" });
    }
    const id = Number(studentMatch[1]);
    const student = await store.getStudent(id);
    if (!student) return sendJson(res, 404, { error: "Student not found" });

    const body = await readJsonBody(req);
    const isBanned =
      typeof body.is_banned === "boolean"
        ? body.is_banned
          ? 1
          : 0
        : student.is_banned;
    const banReason =
      body.ban_reason !== undefined
        ? String(body.ban_reason || "").trim()
        : student.ban_reason;
    const name = body.name ? String(body.name).trim() : student.name;
    const branch =
      body.branch !== undefined
        ? String(body.branch).trim().toUpperCase()
        : student.branch;
    const gender =
      body.gender !== undefined
        ? ["Male", "Female"].includes(String(body.gender))
          ? String(body.gender)
          : ""
        : student.gender || "";
    const memberType =
      body.member_type !== undefined ? (body.member_type === "staff" ? "staff" : "student") : student.member_type || "student";
    let role = student.role || "student";
    if (body.role !== undefined) {
      const nextRole = String(body.role).trim().toLowerCase();
      if (!VALID_ROLES.has(nextRole)) {
        return sendJson(res, 400, { error: "Choose Member, Gate guard or Admin" });
      }
      const me = await getAuthContext(req);
      if (me.student?.id === id && nextRole !== role) {
        return sendJson(res, 400, { error: "You can't change your own role. Ask another admin." });
      }
      const email = String(student.email || "").toLowerCase();
      if (nextRole !== "admin" && me.settings.adminEmails.includes(email)) {
        return sendJson(res, 400, { error: "This email is on the admin list, so it's always an admin. Take it off the list in Settings, or in the server's ADMIN_EMAILS." });
      }
      if (nextRole === "student" && !isAllowedCollegeEmail(email)) {
        return sendJson(res, 400, { error: `Students need an @${ALLOWED_DOMAIN} email, so this account can't be one.` });
      }
      role = nextRole;
    }

    let updated = await store.updateStudent(id, {
      is_banned: isBanned,
      ban_reason: isBanned ? banReason : "",
      name,
      branch,
      gender,
      role,
      member_type: memberType,
    });

    // If student was inside and just got banned, auto-close open visit
    if (isBanned) {
      const openVisit = await store.openVisitFor(id);
      if (openVisit) {
        const now = nowLocalIso();
        await store.closeVisit(openVisit, now, diffMinutes(openVisit.entry_time, now), "ADMIN");
        updated = await store.getStudent(id);
      }
    }
    await broadcastUpdate("student-updated");
    return sendJson(res, 200, { student: updated });
  }

  if (studentMatch && method === "DELETE") {
    if (!(await requireAdmin(req))) {
      return sendJson(res, 403, { error: "Only admins can do this" });
    }
    const id = Number(studentMatch[1]);
    if (!(await store.deleteStudent(id))) {
      return sendJson(res, 404, { error: "Student not found" });
    }
    await broadcastUpdate("student-deleted");
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/settings" && method === "PATCH") {
    if (!(await requireAdmin(req))) {
      return sendJson(res, 403, { error: "Only admins can do this" });
    }
    const body = await readJsonBody(req);
    const changes = {};
    const upsert = { run: (k, v) => { changes[k] = v; } };

    if (body.gymName && String(body.gymName).trim()) {
      upsert.run("gym_name", String(body.gymName).trim());
    }
    if (body.maxCapacity !== undefined) {
      // Empty or 0: no limit, the gym just counts who comes in
      const cap = Math.max(0, Math.min(1000, parseInt(body.maxCapacity, 10) || 0));
      upsert.run("capacity_limit", String(cap));
    }
    if (body.firebaseApiKey !== undefined) {
      upsert.run("firebase_api_key", String(body.firebaseApiKey || "").trim());
    }
    if (body.firebaseAuthDomain !== undefined) {
      upsert.run("firebase_auth_domain", String(body.firebaseAuthDomain || "").trim());
    }
    if (body.firebaseProjectId !== undefined) {
      upsert.run("firebase_project_id", String(body.firebaseProjectId || "").trim());
    }
    if (body.adminEmails !== undefined) {
      const cleaned = String(body.adminEmails || "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .join(",");
      const me = await getAuthContext(req);
      if (me.student?.role !== "admin" && !cleaned.split(",").includes(String(me.user.email).toLowerCase())) {
        return sendJson(res, 400, { error: "Keep your own email in the admin list, or you'll be locked out." });
      }
      upsert.run("admin_emails", cleaned);
    }
    if (body.maleSlots !== undefined) {
      upsert.run("male_slots", String(body.maleSlots || "").trim());
    }
    if (body.femaleSlots !== undefined) {
      upsert.run("female_slots", String(body.femaleSlots || "").trim());
    }
    if (body.enforceGenderTiming !== undefined) {
      upsert.run("enforce_gender_timing", body.enforceGenderTiming ? "1" : "0");
    }

    await store.setSettings(changes);
    await broadcastUpdate("settings");
    return sendJson(res, 200, { ok: true, settings: await getSettingsMap() });
  }

  return sendJson(res, 404, { error: "API route not found" });
}

function serveStatic(req, res, url) {
  let reqPath = decodeURIComponent(url.pathname);
  const routeMap = {
    "/": "/index.html",
    "/student": "/index.html",
    "/profile": "/profile.html",
    "/gate": "/gate.html",
    "/history": "/history.html",
    "/progress": "/progress.html",
    "/gatepass": "/gatepass.html",
    "/live": "/live.html",
    "/members": "/members.html",
    "/settings": "/settings.html",
    "/admin": "/admin.html",
  };
  if (routeMap[reqPath]) reqPath = routeMap[reqPath];

  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
  let filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, "index.html");
  }

  const ext = path.extname(filePath).toLowerCase();
  const isVendor = safePath.startsWith("/vendor/") || safePath.startsWith("vendor/");
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": isVendor ? "public, max-age=86400" : "no-cache, no-store, must-revalidate",
  });
  fs.createReadStream(filePath).pipe(res);
}

// Google sign-in on the same screen (a redirect, not a pop-up) only works in
// Chrome and Safari when Firebase's sign-in pages come from this site's own
// address. So /__/auth/* is passed through to <project>.firebaseapp.com, and
// the page is told to use this site as its authDomain (see /api/auth/me).
async function proxyFirebaseAuth(req, res, url) {
  // Back from our own trip to Google: no query, the answer is after the #.
  // Anything with a query is Firebase's own business.
  if (url.pathname === "/__/auth/handler" && !url.search) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" });
    return res.end(CALLBACK_PAGE);
  }
  const settings = await getSettingsMap();
  const upstream = settings.firebaseAuthDomain;
  if (!upstream || req.method !== "GET") {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const r = await fetch(`https://${upstream}${url.pathname}${url.search}`, { redirect: "manual" });
  const headers = {};
  for (const h of ["content-type", "cache-control", "location", "content-security-policy", "x-frame-options"]) {
    const v = r.headers.get(h);
    if (v) headers[h] = v;
  }
  res.writeHead(r.status, headers);
  res.end(Buffer.from(await r.arrayBuffer()));
}

// One handler for both: the local server below and Vercel's function (api/index.mjs)
export async function handler(req, res) {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else if (url.pathname.startsWith("/__/auth/") || url.pathname.startsWith("/__/firebase/")) {
      await proxyFirebaseAuth(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (err) {
    console.error("Request error:", err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err?.message || "Internal server error" });
    }
  }
}

// On Vercel the platform calls handler(); run a server only when started directly
if (!process.env.VERCEL && process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  http.createServer(handler).listen(PORT, process.env.HOST || "0.0.0.0", () => {
    console.log(`IIIT-NR Gym Entry/Exit App running at http://localhost:${PORT} (data: ${store.kind})`);
  });
}
