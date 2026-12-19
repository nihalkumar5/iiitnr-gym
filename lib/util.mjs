import crypto from "node:crypto";

export const DEFAULT_SETTINGS = {
  gym_name: "IIIT-NR Gym",
  max_capacity: "40",
  admin_emails: "",
  male_slots: "06:00-09:00,17:30-21:00",
  female_slots: "09:00-11:30,15:30-17:30",
  enforce_gender_timing: "1",
};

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

// Wall-clock time in the gym's time zone (server.mjs sets process.env.TZ).
export function nowLocalIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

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

// Raw key/value settings -> the shape the server works with
export function settingsFromMap(map) {
  return {
    gymName: map.gym_name || "IIIT-NR Gym",
    maxCapacity: Math.max(1, parseInt(map.max_capacity || "40", 10) || 40),
    firebaseApiKey: map.firebase_api_key || process.env.FIREBASE_API_KEY || "",
    firebaseAuthDomain: map.firebase_auth_domain || process.env.FIREBASE_AUTH_DOMAIN || "",
    firebaseProjectId: map.firebase_project_id || process.env.FIREBASE_PROJECT_ID || "",
    adminEmails: (map.admin_emails || process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    maleSlots: map.male_slots || "06:00-09:00,17:30-21:00",
    femaleSlots: map.female_slots || "09:00-11:30,15:30-17:30",
    enforceGenderTiming: map.enforce_gender_timing !== "0",
  };
}

// Case-insensitive search over roll number, name and branch
export function matchesQuery(row, q) {
  if (!q) return true;
  const needle = String(q).toLowerCase();
  return [row.roll_no, row.name, row.branch].some((v) => String(v || "").toLowerCase().includes(needle));
}

export const STUDENT_FIELDS = [
  "roll_no", "name", "email", "phone", "branch", "qr_token", "google_sub", "role",
  "gender", "is_banned", "ban_reason", "onboarded_at", "goal", "experience", "weekly_target",
  "training_days",
];

// "1,3,5" (Monday is 1) from whatever the client sent; junk and repeats are dropped
export function cleanTrainingDays(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split(",");
  return [...new Set(list.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7))].sort().join(",");
}

/**
 * Streaks over a set of "YYYY-MM-DD" keys. With a plan, only a missed planned day
 * breaks the streak, so a rest day is safe. Without one, every day counts.
 * Today never breaks it: there is still time.
 */
export function computeStreaks(keys, plan, today, keyOf) {
  const done = new Set(keys);
  if (!done.size) return { current: 0, longest: 0 };
  const planned = new Set(String(plan || "").split(",").filter(Boolean).map(Number));
  const day = new Date(`${[...done].sort()[0]}T00:00:00`);
  const todayKey = keyOf(today);
  let run = 0;
  let longest = 0;
  for (; keyOf(day) <= todayKey; day.setDate(day.getDate() + 1)) {
    const key = keyOf(day);
    if (done.has(key)) longest = Math.max(longest, ++run);
    else if (key !== todayKey && (!planned.size || planned.has(day.getDay() || 7))) run = 0;
  }
  return { current: run, longest };
}
