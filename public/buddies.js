// Gym buddies: add friends by roll number, see who's in, ping them and answer back.
import { $, api, escapeHtml, face, icon, notify, onLive, openActionMenu, showDialog, toast, chime, pushState, turnOnPush } from "/shared.js?v=31";
import { mascot } from "/mascot.js?v=23";

const MESSAGES = ["Gym chalein?", "I'm at the gym. Come!", "Leg day today?", "Skipping today? Not allowed."];
const REPLIES = ["On my way!", "Not today"];
const PING_LASTS = 15; // minutes, same as the server: then both sides are back to normal
const first = (name) => String(name).trim().split(/\s+/)[0];
const friend = (id) => friends.find((f) => Number(f.id) === Number(id));
let started = false;
let friends = [];
let known = null; // link id -> status, to notice new requests and accepted ones
let loadedAt = 0;
let waitTimer = null;
let sending = 0; // taps the server hasn't answered yet: the card already shows their result

export function initBuddies() {
  if (started) return;
  started = true;
  $("buddies").classList.remove("hidden");
  load().then(showIfAsked);
  checkPings();
  onLive((reason) => {
    if (reason === "ping" || reason === "poll") checkPings();
    if (["friends", "buddy", "entry", "exit", "force-exit"].includes(reason)) load();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    checkPings();
    if (Date.now() - loadedAt > 15000) load();
  });
  window.addEventListener("hashchange", showIfAsked);
}

