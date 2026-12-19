import crypto from "node:crypto";

export const ALLOWED_DOMAIN = (process.env.ALLOWED_EMAIL_DOMAIN || "iiitnr.edu.in")
  .trim()
  .toLowerCase();

const FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");
const SECURETOKEN_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let certCache = { certs: null, expiresAt: 0 };

export function getSessionSecret() {
  return process.env.SESSION_SECRET || FALLBACK_SECRET;
}

export function parseCookies(req) {
  const raw = req.headers.cookie || "";
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function signToken(payload, maxAgeSeconds = 7 * 24 * 3600) {
  const data = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + maxAgeSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(data)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function getSessionUser(req) {
  const cookies = parseCookies(req);
  return verifyToken(cookies.iiitnr_gym_session);
}

export function isAllowedCollegeEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  return normalized.endsWith(`@${ALLOWED_DOMAIN}`);
}

async function getFirebasePublicCerts() {
  if (certCache.certs && Date.now() < certCache.expiresAt) {
    return certCache.certs;
  }
  const res = await fetch(SECURETOKEN_CERTS_URL);
  if (!res.ok) throw new Error("Failed to fetch Firebase public keys");
  const certs = await res.json();
  const cc = res.headers.get("cache-control") || "";
  const match = cc.match(/max-age=(\d+)/i);
  const maxAge = match ? parseInt(match[1], 10) : 3600;
  certCache = { certs, expiresAt: Date.now() + maxAge * 1000 };
  return certs;
}

// The email a token claims, NOT verified. Only use it to look something up first.
export function emailInToken(idToken) {
  try {
    const payload = JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString("utf8"));
    return String(payload.email || "").toLowerCase();
  } catch {
    return "";
  }
}

export async function verifyFirebaseIdToken(
  idToken,
  expectedProjectId,
  extraAllowedEmails = []
) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) throw new Error("Invalid Firebase ID token format");

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));

  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Unsupported Firebase token algorithm");
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) throw new Error("Unknown Firebase key ID");

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  const valid = verifier.verify(certPem, Buffer.from(sigB64, "base64url"));
  if (!valid) throw new Error("Invalid Firebase token signature");

  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= now) {
    throw new Error("Firebase token expired");
  }
  if (payload.aud !== expectedProjectId) {
    throw new Error("Firebase token project mismatch");
  }
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error("Firebase token issuer mismatch");
  }
  if (!payload.sub) {
    throw new Error("Missing Firebase user ID");
  }
  if (!payload.email || !payload.email_verified) {
    throw new Error("Verified email is required");
  }
  const emailLower = payload.email.toLowerCase();
  const isExtraAdmin = extraAllowedEmails.includes(emailLower);
  if (!isAllowedCollegeEmail(emailLower) && !isExtraAdmin) {
    throw new Error(
      `Only @${ALLOWED_DOMAIN} Google accounts are allowed (got ${payload.email})`
    );
  }

  return {
    sub: payload.sub,
    email: emailLower,
    name: payload.name || emailLower.split("@")[0],
    picture: payload.picture || "",
  };
}
