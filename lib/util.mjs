import crypto from "node:crypto";

export const DEFAULT_SETTINGS = {
  gym_name: "IIIT-NR Gym",
  admin_emails: "",
  male_slots: "06:00-09:00,17:30-21:00",
  female_slots: "09:00-11:30,15:30-17:30",
  enforce_gender_timing: "1",
};

export function generateQrToken(rollNo) {
  const secret = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `IIITNR-GYM:${rollNo}:${secret}`;
}

// A student's roll number is always 9 digits, like 263200113
export const ROLL_RE = /^\d{9}$/;
export const isRollNo = (v) => ROLL_RE.test(String(v || "").trim());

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

// When a visit should end if nobody scans out: at the close of the opening
// it started in. Men's and women's slots that touch (6-9, then 9-11:30) count
// as one opening, so nobody is sent out when the hours switch over.
// A visit that started outside the hours (let in anyway) gets 3 hours.
export function closingTimeFor(entryIso, settings) {
  const blocks = [...parseTimeSlots(settings.maleSlots), ...parseTimeSlots(settings.femaleSlots)]
    .map((x) => [x.startMin, x.endMin])
    .sort((a, b) => a[0] - b[0])
    .reduce((out, [st, en]) => {
      const last = out[out.length - 1];
      if (last && st <= last[1]) last[1] = Math.max(last[1], en);
      else out.push([st, en]);
      return out;
    }, []);
  const entry = new Date(String(entryIso).replace(" ", "T"));
  if (Number.isNaN(entry.getTime())) return null;
  const entryMin = entry.getHours() * 60 + entry.getMinutes();
  const block = blocks.find(([st, en]) => entryMin >= st && entryMin < en);
  const end = new Date(entry);
  if (block) end.setHours(Math.floor(block[1] / 60), block[1] % 60, 0, 0);
  else end.setTime(entry.getTime() + 3 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())} ${pad(end.getHours())}:${pad(end.getMinutes())}:00`;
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
    // How many may be inside at once. 0 means no limit: just count who comes in.
    // (The old max_capacity key was a built-in 40 and is no longer read.)
    maxCapacity: Math.max(0, parseInt(map.capacity_limit || "0", 10) || 0),
    firebaseApiKey: map.firebase_api_key || process.env.FIREBASE_API_KEY || "",
    firebaseAuthDomain: map.firebase_auth_domain || process.env.FIREBASE_AUTH_DOMAIN || "",
    firebaseProjectId: map.firebase_project_id || process.env.FIREBASE_PROJECT_ID || "",
    // Both lists count: ADMIN_EMAILS on the server is the way back in, so a list
    // saved in Settings adds to it and never replaces it
    adminEmails: [
      ...new Set(
        `${process.env.ADMIN_EMAILS || ""},${map.admin_emails || ""}`
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      ),
    ],
    maleSlots: map.male_slots || "06:00-09:00,17:30-21:00",
    femaleSlots: map.female_slots || "09:00-11:30,15:30-17:30",
    enforceGenderTiming: map.enforce_gender_timing !== "0",
    // A notice the admin posted for everyone: { id, text, at } or null
    announcement: (() => {
      try {
        const a = JSON.parse(map.announcement || "null");
        return a && a.text ? a : null;
      } catch {
        return null;
      }
    })(),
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
  "training_days", "member_type", "photo",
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
