// Hostel gate passes, from the college's own server.
//
// One sign-in for both: the Google token someone signs in here with is also good for the
// college's Firebase project, once the college has added our client ID to it. That gives a
// Firebase token, and the college's server turns that into its own session, exactly as it
// does for its mobile app. Nothing on their server changes.
//
//   GATE_API           https://…/api                 the college's server
//   GATE_FIREBASE_KEY  its Firebase project's web API key
//
// Without both, /gatepass stays a preview. The session is kept sealed in a cookie only this
// server can open; the browser never sees it and nothing about passes is stored here.
import crypto from "node:crypto";

const API = (process.env.GATE_API || "").replace(/\/+$/, "");
const KEY = process.env.GATE_FIREBASE_KEY || "";
export const gateReady = Boolean(API && KEY);

const sealKey = () => crypto.createHash("sha256").update(`gate:${process.env.SESSION_SECRET || "local"}`).digest();
function seal(value) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", sealKey(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}
function open(text) {
  try {
    const b = Buffer.from(text, "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", sealKey(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
  } catch {
    return null;
  }
}

const fail = (status, message) => Object.assign(new Error(message), { status });
async function call(url, options = {}) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(8000) });
  } catch {
    throw fail(502, "The hostel's server isn't answering. Try again in a minute.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(res.status >= 500 ? 502 : res.status, typeof body.error === "string" ? body.error : body.error?.message || "The hostel's server said no.");
  return body;
}
const json = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const collegeLogin = async (firebaseToken) => (await call(`${API}/auth/login`, json({ role: "student", firebaseToken }))).token;

/** At sign-in. Returns the value for the gate cookie. Never throws: the gym must open either way. */
export async function gateSignIn(googleToken, nonce, email) {
  if (!gateReady) return "";
  try {
    const postBody = new URLSearchParams({ id_token: googleToken, providerId: "google.com", nonce }).toString();
    const fb = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${KEY}`, json({ postBody, requestUri: "http://localhost", returnSecureToken: true }));
    return seal({ email, token: await collegeLogin(fb.idToken), refresh: fb.refreshToken });
  } catch (err) {
    console.warn(`Gate sign-in failed: ${err.message}`);
    // Not a hostel student (or switched off there): say that instead of asking them to sign in again
    return seal({ email, refused: err.status === 404 ? "unknown" : err.status === 403 ? "inactive" : "failed" });
  }
}

// Their field names, ours where the two differ
const tidy = (p) => ({
  id: p.id, type: p.type, purpose: p.purpose, location: p.location, createdAt: p.createdAt,
  approvedFrom: p.approvedFrom, approvedTo: p.approvedTo, approved: Boolean(p.approved), isRejected: Boolean(p.isRejected),
  isCancelled: Boolean(p.isCancelled), isLate: Boolean(p.late), scannedOut: p.scannedOut || null, scannedIn: p.scannedIn || null,
});

/** Answers /api/gate...; returns { status, body, cookie? }. `email` is who is signed in here. */
export async function gateApi(method, path, cookie, email, body) {
  if (!gateReady) return { status: 200, body: { mode: "preview" } };
  const s = cookie && open(cookie);
  // Signed in before this existed, or the cookie is somebody else's
  if (!s || s.email !== email) return { status: method === "GET" ? 200 : 401, body: { mode: "signin", error: "Sign in again to open your gate pass." } };
  if (s.refused) return { status: method === "GET" ? 200 : 403, body: { mode: s.refused, error: "The hostel didn't let you in." } };

  let renewed = "";
  const ask = async (url, options = {}) => {
    const go = () => call(`${API}/student${url}`, { ...options, headers: { ...options.headers, Authorization: `Bearer ${s.token}` } });
    try {
      return (await go()).data;
    } catch (err) {
      if (err.status !== 401) throw err;
    }
    // Their sessions also end with every new version of their app: get a fresh one quietly
    const fb = await call(`https://securetoken.googleapis.com/v1/token?key=${KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: s.refresh }).toString(),
    }).catch((err) => {
      throw err.status === 502 ? err : fail(401, "Sign in again to open your gate pass.");
    });
    s.refresh = fb.refresh_token || s.refresh;
    s.token = await collegeLogin(fb.id_token);
    renewed = seal(s);
    return (await go()).data;
  };

  try {
    if (method === "GET" && path === "/") {
      // One after the other: if the session has ended, only the first call renews it
      const start = await ask("/gatepass/preload");
      const [now, all] = await Promise.all([start.gatepassId ? ask(`/gatepass/${encodeURIComponent(start.gatepassId)}`) : null, ask("/gatepass/history")]);
      return { status: 200, cookie: renewed, body: { mode: "live", data: now ? tidy(now) : null, rules: start.gatepassId ? null : start, history: (all || []).filter((p) => p.id !== start.gatepassId).slice(0, 12).map(tidy) } };
    }
    if (method === "POST" && path === "/") {
      const { type, purpose, location, approvedFrom, approvedTo } = body;
      return { status: 200, body: { data: tidy(await ask("/gatepass", json({ type, purpose, location, approvedFrom, approvedTo }))) }, cookie: renewed };
    }
    const cancel = /^\/([\w-]{1,60})\/cancel$/.exec(path);
    if (method === "PUT" && cancel) return { status: 200, body: { data: tidy(await ask(`/gatepass/${cancel[1]}/cancel`, { method: "PUT" })) }, cookie: renewed };
    return { status: 404, body: { error: "Not found" } };
  } catch (err) {
    if (!err.status) throw err;
    if (err.status === 401 && method === "GET") return { status: 200, body: { mode: "signin" } };
    return { status: err.status, body: { error: err.message }, cookie: renewed };
  }
}
