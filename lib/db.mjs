import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// On a host, point DATA_DIR at a persistent disk (e.g. /var/data on Render)
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, "gym.db");
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    roll_no TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    branch TEXT DEFAULT '',
    qr_token TEXT UNIQUE NOT NULL,
    google_sub TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'student',
    gender TEXT NOT NULL DEFAULT '',
    is_banned INTEGER NOT NULL DEFAULT 0,
    ban_reason TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    entry_time TEXT NOT NULL,
    exit_time TEXT,
    duration_minutes INTEGER,
    entry_method TEXT NOT NULL DEFAULT 'QR',
    exit_method TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_visits_student_open
    ON visits(student_id, exit_time);

  CREATE INDEX IF NOT EXISTS idx_visits_entry_time
    ON visits(entry_time DESC);

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Safe migration for existing databases
const studentCols = db.prepare("PRAGMA table_info(students)").all();
if (!studentCols.some((c) => c.name === "google_sub")) {
  db.exec("ALTER TABLE students ADD COLUMN google_sub TEXT DEFAULT ''");
}
if (!studentCols.some((c) => c.name === "role")) {
  db.exec("ALTER TABLE students ADD COLUMN role TEXT NOT NULL DEFAULT 'student'");
}
if (!studentCols.some((c) => c.name === "gender")) {
  db.exec("ALTER TABLE students ADD COLUMN gender TEXT NOT NULL DEFAULT ''");
}
// First-login onboarding answers
if (!studentCols.some((c) => c.name === "onboarded_at")) {
  db.exec("ALTER TABLE students ADD COLUMN onboarded_at TEXT NOT NULL DEFAULT ''");
  // Anyone who already has their hours chosen has effectively set up their profile
  db.exec("UPDATE students SET onboarded_at = created_at WHERE gender != ''");
}
if (!studentCols.some((c) => c.name === "goal")) {
  db.exec("ALTER TABLE students ADD COLUMN goal TEXT NOT NULL DEFAULT ''");
}
if (!studentCols.some((c) => c.name === "experience")) {
  db.exec("ALTER TABLE students ADD COLUMN experience TEXT NOT NULL DEFAULT ''");
}
if (!studentCols.some((c) => c.name === "weekly_target")) {
  db.exec("ALTER TABLE students ADD COLUMN weekly_target INTEGER NOT NULL DEFAULT 3");
}

const defaultSettings = [
  ["gym_name", "IIIT-NR Gym"],
  ["max_capacity", "40"],
  // First-run PIN; set ADMIN_PIN in production. Change it later in Settings.
  ["admin_pin", process.env.ADMIN_PIN || "1234"],
  ["admin_emails", ""],
  ["male_slots", "06:00-09:00,17:30-21:00"],
  ["female_slots", "09:00-11:30,15:30-17:30"],
  ["enforce_gender_timing", "1"],
];

const insertSetting = db.prepare(
  "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)"
);
for (const [k, v] of defaultSettings) {
  insertSetting.run(k, v);
}

export function generateQrToken(rollNo) {
  const secret = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `IIITNR-GYM:${rollNo}:${secret}`;
}

export function normalizeRollNo(rollNo) {
  return String(rollNo || "").trim().toUpperCase();
}

export function detectBranchFromEmail(email) {
  const local = String(email || "").split("@")[0].trim();
  const match = local.match(/(\d{2})$/);
  if (!match) return "";
  const map = { "00": "CSE", "01": "ECE", "02": "DSAI" };
  return map[match[1]] || "";
}

export function nowLocalIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// Seed sample students if database is brand new
const { count: studentCount } = db
  .prepare("SELECT COUNT(*) as count FROM students")
  .get();

