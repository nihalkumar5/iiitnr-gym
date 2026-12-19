// Hostel gate passes: asking to go home or out for the day, and the QR the gate scans.
//
// The real passes live on the college's own server, which doesn't take requests from
// this app yet. Until it does, only a made-up copy is here, for building and showing the
// screens on a computer: GATE_DEMO=1, never on Vercel. The gate would not accept its QR.
//
// The answers have the same shape as the college's API (/student/gatepass/...), so
// connecting means replacing `sample` with calls to it, not rewriting the screens.
import crypto from "node:crypto";

export const gateIsSample = process.env.GATE_DEMO === "1" && !process.env.VERCEL;
export const gateReady = () => gateIsSample;

const RULES = { allowDailyPass: true, allowHomePass: true, gatepassApplyStartTime: "06:00", gatepassApplyEndTime: "23:30", gatepassScanEndTime: "22:00" };
const DAY = 86_400_000;
const people = new Map(); // who -> passes, newest first

function passesOf(who) {
  if (!people.has(who)) {
    const ago = (d, h = 0) => new Date(Date.now() - d * DAY + h * 3_600_000).toISOString();
    const old = (type, purpose, location, from, to, more = {}) => ({
      id: crypto.randomUUID(), type, purpose, location, approvedFrom: from, approvedTo: to, createdAt: from,
      approved: true, isRejected: false, isCancelled: false, outNow: false, isLate: false, scannedOut: from, scannedIn: to, ...more,
    });
    people.set(who, [
      old("daily", "Shopping", "City Centre Mall", ago(6), ago(6, 4)),
      old("home", "Diwali at home", "Bhilai", ago(42), ago(37)),
      old("daily", "Doctor", "AIIMS Raipur", ago(55), ago(55, 6), { isLate: true }),
    ]);
  }
  return people.get(who);
}
const bad = (message) => Object.assign(new Error(message), { status: 400 });
const over = (p) => p.isCancelled || p.isRejected || p.scannedIn || (!p.scannedOut && new Date(p.approvedTo) < new Date());
const text = (v, what) => {
  const s = String(v || "").trim().slice(0, 120);
  if (!s) throw bad(`Write ${what}`);
  return s;
};

const sample = {
  preload(who) {
    const all = passesOf(who);
    const recent = (key) => [...new Set(all.map((p) => p[key]))].slice(0, 4);
    return { ...RULES, recentReasons: recent("purpose"), recentLocations: recent("location") };
  },
  current: (who) => passesOf(who).find((p) => !over(p)) || null,
  history: (who) => passesOf(who).filter(over),
  create(who, body) {
    if (this.current(who)) throw bad("You already have a pass open");
    if (!["home", "daily"].includes(body.type)) throw bad("Choose a home pass or a day pass");
    const from = new Date(body.approvedFrom);
    const to = new Date(body.approvedTo);
    if (!(from < to) || to < new Date()) throw bad("Check the dates: you can't be back before you leave");
    if (to - from > 32 * DAY) throw bad("A pass can be for 30 days at most");
    const pass = {
      id: crypto.randomUUID(), type: body.type, purpose: text(body.purpose, "why you're going"), location: text(body.location, "where you're going"),
      approvedFrom: from.toISOString(), approvedTo: to.toISOString(), createdAt: new Date().toISOString(),
      approved: false, isRejected: false, isCancelled: false, outNow: false, isLate: false, scannedOut: null, scannedIn: null,
    };
    passesOf(who).unshift(pass);
    return pass;
  },
  cancel(who, id) {
    const p = passesOf(who).find((x) => x.id === id);
    if (!p || over(p) || p.scannedOut) throw bad("This pass can't be cancelled now");
    p.isCancelled = true;
    return p;
  },
  // What the warden and the gate would do
  act(who, act) {
    const p = this.current(who);
    const now = new Date().toISOString();
    if (act === "approve" && p && !p.approved) Object.assign(p, { approved: true, approvedAt: now });
    else if (act === "reject" && p && !p.approved) p.isRejected = true;
    else if (act === "out" && p?.approved && !p.scannedOut) Object.assign(p, { scannedOut: now, outNow: true });
    else if (act === "late" && p?.outNow) p.approvedTo = new Date(Date.now() - 25 * 60_000).toISOString();
    else if (act === "in" && p?.outNow) Object.assign(p, { scannedIn: now, outNow: false, isLate: new Date(p.approvedTo) < new Date() });
    else throw bad("Not at this step");
    return p;
  },
};

/** Answers /api/gate/...; returns [status, body]. `who` is the signed-in student's id. */
export function gateApi(method, path, who, body) {
  if (!gateReady()) return [404, { error: "Gate passes aren't connected here yet" }];
  try {
    if (method === "GET" && path === "/now") return [200, { data: sample.current(who), rules: sample.preload(who), history: sample.history(who), sample: gateIsSample }];
    if (method === "POST" && path === "/") return [200, { data: sample.create(who, body) }];
    const cancel = /^\/([\w-]{36})\/cancel$/.exec(path);
    if (method === "PUT" && cancel) return [200, { data: sample.cancel(who, cancel[1]) }];
    if (method === "POST" && path === "/sample") return [200, { data: sample.act(who, body.act) }];
    return [404, { error: "Not found" }];
  } catch (err) {
    if (!err.status) throw err;
    return [err.status, { error: err.message }];
  }
}
