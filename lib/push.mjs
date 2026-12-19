// Web Push: reaches a phone even when the app is closed.
// Standard protocol, no extra package: message encryption is RFC 8291
// (aes128gcm) and the sender is identified with VAPID, RFC 8292.
import crypto from "node:crypto";

// Only the browsers' own push services, so a made-up address can't make this
// server call anything else
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];
const b64 = (buf) => Buffer.from(buf).toString("base64url");
const unb64 = (s) => Buffer.from(String(s || ""), "base64url");

export function isPushSubscription(sub) {
  try {
    const url = new URL(sub.endpoint);
    return (
      sub.endpoint.length <= 1000 && url.protocol === "https:" && !url.port && !url.username &&
      PUSH_HOSTS.some((h) => h.test(url.hostname)) &&
      unb64(sub.p256dh).length === 65 && unb64(sub.p256dh)[0] === 4 && unb64(sub.auth).length === 16
    );
  } catch {
    return false;
  }
}

// The sender's key pair comes from the login secret, so there is nothing more
// to set up or store. If the secret changes, phones subscribe again by themselves.
const keyCache = new Map();
export function vapidKeys(secret) {
  if (keyCache.has(secret)) return keyCache.get(secret);
  const ecdh = crypto.createECDH("prime256v1");
  for (let i = 0; ; i++) {
    try {
      ecdh.setPrivateKey(Buffer.from(crypto.hkdfSync("sha256", secret, "iiitnr-gym", `web-push-vapid-${i}`, 32)));
      break;
    } catch {
      // outside the curve's range (about 1 in 4 billion): take the next one
    }
  }
  const pub = ecdh.getPublicKey();
  const pad = (b) => Buffer.concat([Buffer.alloc(32 - b.length), b]);
  const signKey = crypto.createPrivateKey({
    format: "jwk",
    key: { kty: "EC", crv: "P-256", d: b64(pad(ecdh.getPrivateKey())), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) },
  });
  const keys = { publicKey: b64(pub), signKey };
  keyCache.set(secret, keys);
  return keys;
}

export function vapidHeader(endpoint, secret, subject) {
  const { publicKey, signKey } = vapidKeys(secret);
  const body =
    b64(JSON.stringify({ typ: "JWT", alg: "ES256" })) + "." +
    b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const sig = crypto.sign("sha256", Buffer.from(body), { key: signKey, dsaEncoding: "ieee-p1363" });
  return `vapid t=${body}.${b64(sig)}, k=${publicKey}`;
}

// `fixed` is only for checking against the RFC's worked example
export function encryptPush(text, sub, fixed = {}) {
  const theirs = unb64(sub.p256dh);
  const ecdh = crypto.createECDH("prime256v1");
  if (fixed.privateKey) ecdh.setPrivateKey(fixed.privateKey);
  else ecdh.generateKeys();
  const ours = ecdh.getPublicKey();
  const salt = fixed.salt || crypto.randomBytes(16);
  const hkdf = (ikm, s, info, len) => Buffer.from(crypto.hkdfSync("sha256", ikm, s, info, len));
  const ikm = hkdf(ecdh.computeSecret(theirs), unb64(sub.auth), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, ours]), 32);
  const cipher = crypto.createCipheriv(
    "aes-128-gcm",
    hkdf(ikm, salt, "Content-Encoding: aes128gcm\0", 16),
    hkdf(ikm, salt, "Content-Encoding: nonce\0", 12)
  );
  const sealed = Buffer.concat([cipher.update(text, "utf8"), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([ours.length]), ours, sealed]);
}

/** Send one message. Returns "ok", "gone" (forget this device) or "failed". */
export async function sendPush(sub, payload, { secret, subject, ttl = 3600, send = fetch }) {
  try {
    const res = await send(sub.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: vapidHeader(sub.endpoint, secret, subject),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(ttl),
        Urgency: "high",
      },
      body: encryptPush(JSON.stringify(payload), sub),
    });
    if (res.ok) return "ok";
    if (res.status === 404 || res.status === 410) return "gone";
    console.error("Push refused:", res.status, (await res.text().catch(() => "")).slice(0, 200));
  } catch (err) {
    console.error("Push failed:", err.message);
  }
  return "failed";
}
