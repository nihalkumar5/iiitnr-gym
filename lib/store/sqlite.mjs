// Local store: one SQLite file. Used when no Firebase service account is set.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_SETTINGS, STUDENT_FIELDS, generateQrToken, matchesQuery, nowLocalIso } from "../util.mjs";

const VISIT_JOIN = `SELECT v.id, v.student_id, v.entry_time, v.exit_time, v.duration_minutes,
         v.entry_method, v.exit_method, s.roll_no, s.name, s.branch, s.gender, s.member_type
  FROM visits v JOIN students s ON s.id = v.student_id`;

export function createStore() {
  const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(path.join(DATA_DIR, "gym.db"));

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

    CREATE INDEX IF NOT EXISTS idx_visits_student_open ON visits(student_id, exit_time);
    CREATE INDEX IF NOT EXISTS idx_visits_entry_time ON visits(entry_time DESC);

    -- Gym buddies: a request from one member to another, then accepted
    CREATE TABLE IF NOT EXISTS friends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      to_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      UNIQUE (from_id, to_id)
    );
    -- "Gym chalein?" pings between friends
    CREATE TABLE IF NOT EXISTS pings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      to_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      seen INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_pings_to ON pings(to_id, seen);
    -- Devices that asked for notifications (Web Push)
    CREATE TABLE IF NOT EXISTS push_subs (
      endpoint TEXT PRIMARY KEY,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Columns added after the first release
  const cols = db.prepare("PRAGMA table_info(students)").all().map((c) => c.name);
  const addCol = (name, ddl) => {
    if (!cols.includes(name)) db.exec(`ALTER TABLE students ADD COLUMN ${ddl}`);
  };
  addCol("google_sub", "google_sub TEXT DEFAULT ''");
  addCol("role", "role TEXT NOT NULL DEFAULT 'student'");
  addCol("gender", "gender TEXT NOT NULL DEFAULT ''");
  if (!cols.includes("onboarded_at")) {
    db.exec("ALTER TABLE students ADD COLUMN onboarded_at TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE students SET onboarded_at = created_at WHERE gender != ''");
  }
  addCol("goal", "goal TEXT NOT NULL DEFAULT ''");
  addCol("experience", "experience TEXT NOT NULL DEFAULT ''");
  addCol("weekly_target", "weekly_target INTEGER NOT NULL DEFAULT 3");
  addCol("training_days", "training_days TEXT NOT NULL DEFAULT ''");
  addCol("member_type", "member_type TEXT NOT NULL DEFAULT 'student'"); // student | staff
  addCol("photo", "photo TEXT NOT NULL DEFAULT ''"); // small data: URL

  const insertSetting = db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)");
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insertSetting.run(k, v);

  // Demo students only for local development, never on a live server
  const shouldSeed = process.env.NODE_ENV !== "production" || process.env.SEED_SAMPLE_DATA === "1";
  const { count } = db.prepare("SELECT COUNT(*) AS count FROM students").get();
  if (count === 0 && shouldSeed) {
    const samples = [
      ["233200001", "Aarav Sharma", "aarav23@iiitnr.edu.in", "9876543210", "CSE", "Male"],
      ["233200114", "Priya Verma", "priya23@iiitnr.edu.in", "9876543211", "DSAI", "Female"],
      ["243200208", "Rohan Patel", "rohan24@iiitnr.edu.in", "9876543212", "ECE", "Male"],
      ["223200025", "Sneha Gupta", "sneha22@iiitnr.edu.in", "9876543213", "CSE", "Female"],
    ];
    const ins = db.prepare(
      "INSERT INTO students (roll_no, name, email, phone, branch, gender, qr_token) VALUES (?, ?, ?, ?, ?, ?, ?)"
    );
    for (const s of samples) ins.run(...s, generateQrToken(s[0]));
    const first = db.prepare("SELECT id FROM students WHERE roll_no = ?").get("233200001");
    db.prepare("INSERT INTO visits (student_id, entry_time, entry_method) VALUES (?, ?, 'QR')").run(first.id, nowLocalIso());
  }

  const one = (sql, ...p) => db.prepare(sql).get(...p) || null;
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const getStudent = async (id) => one("SELECT * FROM students WHERE id = ?", Number(id));
  const getVisit = async (id) => one("SELECT * FROM visits WHERE id = ?", Number(id));

  return {
    kind: "sqlite",

    // ---- settings ----
    async getSettingsRaw() {
      const map = {};
      for (const r of all("SELECT key, value FROM settings")) map[r.key] = r.value;
      return map;
    },
    async setSettings(obj) {
      const up = db.prepare(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      );
      for (const [k, v] of Object.entries(obj)) up.run(k, String(v));
    },

    // ---- students ----
    getStudent,
    async findStudentForUser(sub, email) {
      return one(
        "SELECT * FROM students WHERE (? != '' AND google_sub = ?) OR LOWER(email) = ?",
        sub || "", sub || "", String(email || "").toLowerCase()
      );
    },
    async findStudentByRoll(roll) {
      return one("SELECT * FROM students WHERE roll_no = ?", roll);
    },
    async findStudentByToken(token) {
      return one("SELECT * FROM students WHERE qr_token = ?", token);
    },
    async findStudentByEmail(email) {
      return one("SELECT * FROM students WHERE LOWER(email) = ?", String(email || "").toLowerCase());
    },
    async insertStudent(fields) {
      const keys = STUDENT_FIELDS.filter((k) => fields[k] !== undefined);
      const info = db
        .prepare(`INSERT INTO students (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`)
        .run(...keys.map((k) => fields[k]));
      return getStudent(info.lastInsertRowid);
    },
    async updateStudent(id, fields) {
      const keys = STUDENT_FIELDS.filter((k) => fields[k] !== undefined);
      if (keys.length) {
        db.prepare(`UPDATE students SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(
          ...keys.map((k) => fields[k]),
          Number(id)
        );
      }
      return getStudent(id);
    },
    async deleteStudent(id) {
      return db.prepare("DELETE FROM students WHERE id = ?").run(Number(id)).changes > 0;
    },
    async listStudents(q) {
      const rows = all(
        `SELECT s.*,
                EXISTS(SELECT 1 FROM visits v WHERE v.student_id = s.id AND v.exit_time IS NULL) AS is_inside,
                (SELECT COUNT(*) FROM visits v WHERE v.student_id = s.id) AS total_visits,
                (SELECT MAX(v.entry_time) FROM visits v WHERE v.student_id = s.id) AS last_visit
         FROM students s
         ORDER BY s.created_at DESC, s.id DESC`
      );
      return rows.filter((r) => matchesQuery(r, q));
    },
    async countStudents() {
      return one("SELECT COUNT(*) AS n FROM students").n;
    },
    async countBanned() {
      return one("SELECT COUNT(*) AS n FROM students WHERE is_banned = 1").n;
    },

    // ---- visits ----
    getVisit,
    async openVisitFor(studentId) {
      return one(
        "SELECT * FROM visits WHERE student_id = ? AND exit_time IS NULL ORDER BY id DESC LIMIT 1",
        Number(studentId)
      );
    },
    async insertVisit(student, entryTime, method) {
      const info = db
        .prepare("INSERT INTO visits (student_id, entry_time, entry_method) VALUES (?, ?, ?)")
        .run(student.id, entryTime, method);
      return getVisit(info.lastInsertRowid);
    },
    async closeVisit(visit, exitTime, duration, method) {
      db.prepare("UPDATE visits SET exit_time = ?, duration_minutes = ?, exit_method = ? WHERE id = ?").run(
        exitTime,
        duration,
        method,
        visit.id
      );
      return getVisit(visit.id);
    },
    async insideVisits() {
      return all(`${VISIT_JOIN} WHERE v.exit_time IS NULL ORDER BY v.entry_time DESC`);
    },
    async countInside() {
      return one("SELECT COUNT(*) AS n FROM visits WHERE exit_time IS NULL").n;
    },
    async recentVisits(limit) {
      return all(`${VISIT_JOIN} ORDER BY v.id DESC LIMIT ?`, limit);
    },
    async visitsBetween(from, to) {
      return all(`${VISIT_JOIN} WHERE v.entry_time >= ? AND v.entry_time < ? ORDER BY v.entry_time`, from, to);
    },
    async visitsOnDay(day) {
      return all(`${VISIT_JOIN} WHERE v.entry_time LIKE ? ORDER BY v.id DESC`, `${day}%`);
    },
    async queryVisits({ q = "", status = "all", date = "", limit = 0 } = {}) {
      const where = [];
      const params = [];
      if (status === "inside") where.push("v.exit_time IS NULL");
      else if (status === "completed") where.push("v.exit_time IS NOT NULL");
      if (date) {
        where.push("v.entry_time LIKE ?");
        params.push(`${date}%`);
      }
      const rows = all(
        `${VISIT_JOIN} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY v.id DESC`,
        ...params
      ).filter((r) => matchesQuery(r, q));
      return limit ? rows.slice(0, limit) : rows;
    },
    async visitsForStudent(studentId) {
      return all(
        "SELECT id, entry_time, exit_time, duration_minutes FROM visits WHERE student_id = ? ORDER BY entry_time DESC",
        Number(studentId)
      );
    },

    // ---- friends and pings ----
    async friendLinksOf(id) {
      const last = db.prepare("SELECT message, created_at AS at FROM pings WHERE from_id = ? AND to_id = ? ORDER BY id DESC LIMIT 1");
      // pings: the latest one each way, keyed by who sent it
      return all("SELECT * FROM friends WHERE from_id = ? OR to_id = ?", Number(id), Number(id)).map((l) => ({
        ...l,
        pings: { [l.from_id]: last.get(l.from_id, l.to_id), [l.to_id]: last.get(l.to_id, l.from_id) },
      }));
    },
    async friendLinkBetween(a, b) {
      return one(
        "SELECT * FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)",
        Number(a), Number(b), Number(b), Number(a)
      );
    },
    async addFriendLink(from, to) {
      const info = db.prepare("INSERT INTO friends (from_id, to_id) VALUES (?, ?)").run(Number(from), Number(to));
      return one("SELECT * FROM friends WHERE id = ?", info.lastInsertRowid);
    },
    async getFriendLink(id) {
      return one("SELECT * FROM friends WHERE id = ?", Number(id));
    },
    async acceptFriendLink(id) {
      db.prepare("UPDATE friends SET status = 'accepted' WHERE id = ?").run(Number(id));
    },
    async deleteFriendLink(id) {
      db.prepare("DELETE FROM friends WHERE id = ?").run(Number(id));
    },
    // { id, saved }: the id straight away, and a promise for the save
    addPing(from, to, message, at) {
      const info = db.prepare("INSERT INTO pings (from_id, to_id, message, created_at) VALUES (?, ?, ?, ?)").run(Number(from), Number(to), message, at);
      return { id: String(info.lastInsertRowid), saved: Promise.resolve() };
    },
    async lastPing(from, to) {
      return one("SELECT * FROM pings WHERE from_id = ? AND to_id = ? ORDER BY id DESC LIMIT 1", Number(from), Number(to));
    },
    async takeUnseenPings(to) {
      const rows = all("SELECT * FROM pings WHERE to_id = ? AND seen = 0 ORDER BY id", Number(to));
      if (rows.length) db.prepare("UPDATE pings SET seen = 1 WHERE to_id = ? AND seen = 0").run(Number(to));
      return rows;
    },

    // ---- devices that get push notifications ----
    async savePushSub(studentId, { endpoint, p256dh, auth }, at) {
      // a shared phone belongs to whoever signed in last
      db.prepare("INSERT OR REPLACE INTO push_subs (endpoint, student_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)").run(endpoint, Number(studentId), p256dh, auth, at);
    },
    async pushSubsOf(studentId) {
      return all("SELECT * FROM push_subs WHERE student_id = ? ORDER BY created_at DESC LIMIT 8", Number(studentId));
    },
    async deletePushSub(endpoint, studentId) {
      db.prepare("DELETE FROM push_subs WHERE endpoint = ? AND student_id = ?").run(endpoint, Number(studentId));
    },

    // Live updates go over SSE locally, nothing to publish
    async publishChange() {},
  };
}
