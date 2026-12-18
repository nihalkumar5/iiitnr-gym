import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { URL } from "node:url";
import { loadEnvFile } from "./lib/env.mjs";
import { buildTablePdf } from "./lib/pdf.mjs";

loadEnvFile();

import {
  db,
  detectBranchFromEmail,
  generateQrToken,
  getActiveTimingInfo,
  getSettingsMap,
  normalizeRollNo,
  nowLocalIso,
} from "./lib/db.mjs";
import {
  ALLOWED_DOMAIN,
  getSessionUser,
  isAllowedCollegeEmail,
  parseCookies,
  signToken,
  verifyFirebaseIdToken,
  verifyToken,
} from "./lib/auth.mjs";

const PORT = parseInt(process.env.PORT || "3000", 10);
// Cookies only travel over HTTPS on the live site
const SECURE_COOKIE = process.env.NODE_ENV === "production" ? "; Secure" : "";
const PUBLIC_DIR = path.join(process.cwd(), "public");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const sseClients = new Set();

function broadcastUpdate(reason = "update") {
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
const VALID_GOALS = new Set(["muscle", "fat-loss", "strength", "fitness", "active"]);
const VALID_EXPERIENCE = new Set(["beginner", "intermediate", "advanced"]);

// ---- Personal activity (which days a member trained) ----
function dayKey(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getStudentActivity(student) {
  const visits = db
    .prepare(
      `SELECT id, entry_time, exit_time, duration_minutes
       FROM visits WHERE student_id = ?
       ORDER BY entry_time DESC`
    )
    .all(student.id);

  // One entry per calendar day with total minutes that day
  const days = {};
  for (const v of visits) {
    const key = String(v.entry_time).slice(0, 10);
    if (!days[key]) days[key] = { date: key, visits: 0, minutes: 0 };
    days[key].visits += 1;
    days[key].minutes += v.duration_minutes || 0;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const has = (d) => Boolean(days[dayKey(d)]);

  // Current streak: consecutive days ending today (or yesterday, if today not done yet)
  let currentStreak = 0;
  const cursor = new Date(today);
  if (!has(cursor)) cursor.setDate(cursor.getDate() - 1);
  while (has(cursor)) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Longest streak across all history
  let longestStreak = 0;
  let run = 0;
  let prev = null;
  for (const key of Object.keys(days).sort()) {
    const d = new Date(`${key}T00:00:00`);
    run = prev && (d - prev) / 86400000 === 1 ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
    prev = d;
  }

  // Week starts Monday
  const weekStart = new Date(today);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const monthPrefix = dayKey(today).slice(0, 7);
  const dayList = Object.values(days);
  const thisWeekDays = dayList.filter((d) => d.date >= dayKey(weekStart)).length;
  const thisMonthDays = dayList.filter((d) => d.date.startsWith(monthPrefix)).length;

  const completed = visits.filter((v) => v.duration_minutes != null);
  const totalMinutes = completed.reduce((sum, v) => sum + (v.duration_minutes || 0), 0);

  return {
    days: dayList,
    recent: visits.slice(0, 12),
    stats: {
      totalDays: dayList.length,
      totalVisits: visits.length,
      totalMinutes,
      avgMinutes: completed.length ? Math.round(totalMinutes / completed.length) : 0,
      currentStreak,
      longestStreak,
      thisWeekDays,
      thisMonthDays,
      weeklyTarget: student.weekly_target || 3,
      memberSince: String(student.created_at || "").slice(0, 10),
      lastVisit: visits[0]?.entry_time || null,
      isInside: visits.some((v) => !v.exit_time),
    },
  };
}

function getAuthContext(req) {
  const settings = getSettingsMap();
  const cookies = parseCookies(req);
  const pinHeader = req.headers["x-admin-pin"];
  const pinCookie = verifyToken(cookies.iiitnr_pin_session);
  const isPinAdmin =
    String(pinHeader || "") === String(settings.adminPin) ||
    Boolean(pinCookie && pinCookie.pinAdmin);

  const user = getSessionUser(req);
  let student = null;
  if (user) {
    student =
      db
        .prepare("SELECT * FROM students WHERE google_sub = ? OR LOWER(email) = ?")
        .get(user.sub || "", String(user.email || "").toLowerCase()) || null;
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

  const isAdmin = isPinAdmin || role === "admin";
  const isGatekeeper = isAdmin || role === "gatekeeper";

  return {
    user,
    student,
    role: isPinAdmin && role === "guest" ? "admin" : role,
    isAdmin,
    isGatekeeper,
    isPinAdmin,
    settings,
  };
}

function requireAdmin(req) {
  return getAuthContext(req).isAdmin;
}

function requireGatekeeper(req) {
  return getAuthContext(req).isGatekeeper;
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

function getStatusSnapshot() {
  const settings = getSettingsMap();
  const timing = getActiveTimingInfo(settings);
  const insideList = db
    .prepare(
      `SELECT v.id as visit_id, v.entry_time, v.entry_method,
              s.id as student_id, s.roll_no, s.name, s.branch, s.gender
       FROM visits v
       JOIN students s ON s.id = v.student_id
       WHERE v.exit_time IS NULL
       ORDER BY v.entry_time DESC`
    )
    .all();

  const recentVisits = db
    .prepare(
      `SELECT v.id, v.entry_time, v.exit_time, v.duration_minutes,
              v.entry_method, v.exit_method,
              s.roll_no, s.name, s.branch, s.gender
       FROM visits v
       JOIN students s ON s.id = v.student_id
       ORDER BY v.id DESC
       LIMIT 12`
    )
    .all();

  const todayPrefix = nowLocalIso().slice(0, 10) + "%";
  const todayList = db
    .prepare(
      `SELECT v.id as visit_id, v.entry_time, v.exit_time, v.duration_minutes,
              v.entry_method, v.exit_method,
              s.roll_no, s.name, s.branch, s.gender
       FROM visits v
       JOIN students s ON s.id = v.student_id
       WHERE v.entry_time LIKE ?
       ORDER BY v.id DESC`
    )
    .all(todayPrefix);

  const { totalStudents } = db
    .prepare("SELECT COUNT(*) as totalStudents FROM students")
    .get();

  const { bannedCount } = db
    .prepare(
      "SELECT COUNT(*) as bannedCount FROM students WHERE is_banned = 1"
    )
    .get();

  const todayVisits = todayList.length;

  return {
    gymName: settings.gymName,
    maxCapacity: settings.maxCapacity,
    insideCount: insideList.length,
    totalStudents,
    bannedCount,
    todayVisits,
    insideList,
    todayList,
    recentVisits,
    timing,
  };
}

function findStudentByCode(rawCode) {
  const code = String(rawCode || "").trim();
  if (!code) return null;

  // Match exact qr_token OR normalized roll_no
  const byToken = db
    .prepare("SELECT * FROM students WHERE qr_token = ?")
    .get(code);
  if (byToken) return byToken;

  // Also support QR payload containing roll_no like IIITNR-GYM:ROLL:HEX
  if (code.startsWith("IIITNR-GYM:")) {
    const parts = code.split(":");
    if (parts[1]) {
      const byRollFromQr = db
        .prepare("SELECT * FROM students WHERE roll_no = ?")
        .get(normalizeRollNo(parts[1]));
      if (byRollFromQr && byRollFromQr.qr_token === code) return byRollFromQr;
    }
  }

  return db
    .prepare("SELECT * FROM students WHERE roll_no = ?")
    .get(normalizeRollNo(code));
}

function buildVisitFilterSql(url) {
  const q = (url.searchParams.get("q") || "").trim();
  const status = (url.searchParams.get("status") || "all").toLowerCase();
  const date = (url.searchParams.get("date") || "").trim();

  const where = [];
  const params = [];

  if (q) {
    where.push("(s.roll_no LIKE ? OR s.name LIKE ? OR s.branch LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (status === "inside") {
    where.push("v.exit_time IS NULL");
  } else if (status === "completed") {
    where.push("v.exit_time IS NOT NULL");
  }
  if (date) {
    where.push("v.entry_time LIKE ?");
    params.push(`${date}%`);
  }

  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  return { whereClause, params };
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method;

  // ---------------- FIREBASE GOOGLE AUTH ----------------
  if (pathname === "/api/auth/me" && method === "GET") {
    const ctx = getAuthContext(req);
    const { settings } = ctx;
    const firebaseConfig =
      settings.firebaseApiKey &&
      settings.firebaseAuthDomain &&
      settings.firebaseProjectId
        ? {
            apiKey: settings.firebaseApiKey,
            authDomain: settings.firebaseAuthDomain,
            projectId: settings.firebaseProjectId,
          }
        : null;

    return sendJson(res, 200, {
      user: ctx.user || null,
      student: ctx.student,
      role: ctx.role,
      isAdmin: ctx.isAdmin,
      isGatekeeper: ctx.isGatekeeper,
      isPinAdmin: ctx.isPinAdmin,
      adminEmails: ctx.isAdmin ? settings.adminEmails : undefined,
      firebaseConfigured: Boolean(firebaseConfig),
      firebaseConfig,
      allowedDomain: ALLOWED_DOMAIN,
    });
  }

  if (pathname === "/api/auth/firebase" && method === "POST") {
    const settings = getSettingsMap();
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
      const fbUser = await verifyFirebaseIdToken(
        body.idToken,
        settings.firebaseProjectId,
        settings.adminEmails
      );
      let student = db
        .prepare("SELECT * FROM students WHERE LOWER(email) = ? OR google_sub = ?")
        .get(fbUser.email, fbUser.sub);

      const detectedBranch = detectBranchFromEmail(fbUser.email);

      if (student) {
        db.prepare(
          "UPDATE students SET google_sub = ?, email = ?, name = CASE WHEN name = '' THEN ? ELSE name END, branch = CASE WHEN branch = '' THEN ? ELSE branch END WHERE id = ?"
        ).run(fbUser.sub, fbUser.email, fbUser.name, detectedBranch, student.id);
      } else {
        // Auto-register student immediately on first @iiitnr.edu.in login
        const baseRoll = normalizeRollNo(fbUser.email.split("@")[0]).replace(/[^A-Z0-9_-]/g, "");
        let rollNo = baseRoll || `IIITNR${Date.now().toString().slice(-6)}`;
        if (db.prepare("SELECT id FROM students WHERE roll_no = ?").get(rollNo)) {
          rollNo = `${rollNo}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
        }
        const qrToken = generateQrToken(rollNo);
        db.prepare(
          `INSERT INTO students (roll_no, name, email, phone, branch, qr_token, google_sub)
           VALUES (?, ?, ?, '', ?, ?, ?)`
        ).run(rollNo, fbUser.name, fbUser.email, detectedBranch, qrToken, fbUser.sub);
        broadcastUpdate("student-added");
      }

      student = db
        .prepare("SELECT * FROM students WHERE google_sub = ? OR LOWER(email) = ?")
        .get(fbUser.sub, fbUser.email);

      const sessionToken = signToken(fbUser, 7 * 24 * 3600);
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Set-Cookie": `iiitnr_gym_session=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; SameSite=Lax${SECURE_COOKIE}; Max-Age=${7 * 24 * 3600}`,
      });
      res.end(JSON.stringify({ user: fbUser, student }));
    } catch (err) {
      return sendJson(res, 403, { error: err.message || "Firebase auth failed" });
    }
    return;
  }

  if (pathname === "/api/auth/logout" && method === "POST") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": `iiitnr_gym_session=; Path=/; HttpOnly; SameSite=Lax${SECURE_COOKIE}; Max-Age=0`,
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === "/api/auth/profile" && method === "PATCH") {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      return sendJson(res, 401, { error: "Please login first" });
    }
    const student = db
      .prepare("SELECT * FROM students WHERE google_sub = ? OR LOWER(email) = ?")
      .get(sessionUser.sub || "", sessionUser.email.toLowerCase());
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
    const newTarget =
      targetNum >= 1 && targetNum <= 7 ? targetNum : student.weekly_target || 3;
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
    if (body.complete_onboarding && !newGender) {
      return sendJson(res, 400, { error: "Please choose your gym hours" });
    }

    if (newRoll !== student.roll_no) {
      const dup = db
        .prepare("SELECT id FROM students WHERE roll_no = ? AND id != ?")
        .get(newRoll, student.id);
      if (dup) {
        return sendJson(res, 409, { error: "This roll number is already registered" });
      }
    }

    db.prepare(
      `UPDATE students
       SET roll_no = ?, name = ?, branch = ?, phone = ?, gender = ?,
           goal = ?, experience = ?, weekly_target = ?, onboarded_at = ?
       WHERE id = ?`
    ).run(
      newRoll,
      newName,
      newBranch,
      newPhone,
      newGender,
      newGoal,
      newExperience,
      newTarget,
      onboardedAt,
      student.id
    );

    const updated = db.prepare("SELECT * FROM students WHERE id = ?").get(student.id);
    broadcastUpdate("student-updated");
    return sendJson(res, 200, { student: updated });
  }

  // Signed-in member's own training days. Admins may look up anyone by ?roll=
  if (pathname === "/api/me/activity" && method === "GET") {
    const ctx = getAuthContext(req);
    let student = ctx.student;
    const roll = normalizeRollNo(url.searchParams.get("roll"));
    if (roll && ctx.isAdmin) {
      student = db.prepare("SELECT * FROM students WHERE roll_no = ?").get(roll) || null;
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
      },
      ...getStudentActivity(student),
    });
  }

  if (pathname === "/api/events" && method === "GET") {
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
    const ctx = getAuthContext(req);
    const snap = getStatusSnapshot();
    if (!ctx.isGatekeeper) {
      return sendJson(res, 200, {
        gymName: snap.gymName,
        maxCapacity: snap.maxCapacity,
        insideCount: snap.insideCount,
        timing: snap.timing,
      });
    }
    if (!ctx.isAdmin) {
      return sendJson(res, 200, {
        gymName: snap.gymName,
        maxCapacity: snap.maxCapacity,
        insideCount: snap.insideCount,
        todayVisits: snap.todayVisits,
        insideList: snap.insideList,
        todayList: snap.todayList,
        timing: snap.timing,
      });
    }
    return sendJson(res, 200, snap);
  }

  if (pathname === "/api/scan" && method === "POST") {
    if (!requireGatekeeper(req)) {
      return sendJson(res, 403, { error: "Gatekeeper or Admin access required" });
    }
    const body = await readJsonBody(req);
    const rawCode = String(body.code || "").trim();
    const scanMethod = body.method === "MANUAL" ? "MANUAL" : "QR";

    if (!rawCode) {
      return sendJson(res, 400, { error: "QR code or Roll No is required" });
    }

    const student = findStudentByCode(rawCode);
    if (!student) {
      return sendJson(res, 404, {
        error: "No member with this code. Ask them to sign up first.",
        code: rawCode,
      });
    }

    if (student.is_banned) {
      return sendJson(res, 403, {
        error: "This member is banned from the gym.",
        banReason: student.ban_reason || "Contact Gym Admin",
        student,
      });
    }

    const openVisit = db
      .prepare(
        "SELECT * FROM visits WHERE student_id = ? AND exit_time IS NULL ORDER BY id DESC LIMIT 1"
      )
      .get(student.id);

    const now = nowLocalIso();

    if (openVisit) {
      const duration = diffMinutes(openVisit.entry_time, now);
      db.prepare(
        "UPDATE visits SET exit_time = ?, duration_minutes = ?, exit_method = ? WHERE id = ?"
      ).run(now, duration, scanMethod, openVisit.id);

      const updatedVisit = db
        .prepare("SELECT * FROM visits WHERE id = ?")
        .get(openVisit.id);

      broadcastUpdate("exit");
      return sendJson(res, 200, {
        action: "EXIT",
        message: `Goodbye ${student.name}! Exit marked.`,
        student,
        visit: updatedVisit,
        snapshot: getStatusSnapshot(),
      });
    } else {
      const settings = getSettingsMap();
      const timing = getActiveTimingInfo(settings);
      const override = Boolean(body.override);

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
        if (
          timing.activeSession !== "Mixed" &&
          student.gender !== timing.activeSession
        ) {
          return sendJson(res, 403, {
            error: `It's ${timing.activeSession} hours right now (${timing.activeRange}). Their hours are ${student.gender}.`,
            student: { name: student.name, roll_no: student.roll_no },
            canOverride: true,
            code: rawCode,
            timing,
          });
        }
      }

      const { maxCapacity } = settings;
      const { insideCount } = db
        .prepare("SELECT COUNT(*) as insideCount FROM visits WHERE exit_time IS NULL")
        .get();

      const info = db
        .prepare(
          "INSERT INTO visits (student_id, entry_time, entry_method) VALUES (?, ?, ?)"
        )
        .run(student.id, now, scanMethod);

      const createdVisit = db
        .prepare("SELECT * FROM visits WHERE id = ?")
        .get(info.lastInsertRowid);

      const capacityWarning = insideCount + 1 > maxCapacity;
      broadcastUpdate("entry");
      return sendJson(res, 200, {
        action: "ENTRY",
        message: `Welcome ${student.name}! Entry marked.`,
        capacityWarning,
        student,
        visit: createdVisit,
        snapshot: getStatusSnapshot(),
      });
    }
  }

  const forceExitMatch = pathname.match(/^\/api\/visits\/(\d+)\/force-exit$/);
  if (forceExitMatch && method === "POST") {
    if (!requireGatekeeper(req)) {
      return sendJson(res, 403, { error: "Gatekeeper or Admin access required" });
    }
    const visitId = Number(forceExitMatch[1]);
    const visit = db.prepare("SELECT * FROM visits WHERE id = ?").get(visitId);
    if (!visit || visit.exit_time) {
      return sendJson(res, 404, { error: "Active visit not found" });
    }
    const now = nowLocalIso();
    const duration = diffMinutes(visit.entry_time, now);
    db.prepare(
      "UPDATE visits SET exit_time = ?, duration_minutes = ?, exit_method = 'ADMIN' WHERE id = ?"
    ).run(now, duration, visitId);
    broadcastUpdate("force-exit");
    return sendJson(res, 200, { ok: true, snapshot: getStatusSnapshot() });
  }

  if (pathname === "/api/visits" && method === "GET") {
    if (!requireAdmin(req)) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const { whereClause, params } = buildVisitFilterSql(url);
    const limit = Math.min(
      500,
      Math.max(1, parseInt(url.searchParams.get("limit") || "150", 10) || 150)
    );
    const rows = db
      .prepare(
        `SELECT v.id, v.entry_time, v.exit_time, v.duration_minutes,
                v.entry_method, v.exit_method,
                s.roll_no, s.name, s.branch
         FROM visits v
         JOIN students s ON s.id = v.student_id
         ${whereClause}
         ORDER BY v.id DESC
         LIMIT ?`
      )
      .all(...params, limit);
    return sendJson(res, 200, { visits: rows });
  }

  // Same filters as the CSV export, as a printable PDF report
  if (pathname === "/api/visits/export.pdf" && method === "GET") {
    if (!requireAdmin(req)) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const { whereClause, params } = buildVisitFilterSql(url);
    const rows = db
      .prepare(
        `SELECT s.roll_no, s.name, s.branch, v.entry_time, v.exit_time,
                v.duration_minutes, v.entry_method, v.exit_method
         FROM visits v
         JOIN students s ON s.id = v.student_id
         ${whereClause}
         ORDER BY v.entry_time DESC`
      )
      .all(...params);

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

    const settings = getSettingsMap();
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
    if (!requireAdmin(req)) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const { whereClause, params } = buildVisitFilterSql(url);
    const rows = db
      .prepare(
        `SELECT v.id, s.roll_no, s.name, s.branch, v.entry_time, v.exit_time,
                v.duration_minutes, v.entry_method, v.exit_method
         FROM visits v
         JOIN students s ON s.id = v.student_id
         ${whereClause}
         ORDER BY v.id DESC`
      )
      .all(...params);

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
    const student = db
      .prepare("SELECT * FROM students WHERE roll_no = ?")
      .get(roll);
    if (!student) {
      return sendJson(res, 404, { error: "No student found with this Roll No" });
    }
    const openVisit = db
      .prepare(
        "SELECT id, entry_time FROM visits WHERE student_id = ? AND exit_time IS NULL LIMIT 1"
      )
      .get(student.id);
    return sendJson(res, 200, { student, isInside: Boolean(openVisit), openVisit });
  }

  if (pathname === "/api/students" && method === "GET") {
    if (!requireAdmin(req)) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const q = (url.searchParams.get("q") || "").trim();
    const where = q ? "WHERE s.roll_no LIKE ? OR s.name LIKE ? OR s.branch LIKE ?" : "";
    const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
    const rows = db
      .prepare(
        `SELECT s.*,
                EXISTS(SELECT 1 FROM visits v WHERE v.student_id = s.id AND v.exit_time IS NULL) as is_inside,
                (SELECT COUNT(*) FROM visits v WHERE v.student_id = s.id) as total_visits,
                (SELECT MAX(v.entry_time) FROM visits v WHERE v.student_id = s.id) as last_visit
         FROM students s
         ${where}
         ORDER BY s.created_at DESC, s.id DESC`
      )
      .all(...params);
    return sendJson(res, 200, { students: rows });
  }

  if (pathname === "/api/students" && method === "POST") {
    const body = await readJsonBody(req);
    const sessionUser = getSessionUser(req);
    const isAdmin = requireAdmin(req);
    const rollNo = normalizeRollNo(body.roll_no);
    const name = String(body.name || sessionUser?.name || "").trim();
    const email = sessionUser
      ? sessionUser.email
      : String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    const branch = (
      String(body.branch || "").trim() || detectBranchFromEmail(email)
    ).toUpperCase();
    const gender = ["Male", "Female"].includes(String(body.gender || ""))
      ? String(body.gender)
      : "";
    const googleSub = sessionUser?.sub || "";

    if (!rollNo || !name) {
      return sendJson(res, 400, { error: "Roll No and Full Name are required" });
    }

    // The college email is how a member added here is matched to their
    // Google sign-in later; without it, signing in would create a duplicate.
    if (!email) {
      return sendJson(res, 400, {
        error: `College email is required, so they can sign in with Google later`,
      });
    }
    if (!isAllowedCollegeEmail(email) && !isAdmin) {
      return sendJson(res, 400, {
        error: `Only @${ALLOWED_DOMAIN} email addresses are allowed`,
      });
    }

    const existing = db
      .prepare("SELECT id FROM students WHERE roll_no = ?")
      .get(rollNo);
    if (existing) {
      return sendJson(res, 409, {
        error: "Student with this Roll No already exists",
      });
    }
    const emailTaken = db
      .prepare("SELECT roll_no FROM students WHERE LOWER(email) = ?")
      .get(email);
    if (emailTaken) {
      return sendJson(res, 409, {
        error: `This email already belongs to ${emailTaken.roll_no}`,
      });
    }

    const qrToken = generateQrToken(rollNo);
    const requestedRole =
      isAdmin && VALID_ROLES.has(String(body.role || "").toLowerCase())
        ? String(body.role).toLowerCase()
        : "student";
    const info = db
      .prepare(
        `INSERT INTO students (roll_no, name, email, phone, branch, gender, qr_token, google_sub, role)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(rollNo, name, email, phone, branch, gender, qrToken, googleSub, requestedRole);

    const created = db
      .prepare("SELECT * FROM students WHERE id = ?")
      .get(info.lastInsertRowid);

    broadcastUpdate("student-added");
    return sendJson(res, 201, { student: created });
  }

  const studentMatch = pathname.match(/^\/api\/students\/(\d+)$/);
  if (studentMatch && method === "PATCH") {
    if (!requireAdmin(req)) {
      return sendJson(res, 401, { error: "Invalid Admin PIN" });
    }
    const id = Number(studentMatch[1]);
    const student = db.prepare("SELECT * FROM students WHERE id = ?").get(id);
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
    let role = student.role || "student";
    if (body.role !== undefined) {
      const nextRole = String(body.role).trim().toLowerCase();
      if (!VALID_ROLES.has(nextRole)) {
        return sendJson(res, 400, { error: "Invalid role. Must be student, gatekeeper, or admin." });
      }
      role = nextRole;
    }

    db.prepare(
      "UPDATE students SET is_banned = ?, ban_reason = ?, name = ?, branch = ?, gender = ?, role = ? WHERE id = ?"
    ).run(isBanned, isBanned ? banReason : "", name, branch, gender, role, id);

    // If student was inside and just got banned, auto-close open visit
    if (isBanned) {
      const openVisit = db
        .prepare("SELECT * FROM visits WHERE student_id = ? AND exit_time IS NULL")
        .get(id);
      if (openVisit) {
        const now = nowLocalIso();
        db.prepare(
          "UPDATE visits SET exit_time = ?, duration_minutes = ?, exit_method = 'ADMIN' WHERE id = ?"
        ).run(now, diffMinutes(openVisit.entry_time, now), openVisit.id);
      }
    }

    const updated = db.prepare("SELECT * FROM students WHERE id = ?").get(id);
    broadcastUpdate("student-updated");
    return sendJson(res, 200, { student: updated });
  }

  if (studentMatch && method === "DELETE") {
    if (!requireAdmin(req)) {
      return sendJson(res, 401, { error: "Invalid Admin PIN" });
    }
    const id = Number(studentMatch[1]);
    const resDel = db.prepare("DELETE FROM students WHERE id = ?").run(id);
    if (resDel.changes === 0) {
      return sendJson(res, 404, { error: "Student not found" });
    }
    broadcastUpdate("student-deleted");
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/admin/verify" && method === "POST") {
    const body = await readJsonBody(req);
    const { adminPin } = getSettingsMap();
    if (String(body.pin || "") !== String(adminPin)) {
      return sendJson(res, 401, { error: "Incorrect Admin PIN" });
    }
    const pinTok = signToken({ pinAdmin: true }, 12 * 3600);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": `iiitnr_pin_session=${encodeURIComponent(pinTok)}; Path=/; HttpOnly; SameSite=Lax${SECURE_COOKIE}; Max-Age=${12 * 3600}`,
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // Change the admin PIN. Needs the current PIN, unless the request comes from
  // a signed-in Google account that is itself an admin.
  if (pathname === "/api/admin/pin" && method === "POST") {
    const ctx = getAuthContext(req);
    if (!ctx.isAdmin) {
      return sendJson(res, 403, { error: "Admin access required" });
    }
    const body = await readJsonBody(req);
    const { adminPin } = getSettingsMap();
    const current = String(body.currentPin || "");
    const next = String(body.newPin || "").trim();
    const googleAdmin = Boolean(ctx.user) && ctx.role === "admin";
    if (!googleAdmin && current !== String(adminPin)) {
      return sendJson(res, 401, { error: "Current PIN is wrong" });
    }
    if (!/^\d{4,8}$/.test(next)) {
      return sendJson(res, 400, { error: "Use 4 to 8 digits" });
    }
    if (next === String(adminPin)) {
      return sendJson(res, 400, { error: "That's already the current PIN" });
    }
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('admin_pin', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(next);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/admin/lock" && method === "POST") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": `iiitnr_pin_session=; Path=/; HttpOnly; SameSite=Lax${SECURE_COOKIE}; Max-Age=0`,
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === "/api/settings" && method === "PATCH") {
    if (!requireAdmin(req)) {
      return sendJson(res, 401, { error: "Invalid Admin PIN" });
    }
    const body = await readJsonBody(req);
    const upsert = db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    );

    if (body.gymName && String(body.gymName).trim()) {
      upsert.run("gym_name", String(body.gymName).trim());
    }
    if (body.maxCapacity !== undefined) {
      const cap = Math.max(1, Math.min(500, parseInt(body.maxCapacity, 10) || 40));
      upsert.run("max_capacity", String(cap));
    }
    if (body.newPin && String(body.newPin).trim().length >= 4) {
      upsert.run("admin_pin", String(body.newPin).trim());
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

    broadcastUpdate("settings");
    return sendJson(res, 200, { ok: true, settings: getSettingsMap() });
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

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (err) {
    console.error("Request error:", err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err?.message || "Internal server error" });
    }
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`IIIT-NR Gym Entry/Exit App running at http://localhost:${PORT}`);
});
