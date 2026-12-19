// Live store: Cloud Firestore through the Firebase Admin SDK.
// Used when FIREBASE_SERVICE_ACCOUNT is set (the JSON key, raw or base64).
//
// Layout
//   students/{id}   member, plus is_inside / total_visits / last_visit kept up to date
//   visits/{id}     one gym visit, with the member's roll_no / name / branch / gender copied in
//   config/settings all settings as one document
//   meta/counters   next numeric ids (the app's URLs use numbers)
//   meta/live       touched on every change; pages listen to it for live updates
//
// Every query here uses only single-field indexes, so nothing has to be set up
// in the Firebase console beyond creating the database.
import crypto from "node:crypto";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { initializeFirestore, FieldValue } from "firebase-admin/firestore";
import { DEFAULT_SETTINGS, STUDENT_FIELDS, matchesQuery } from "../util.mjs";

const STUDENT_DEFAULTS = {
  email: "", phone: "", branch: "", google_sub: "", role: "student", gender: "",
  is_banned: 0, ban_reason: "", onboarded_at: "", goal: "", experience: "", weekly_target: 3, training_days: "",
  member_type: "student", photo: "",
};
const VISIT_COPY = ["roll_no", "name", "branch", "gender", "member_type"];
// Upper bound on visits read for a search or export with no date picked
const SCAN_CAP = 5000;

function readServiceAccount() {
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const parsed = JSON.parse(json);
  if (parsed.private_key) parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
  return parsed;
}

function localStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function createStore() {
  // Tests run against the local Firestore emulator, which needs no key
  const emulator = process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_SERVICE_ACCOUNT;
  const app =
    getApps()[0] ||
    initializeApp(
      emulator
        ? { projectId: process.env.FIREBASE_PROJECT_ID || "demo-iiitnr-gym" }
        : { credential: cert(readServiceAccount()) }
    );
  const fs = initializeFirestore(app, { preferRest: true });
  fs.settings({ ignoreUndefinedProperties: true });

  const students = fs.collection("students");
  const visits = fs.collection("visits");
  const friends = fs.collection("friends");
  const pings = fs.collection("pings");
  const pushSubs = fs.collection("pushSubs"); // one per device; the id is a hash of its address
  const subRef = (endpoint) => pushSubs.doc(crypto.createHash("sha256").update(String(endpoint)).digest("hex"));
  // One document per pair of friends, whoever asked first
  const pairKey = (a, b) => [Number(a), Number(b)].sort((x, y) => x - y).join("_");
  const settingsRef = fs.doc("config/settings");
  const countersRef = fs.doc("meta/counters");
  const liveRef = fs.doc("meta/live");

  const data = (snap) => (snap.exists ? snap.data() : null);
  const first = (qs) => (qs.empty ? null : qs.docs[0].data());
  const rows = (qs) => qs.docs.map((d) => d.data());
  const byIdDesc = (a, b) => b.id - a.id;

  async function nextId(name) {
    return fs.runTransaction(async (t) => {
      const snap = await t.get(countersRef);
      const n = (snap.exists ? snap.get(name) || 0 : 0) + 1;
      t.set(countersRef, { [name]: n }, { merge: true });
      return n;
    });
  }

  // Write a list of operations in chunks under Firestore's 500-per-batch limit
  async function inBatches(refs, apply) {
    for (let i = 0; i < refs.length; i += 400) {
      const batch = fs.batch();
      refs.slice(i, i + 400).forEach((ref) => apply(batch, ref));
      await batch.commit();
    }
  }

  // Settings change rarely and are read on every request: keep them briefly
  let settingsCache = null;
  let settingsAt = 0;

  const getStudent = async (id) => data(await students.doc(String(id)).get());
  const getVisit = async (id) => data(await visits.doc(String(id)).get());

  return {
    kind: "firestore",

    // ---- settings ----
    async getSettingsRaw() {
      if (settingsCache && Date.now() - settingsAt < 5000) return settingsCache;
      const stored = data(await settingsRef.get()) || {};
      const missing = Object.fromEntries(Object.entries(DEFAULT_SETTINGS).filter(([k]) => stored[k] === undefined));
      if (Object.keys(missing).length) await settingsRef.set(missing, { merge: true });
      settingsCache = { ...stored, ...missing };
      settingsAt = Date.now();
      return settingsCache;
    },
    async setSettings(obj) {
      const clean = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, String(v)]));
      await settingsRef.set(clean, { merge: true });
      settingsCache = null;
    },

    // ---- students ----
    getStudent,
    async findStudentForUser(sub, email) {
      if (sub) {
        const bySub = first(await students.where("google_sub", "==", sub).limit(1).get());
        if (bySub) return bySub;
      }
      const lc = String(email || "").toLowerCase();
      return lc ? first(await students.where("email_lc", "==", lc).limit(1).get()) : null;
    },
    async findStudentByRoll(roll) {
      return roll ? first(await students.where("roll_no", "==", roll).limit(1).get()) : null;
    },
    async findStudentByToken(token) {
      return token ? first(await students.where("qr_token", "==", token).limit(1).get()) : null;
    },
    async findStudentByEmail(email) {
      const lc = String(email || "").toLowerCase();
      return lc ? first(await students.where("email_lc", "==", lc).limit(1).get()) : null;
    },
    async insertStudent(fields) {
      const id = await nextId("students");
      const doc = { ...STUDENT_DEFAULTS, id, created_at: localStamp(), is_inside: 0, total_visits: 0, last_visit: null };
      for (const k of STUDENT_FIELDS) if (fields[k] !== undefined) doc[k] = fields[k];
      doc.email_lc = String(doc.email || "").toLowerCase();
      await students.doc(String(id)).set(doc);
      return doc;
    },
    async updateStudent(id, fields) {
      const before = await getStudent(id);
      if (!before) return null;
      const patch = {};
      for (const k of STUDENT_FIELDS) if (fields[k] !== undefined) patch[k] = fields[k];
      if (patch.email !== undefined) patch.email_lc = String(patch.email || "").toLowerCase();
      if (Object.keys(patch).length) await students.doc(String(id)).update(patch);

      // Keep the copy on their visits in step when the name, roll or hours change
      const copy = {};
      for (const k of VISIT_COPY) if (patch[k] !== undefined && patch[k] !== before[k]) copy[k] = patch[k];
      if (Object.keys(copy).length) {
        const theirs = await visits.where("student_id", "==", Number(id)).get();
        await inBatches(theirs.docs.map((d) => d.ref), (b, ref) => b.update(ref, copy));
      }
      return { ...before, ...patch };
    },
    async deleteStudent(id) {
      const ref = students.doc(String(id));
      if (!(await ref.get()).exists) return false;
      const theirs = await visits.where("student_id", "==", Number(id)).get();
      await inBatches(theirs.docs.map((d) => d.ref), (b, r) => b.delete(r));
      const devices = await pushSubs.where("student_id", "==", Number(id)).get();
      await inBatches(devices.docs.map((d) => d.ref), (b, r) => b.delete(r));
      await ref.delete();
      return true;
    },
    async listStudents(q) {
      return rows(await students.get())
        .filter((r) => matchesQuery(r, q))
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
    },
    async countStudents() {
      return (await students.count().get()).data().count;
    },
    async countBanned() {
      return (await students.where("is_banned", "==", 1).count().get()).data().count;
    },

    // ---- visits ----
    getVisit,
    async openVisitFor(studentId) {
      const open = rows(
        await visits.where("student_id", "==", Number(studentId)).where("exit_time", "==", null).get()
      );
      return open.sort(byIdDesc)[0] || null;
    },
    async insertVisit(student, entryTime, method) {
      const id = await nextId("visits");
      const visit = {
        id,
        student_id: student.id,
        entry_time: entryTime,
        exit_time: null,
        duration_minutes: null,
        entry_method: method,
        exit_method: null,
      };
      for (const k of VISIT_COPY) visit[k] = student[k] ?? "";
      const batch = fs.batch();
      batch.set(visits.doc(String(id)), visit);
      batch.update(students.doc(String(student.id)), {
        is_inside: 1,
        last_visit: entryTime,
        total_visits: FieldValue.increment(1),
      });
      await batch.commit();
      return visit;
    },
    async closeVisit(visit, exitTime, duration, method) {
      const patch = { exit_time: exitTime, duration_minutes: duration, exit_method: method };
      const batch = fs.batch();
      batch.update(visits.doc(String(visit.id)), patch);
      batch.update(students.doc(String(visit.student_id)), { is_inside: 0 });
      await batch.commit();
      return { ...visit, ...patch };
    },
    async insideVisits() {
      return rows(await visits.where("exit_time", "==", null).get()).sort((a, b) =>
        String(b.entry_time).localeCompare(String(a.entry_time))
      );
    },
    async countInside() {
      return (await visits.where("exit_time", "==", null).count().get()).data().count;
    },
    async recentVisits(limit) {
      return rows(await visits.orderBy("id", "desc").limit(limit).get());
    },
    // Every visit from one day up to (not including) another: "YYYY-MM-DD"
    async visitsBetween(from, to) {
      return rows(await visits.where("entry_time", ">=", from).where("entry_time", "<", to).get());
    },
    async visitsOnDay(day) {
      return rows(
        await visits.where("entry_time", ">=", day).where("entry_time", "<", `${day}\uf8ff`).get()
      ).sort(byIdDesc);
    },
    async queryVisits({ q = "", status = "all", date = "", limit = 0 } = {}) {
      let list;
      if (date) {
        list = rows(await visits.where("entry_time", ">=", date).where("entry_time", "<", `${date}\uf8ff`).get());
      } else if (status === "inside") {
        list = rows(await visits.where("exit_time", "==", null).get());
      } else {
        const take = q || status === "completed" || !limit ? SCAN_CAP : limit;
        list = rows(await visits.orderBy("id", "desc").limit(take).get());
      }
      list = list
        .filter((v) => (status === "inside" ? !v.exit_time : status === "completed" ? Boolean(v.exit_time) : true))
        .filter((v) => matchesQuery(v, q))
        .sort(byIdDesc);
      return limit ? list.slice(0, limit) : list;
    },
    async visitsForStudent(studentId) {
      return rows(await visits.where("student_id", "==", Number(studentId)).get())
        .map(({ id, entry_time, exit_time, duration_minutes }) => ({ id, entry_time, exit_time, duration_minutes }))
        .sort((a, b) => String(b.entry_time).localeCompare(String(a.entry_time)));
    },

    // Pages listen to this one document and reload when it changes
    // ---- friends and pings ----
    async friendLinksOf(id) {
      const [a, b] = await Promise.all([
        friends.where("from_id", "==", Number(id)).get(),
        friends.where("to_id", "==", Number(id)).get(),
      ]);
      const withId = (qs) => qs.docs.map((d) => ({ id: d.id, ...d.data() }));
      return [...withId(a), ...withId(b)];
    },
    async friendLinkBetween(x, y) {
      const doc = await friends.doc(pairKey(x, y)).get();
      return doc.exists ? { id: doc.id, ...doc.data() } : null;
    },
    async addFriendLink(from, to) {
      const link = { from_id: Number(from), to_id: Number(to), status: "pending", created_at: new Date().toISOString() };
      await friends.doc(pairKey(from, to)).create(link);
      return { id: pairKey(from, to), ...link };
    },
    async getFriendLink(id) {
      const doc = await friends.doc(String(id)).get();
      return doc.exists ? { id: doc.id, ...doc.data() } : null;
    },
    async acceptFriendLink(id) {
      await friends.doc(String(id)).update({ status: "accepted" });
    },
    async deleteFriendLink(id) {
      await friends.doc(String(id)).delete();
    },
    // { id, saved }: the id straight away, and a promise for the save
    addPing(from, to, message, at) {
      const ref = pings.doc();
      // The latest ping each way also sits on the friendship, so the buddy list needs no extra reads
      const batch = fs.batch();
      batch.set(ref, { from_id: Number(from), to_id: Number(to), message, created_at: at, seen: 0 });
      batch.update(friends.doc(pairKey(from, to)), { [`pings.${Number(from)}`]: { message, at } });
      return { id: ref.id, saved: batch.commit() };
    },
    async lastPing(from, to) {
      const snap = await pings.where("from_id", "==", Number(from)).where("to_id", "==", Number(to)).get();
      return rows(snap).sort((p, q) => String(q.created_at).localeCompare(String(p.created_at)))[0] || null;
    },
    async takeUnseenPings(to) {
      const snap = await pings.where("to_id", "==", Number(to)).where("seen", "==", 0).get();
      if (!snap.empty) await inBatches(snap.docs.map((d) => d.ref), (b, ref) => b.update(ref, { seen: 1 }));
      return snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((p, q) => String(p.created_at).localeCompare(String(q.created_at)));
    },

    // ---- devices that get push notifications ----
    async savePushSub(studentId, { endpoint, p256dh, auth }, at) {
      // a shared phone belongs to whoever signed in last
      await subRef(endpoint).set({ endpoint, student_id: Number(studentId), p256dh, auth, created_at: at });
    },
    async pushSubsOf(studentId) {
      return rows(await pushSubs.where("student_id", "==", Number(studentId)).get())
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, 8);
    },
    async deletePushSub(endpoint, studentId) {
      const doc = await subRef(endpoint).get();
      if (doc.exists && doc.get("student_id") === Number(studentId)) await doc.ref.delete();
    },

    async publishChange(reason) {
      await liveRef.set({ ts: Date.now(), reason });
    },
  };
}
