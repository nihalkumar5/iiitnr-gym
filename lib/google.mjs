// Sign in with Google, straight with Google: no pop-up window, no third-party
// page in between. Google sends back a signed ID token; it is checked here.
//
// Two ways in, one token:
//   same screen   the browser's own account sheet over our page (/student.js)
//   same tab      /api/auth/google/start -> Google -> /__/auth/handler
// The second needs nothing from the browser but cookies, so it is what
// everything falls back to.
import crypto from "node:crypto";

const CERTS_URL = "https://www.googleapis.com/oauth2/v1/certs";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const SLACK = 60; // seconds of clock difference to forgive

let certs = null;
let certsUntil = 0;
async function googleCerts(fresh = false) {
  if (!fresh && certs && Date.now() < certsUntil) return certs;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw new Error("Couldn't reach Google. Try again.");
  const age = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") || "")?.[1] || 3600);
  certs = await res.json();
  certsUntil = Date.now() + age * 1000;
  return certs;
}

const part = (s) => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

/** Checks a Google ID token and returns who it is. Throws when anything is off. */
export async function verifyGoogleIdToken(token, { clientId, nonce }) {
  const bits = String(token || "").split(".");
  if (bits.length !== 3) throw new Error("Google's answer was incomplete. Try again.");
  let header;
  let who;
  try {
    header = part(bits[0]);
    who = part(bits[1]);
  } catch {
    throw new Error("Google's answer was incomplete. Try again.");
  }
  if (header.alg !== "RS256" || !header.kid) throw new Error("Google's answer wasn't signed properly.");
  const pem = (await googleCerts())[header.kid] || (await googleCerts(true))[header.kid];
  const genuine = pem && crypto.createVerify("RSA-SHA256").update(`${bits[0]}.${bits[1]}`).verify(pem, Buffer.from(bits[2], "base64url"));
  if (!genuine) throw new Error("Google's answer wasn't signed properly.");

  const now = Math.floor(Date.now() / 1000);
  if (!ISSUERS.has(who.iss) || !clientId || who.aud !== clientId) throw new Error("That sign-in was for another app.");
  if (!who.exp || who.exp < now - SLACK) throw new Error("That took too long. Try again.");
  // The nonce ties the answer to the browser that asked, so nobody can hand you theirs
  if (!nonce || who.nonce !== nonce) throw new Error("That sign-in started somewhere else. Try again.");
  if (!who.sub || !who.email || who.email_verified !== true) throw new Error("Google hasn't verified that email.");
  return { sub: who.sub, email: String(who.email).toLowerCase(), name: who.name || String(who.email).split("@")[0], picture: who.picture || "" };
}

export function googleStartUrl({ clientId, redirectUri, nonce, hd }) {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "id_token",
    response_mode: "fragment",
    scope: "openid email profile",
    nonce,
    prompt: "select_account",
  });
  if (hd) q.set("hd", hd);
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

// Google comes back here with the token after the #, which never reaches a
// server by itself: this page hands it over, then opens the app.
export const CALLBACK_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="referrer" content="no-referrer" /><title>Signing you in</title>
<style>
html,body{height:100%;margin:0}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;background:#14161d;color:#fff;font:800 1.7rem/1.1 "Bricolage Grotesque",system-ui,sans-serif;letter-spacing:-.045em}
img{width:180px;height:180px;animation:lift 1s cubic-bezier(.5,0,.3,1) infinite alternate}
@keyframes lift{to{transform:translateY(-12px)}}
@media (prefers-reduced-motion:reduce){img{animation:none}}
</style></head><body><img src="/pass.svg" alt="" /><span role="status">Signing you in&hellip;</span>
<script>
(function () {
  var q = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname); // the token doesn't stay in the address
  function home(problem) {
    try { if (problem) sessionStorage.setItem("signInProblem", problem); } catch (e) {}
    var to = "/";
    try { if (!problem && sessionStorage.getItem("afterSignIn") === "/gatepass") to = "/gatepass"; sessionStorage.removeItem("afterSignIn"); } catch (e) {}
    location.replace(to);
  }
  if (q.get("error")) return home(q.get("error") === "access_denied" ? "Sign-in was cancelled." : "Google couldn't sign you in (" + q.get("error").slice(0, 60) + ").");
  if (!q.get("id_token")) return home("Google's answer was incomplete. Try again.");
  fetch("/api/auth/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: q.get("id_token"), way: "tab" }) })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) {
      if (!r.ok) return home(d.error || "Sign-in failed. Try again.");
      try { localStorage.removeItem("signedOut"); } catch (e) {}
      home();
    }); })
    .catch(function () { home("No internet just then. Try again."); });
})();
</script></body></html>`;