// Demo students only for local development, never on a live server
const shouldSeed = process.env.NODE_ENV !== "production" || process.env.SEED_SAMPLE_DATA === "1";
if (studentCount === 0 && shouldSeed) {
  const samples = [
    { roll_no: "23100BTCSE001", name: "Aarav Sharma", branch: "CSE", gender: "Male", email: "aarav23@iiitnr.edu.in", phone: "9876543210" },
    { roll_no: "23100BTDSAI014", name: "Priya Verma", branch: "DSAI", gender: "Female", email: "priya23@iiitnr.edu.in", phone: "9876543211" },
    { roll_no: "24100BTECE008", name: "Rohan Patel", branch: "ECE", gender: "Male", email: "rohan24@iiitnr.edu.in", phone: "9876543212" },
    { roll_no: "22100BTCSE025", name: "Sneha Gupta", branch: "CSE", gender: "Female", email: "sneha22@iiitnr.edu.in", phone: "9876543213" },
  ];

  const insertStudent = db.prepare(`
    INSERT INTO students (roll_no, name, email, phone, branch, gender, qr_token)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const s of samples) {
    insertStudent.run(
      s.roll_no,
      s.name,
      s.email,
      s.phone,
      s.branch,
      s.gender,
      generateQrToken(s.roll_no)
    );
  }

  // Mark 1 sample student as currently inside for immediate demo
  const first = db
    .prepare("SELECT id FROM students WHERE roll_no = ?")
    .get("23100BTCSE001");
  if (first) {
    db.prepare(
      "INSERT INTO visits (student_id, entry_time, entry_method) VALUES (?, ?, 'QR')"
    ).run(first.id, nowLocalIso());
  }
}

// Backfill sample genders if existing DB had empty gender on seeded samples
db.prepare("UPDATE students SET gender = 'Male' WHERE roll_no IN ('23100BTCSE001', '24100BTECE008') AND gender = ''").run();
db.prepare("UPDATE students SET gender = 'Female' WHERE roll_no IN ('23100BTDSAI014', '22100BTCSE025') AND gender = ''").run();

export function parseTimeSlots(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (!m) return null;
      const startMin = Number(m[1]) * 60 + Number(m[2]);
      const endMin = Number(m[3]) * 60 + Number(m[4]);
      if (startMin >= endMin || endMin > 1440) return null;
      return {
        raw: `${String(m[1]).padStart(2, "0")}:${m[2]}-${String(m[3]).padStart(2, "0")}:${m[4]}`,
        startMin,
        endMin,
        label: `${format12h(startMin)} – ${format12h(endMin)}`,
      };
    })
    .filter(Boolean);
}

function format12h(totalMin) {
  const h24 = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function getActiveTimingInfo(settings, date = new Date()) {
  const nowMin = date.getHours() * 60 + date.getMinutes();
  const maleSlots = parseTimeSlots(settings.maleSlots);
  const femaleSlots = parseTimeSlots(settings.femaleSlots);

  const maleActive = maleSlots.find((s) => nowMin >= s.startMin && nowMin < s.endMin) || null;
  const femaleActive = femaleSlots.find((s) => nowMin >= s.startMin && nowMin < s.endMin) || null;

  let activeSession = "Closed";
  let activeRange = "";
  if (maleActive && femaleActive) {
    activeSession = "Mixed";
    activeRange = `${maleActive.label}`;
  } else if (maleActive) {
    activeSession = "Male";
    activeRange = maleActive.label;
  } else if (femaleActive) {
    activeSession = "Female";
    activeRange = femaleActive.label;
  }

  return {
    activeSession,
    activeRange,
    enforceGenderTiming: settings.enforceGenderTiming,
    maleSlotsRaw: settings.maleSlots,
    femaleSlotsRaw: settings.femaleSlots,
    maleSlots: maleSlots.map((s) => s.label),
    femaleSlots: femaleSlots.map((s) => s.label),
  };
}

export function getSettingsMap() {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    gymName: map.gym_name || "IIIT-NR Gym",
    maxCapacity: Math.max(1, parseInt(map.max_capacity || "40", 10) || 40),
    adminPin: map.admin_pin || "1234",
    firebaseApiKey: map.firebase_api_key || process.env.FIREBASE_API_KEY || "",
    firebaseAuthDomain:
      map.firebase_auth_domain || process.env.FIREBASE_AUTH_DOMAIN || "",
    firebaseProjectId:
      map.firebase_project_id || process.env.FIREBASE_PROJECT_ID || "",
    adminEmails: (map.admin_emails || process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    maleSlots: map.male_slots || "06:00-09:00,17:30-21:00",
    femaleSlots: map.female_slots || "09:00-11:30,15:30-17:30",
    enforceGenderTiming: map.enforce_gender_timing !== "0",
  };
}