// Opened from a notification: go straight to the card
function showIfAsked() {
  if (location.hash === "#buddies") $("buddies").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function load() {
  let fresh;
  try {
    fresh = (await api("/api/friends")).friends;
  } catch {
    return; // offline or signed out mid-way: leave the card as it was
  }
  if (sending) return; // older than what's on screen; the tap reloads when it's done
  friends = fresh;
  loadedAt = Date.now();
  tellNews();
  render();
  // "Pinged" and a ping's message both go by themselves when their time is up
  clearTimeout(waitTimer);
  const waits = friends.flatMap((f) => [f.wait || 0, f.ping ? Math.max(1, PING_LASTS - f.ping.ago) : 0]).filter(Boolean);
  if (waits.length) waitTimer = setTimeout(load, Math.min(...waits) * 60000 + 2000);
}

function tellNews() {
  const now = new Map(friends.map((f) => [String(f.link_id), f.status]));
  if (known) {
    for (const f of friends) {
      const was = known.get(String(f.link_id));
      if (f.status === "incoming" && !was) notify({ title: `${f.name} wants to be gym buddies`, body: "Accept it on Home.", tag: `friend-${f.link_id}`, sound: "ping", pushed: true });
      if (f.status === "friend" && was === "outgoing") notify({ title: `${f.name} is your gym buddy now`, body: "Ping them when you're going.", tag: `buddy-${f.link_id}`, sound: "ping", pushed: true });
    }
  }
  known = now;
}

const agoText = (min) => (min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`);

function row(f) {
  const name = escapeHtml(f.name);
  const link = escapeHtml(String(f.link_id));
  const status =
    f.status === "incoming" ? "Wants to be gym buddies" : f.status === "outgoing" ? "Waiting for them to accept" : f.inside ? `<b class="bd-in">In the gym</b>` : "Not in now";
  const actions =
    f.status === "incoming"
      ? `<button type="button" class="bd-ghost" data-remove="${link}" aria-label="Decline ${name}">${icon("x")}</button>
         <button type="button" class="bd-yes" data-accept="${link}" data-name="${name}">Accept</button>`
      : f.status === "outgoing"
      ? `<button type="button" class="bd-ghost" data-remove="${link}" aria-label="Cancel the request to ${name}">Cancel</button>`
      : `${f.wait
          ? `<button type="button" class="bd-sent" disabled title="You can ping again in ${f.wait} min">${icon("check")}<span>Pinged</span></button>`
          : `<button type="button" class="bd-ping" data-ping="${Number(f.id)}" aria-label="Ping ${name}">${icon("bell")}<span>Ping</span></button>`}
         <button type="button" class="bd-more" data-more="${link}" data-name="${name}" aria-label="More for ${name}">${icon("dots")}</button>`;
  const asks = f.ping && !f.ping.answered;
  const bubble = f.ping
    ? `<div class="bd-said ${asks ? "new" : ""}"><p>${escapeHtml(f.ping.message)}<small>${agoText(f.ping.ago)}</small></p>${
        asks ? `<div class="bd-replies">${REPLIES.map((r) => `<button type="button" data-reply="${Number(f.id)}" data-text="${escapeHtml(r)}">${escapeHtml(r)}</button>`).join("")}</div>` : ""
      }</div>`
    : "";
  return `<li class="bd-${f.status} ${f.inside ? "is-in" : ""} ${f.justSent ? "just-sent" : ""}">${face(f.name, f.photo)}<div class="who"><strong>${name}</strong><span>${status}</span></div><div class="bd-actions">${actions}</div>${bubble}</li>`;
}

function render() {
  const mine = friends.filter((f) => f.status === "friend");
  const inside = mine.filter((f) => f.inside);
  const asking = friends.filter((f) => f.status === "incoming").length;
  $("buddiesSub").textContent = asking
    ? `${asking} new ${asking === 1 ? "request" : "requests"}`
    : inside.length
    ? inside.length === 1
      ? `${first(inside[0].name)} is in the gym now`
      : `${first(inside[0].name)} and ${inside.length - 1} more are in the gym now`
    : mine.length
    ? "Nobody's in yet. Be the one who asks."
    : "Nobody should lift alone";
  $("buddies").classList.toggle("is-empty", !friends.length);
  $("buddyList").innerHTML = friends.length
    ? friends.map(row).join("")
    : `<li class="bd-empty"><span class="bd-crew" aria-hidden="true">${mascot("cheer", { who: "disk", size: 104 })}${mascot("cheer", { who: "sip", size: 104 })}</span>
         <p>See when your friends are in, and ping them when you're going.</p>
         <button type="button" class="bd-yes" data-open>Add your first buddy</button></li>`;
  renderPush();
}

// Without this a ping only shows while the app is open, so offer it right here
function renderPush() {
  const el = $("buddyPush");
  const s = pushState();
  const iphone = s === "none" && /iphone|ipad|ipod/i.test(navigator.userAgent);
  el.classList.toggle("hidden", !friends.length || s === "on" || (s === "none" && !iphone));
  el.innerHTML = `${icon("bell")}<p>${
    s === "blocked"
      ? "<strong>Notifications are blocked</strong>Allow them for this site in your browser's settings to get pings."
      : iphone
      ? "<strong>Get pings on your iPhone</strong>Add the app to your Home Screen, then open it from there."
      : "<strong>Don't miss a ping</strong>Get notified even when the app is closed."
  }</p>${s === "off" ? `<button type="button" id="buddyPushOn">Turn on</button>` : ""}`;
}
$("buddyPush")?.addEventListener("click", async (e) => {
  const b = e.target.closest("#buddyPushOn");
  if (!b) return;
  b.disabled = true;
  try {
    if ((await turnOnPush()) === "on") toast("Pings will reach you even when the app is closed", "ok", "Notifications are on");
  } catch (err) {
    toast(err.message, "error");
  }
  renderPush();
});

// ---- Add a friend ----
function openForm(open) {
  $("buddyAddForm").classList.toggle("hidden", !open);
  $("buddyAddBtn").setAttribute("aria-expanded", String(open));
  $("buddies").classList.toggle("is-adding", open);
  $("buddyErr").textContent = "";
  if (open) $("buddyRoll").focus();
}
$("buddyAddBtn")?.addEventListener("click", () => openForm($("buddyAddForm").classList.contains("hidden")));
$("buddyRoll")?.addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 9);
  $("buddyErr").textContent = "";
});
$("buddyAddForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button");
  if ($("buddyRoll").value.length !== 9) {
    $("buddyErr").textContent = "A roll number has 9 digits.";
    return $("buddyRoll").focus();
  }
  btn.disabled = true;
  try {
    const res = await api("/api/friends", { method: "POST", body: JSON.stringify({ roll_no: $("buddyRoll").value }) });
    $("buddyRoll").value = "";
    openForm(false);
    chime("ok");
    if (res.accepted) toast(`You and ${first(res.name)} can ping each other now`, "ok", "Gym buddies!");
    else toast(`${first(res.name)} has to accept it`, "ok", "Request sent");
    await load();
  } catch (err) {
    $("buddyErr").textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// ---- The list ----
$("buddyList")?.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if ("open" in d) return openForm(true);
  if (d.ping) return openPing(friend(d.ping));
  if (d.more) {
    return openActionMenu(b, [{ label: "Remove buddy", icon: "trash", tone: "danger", onClick: () => removeBuddy(d.more, d.name) }]);
  }
  if (d.reply) return sendPing(friend(d.reply), d.text);
  const f = friends.find((x) => String(x.link_id) === (d.accept || d.remove));
  if (!f) return;
  if (d.accept) {
    known?.set(d.accept, "friend");
    chime("ok");
    toast(`You and ${first(f.name)} can ping each other now`, "ok", "Gym buddies!");
    return now(
      () => Object.assign(f, { status: "friend", wait: 0, ping: null }),
      () => api(`/api/friends/${encodeURIComponent(d.accept)}/accept`, { method: "POST" })
    );
  }
  now(
    () => (friends = friends.filter((x) => x !== f)),
    () => api(`/api/friends/${encodeURIComponent(d.remove)}`, { method: "DELETE" })
  );
});

// Show the result of a tap at once, then tell the server. If it says no, the
// card goes back to the truth and says why.
async function now(change, request) {
  sending++;
  change();
  render();
  try {
    return await request();
  } catch (err) {
    toast(err.message, "error");
  } finally {
    sending--;
    if (!sending) load();
  }
}

async function removeBuddy(link, name) {
  const ok = await showDialog({ title: `Remove ${first(name)}?`, message: "You'll stop seeing each other in the gym, and can't ping each other.", icon: "trash", tone: "danger", confirmText: "Remove" });
  if (!ok) return;
  try {
    await api(`/api/friends/${encodeURIComponent(link)}`, { method: "DELETE" });
  } catch (err) {
    toast(err.message, "error");
  }
  load();
}

async function sendPing(to, message) {
  if (!to || to.wait) return; // a second tap on the way out
  chime("ping");
  navigator.vibrate?.(30);
  toast(message, "ok", `Pinged ${first(to.name)}`);
  const res = await now(
    () => {
      Object.assign(to, { wait: PING_LASTS, justSent: true });
      if (to.ping) to.ping.answered = true;
    },
    () => api("/api/friends/ping", { method: "POST", body: JSON.stringify({ to: to.id, message }) })
  );
  if (res && !res.devices) toast("They'll see it when they open the app", "ok", `Pinged ${first(to.name)}`);
}

// ---- Ping: pick a line, one tap sends it ----
function openPing(to) {
  if (!to || document.querySelector(".bd-sheet")) return;
  const before = document.activeElement;
  const wrap = document.createElement("div");
  wrap.className = "dlg bd-sheet";
  wrap.innerHTML = `
    <div class="dlg-backdrop"></div>
    <div class="bs-panel" role="dialog" aria-modal="true" aria-labelledby="bsTitle">
      <button type="button" class="bs-x" aria-label="Close">${icon("x")}</button>
      <div class="bs-who">${face(to.name, to.photo)}<div><h3 id="bsTitle">Ping ${escapeHtml(first(to.name))}</h3><p>${to.inside ? "In the gym right now" : "Tap a line to send it"}</p></div></div>
      <div class="bs-lines">${MESSAGES.map((m, i) => `<button type="button" data-say="${i}" style="--i:${i}">${escapeHtml(m)}</button>`).join("")}</div>
    </div>`;
  document.body.appendChild(wrap);
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    wrap.classList.remove("open");
    setTimeout(() => wrap.remove(), 350);
    before?.focus?.({ preventScroll: true });
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      return close();
    }
    if (e.key !== "Tab") return;
    const stops = [...wrap.querySelectorAll("button")];
    const edge = e.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement === edge) {
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0]).focus();
    }
  };
  document.addEventListener("keydown", onKey, true);
  wrap.querySelector(".dlg-backdrop").addEventListener("click", close);
  wrap.querySelector(".bs-x").addEventListener("click", close);
  wrap.querySelector(".bs-lines").addEventListener("click", (e) => {
    const b = e.target.closest("[data-say]");
    if (!b || wrap.classList.contains("sending")) return;
    wrap.classList.add("sending");
    b.classList.add("go");
    sendPing(to, MESSAGES[Number(b.dataset.say)]);
    setTimeout(close, 170); // long enough to see the line take off
  });
  requestAnimationFrame(() => wrap.classList.add("open"));
  setTimeout(() => wrap.querySelector("[data-say]").focus({ preventScroll: true }), 60);
}

// ---- Someone pinged me ----
// With push on and the app in the background, the service worker tells them;
// the ping stays unread here until they come back.
let checking = false;
async function checkPings() {
  if (checking || (document.hidden && pushState() === "on")) return;
  checking = true;
  try {
    const { pings } = await api("/api/pings");
    for (const p of pings) await notify({ title: `${first(p.from)}: ${p.message}`, body: "From your gym buddy", tag: `ping-${p.id}`, sound: "ping", pushed: true });
    if (pings.length) load();
  } catch {
    // offline: try again on the next change
  } finally {
    checking = false;
  }
}
