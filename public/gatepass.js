import { $, api, escapeHtml, icon, initShell, showDialog, toast } from "/shared.js?v=32";

// Hostel gate pass: ask, wait for the warden, show the QR at the gate, come back.
//
// The passes are the college's: our server asks theirs (lib/gate.mjs). Until that is
// switched on, `preview` below plays the other side with one made-up pass in this tab,
// the screen says so, and its QR is stamped.
const root = $("gpRoot");
const COLLEGE_APP = "https://iiitnr-app.iiitnr.ac.in/";
const DAY = 86_400_000;
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (key, h, m) => {
  const [y, mo, d] = key.split("-").map(Number);
  return new Date(y, mo - 1, d, h, m);
};
const minutes = (hhmm) => (/^\d{1,2}:\d{2}$/.test(hhmm || "") ? Number(hhmm.split(":")[0]) * 60 + Number(hhmm.split(":")[1]) : null);
const clock = (d) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
const clockOf = (hhmm) => clock(new Date(2000, 0, 1, 0, minutes(hhmm)));
const day = (d) => {
  const diff = Math.round((at(dayKey(d), 0, 0) - at(dayKey(new Date()), 0, 0)) / DAY);
  return diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
};
const typeName = (t) => (t === "home" ? "Home pass" : "Day pass");
const pax = (pose) => `<img src="/rep/pax-${pose}.webp" alt="" />`; // the gate pass's own character: a suitcase on its way home

const preview = {
  read() {
    try {
      return JSON.parse(sessionStorage.getItem("gatePreview")) || [];
    } catch {
      return [];
    }
  },
  save(all) {
    sessionStorage.setItem("gatePreview", JSON.stringify(all));
  },
  now() {
    const all = this.read();
    const over = (p) => p.isCancelled || p.isRejected || p.scannedIn;
    return {
      data: all.find((p) => !over(p)) || null,
      history: all.filter(over),
      rules: { allowDailyPass: true, allowHomePass: true, gatepassApplyStartTime: null, gatepassApplyEndTime: null, gatepassScanEndTime: "22:00", recentReasons: [], recentLocations: [] },
    };
  },
  ask(pass) {
    this.save([{ id: `${Date.now()}`, createdAt: new Date().toISOString(), approved: false, isRejected: false, isCancelled: false, isLate: false, scannedOut: null, scannedIn: null, ...pass }, ...this.read()]);
  },
  // What the student, the warden and the gate do to it
  act(what) {
    const all = this.read();
    const p = all.find((x) => x.id === this.now().data?.id);
    if (!p) return;
    const now = new Date();
    if (what === "cancel") p.isCancelled = true;
    if (what === "approve") p.approved = true;
    if (what === "reject") p.isRejected = true;
    if (what === "out") p.scannedOut = now.toISOString();
    if (what === "late") p.approvedTo = new Date(now - 25 * 60_000).toISOString();
    if (what === "in") Object.assign(p, { scannedIn: now.toISOString(), isLate: new Date(p.approvedTo) < now });
    this.save(all);
  },
};

let data = null;
let shown = ""; // what is on screen, so a refresh in the background doesn't wipe a half-filled form
let busy = false;
const draft = { type: "home", location: "", purpose: "", from: dayKey(new Date()), to: dayKey(new Date(Date.now() + 2 * DAY)), risk: false };

const stateOf = (p) =>
  p.isRejected ? "rejected" : !p.approved ? "waiting" : p.scannedOut ? (new Date(p.approvedTo) < new Date() ? "late" : "out") : "ready";

let mode = "";
let loading = false;
async function load() {
  if (loading) return;
  loading = true;
  const was = data?.data;
  try {
    const got = await api("/api/gate");
    mode = got.mode;
    if (mode === "preview") data = preview.now();
    else if (mode === "live") data = { ...got, rules: got.rules || data?.rules };
    else {
      data = null;
      return message(mode);
    }
  } catch (err) {
    return data ? undefined : message("offline", err.message); // keep what is on screen; the next try may work
  } finally {
    loading = false;
  }
  const p = data.data;
  if (was && !p) {
    const last = data.history.find((h) => h.id === was.id);
    if (last?.scannedIn) toast(last.isLate ? "You're back. It was marked late." : "You're back. Welcome!");
  } else if (was && p && stateOf(was) !== stateOf(p)) {
    if (stateOf(p) === "ready") toast("Your warden said yes!");
    if (stateOf(p) === "out" && stateOf(was) === "ready") toast("Scanned out. Travel safe!");
  }
  render();
}

// When there is no pass screen to show
function message(why, detail = "") {
  shown = why;
  const [pose, title, text, button] = {
    signin: ["happy", "One more sign-in", "Choose your college account once, and your gate pass opens here too.", "Continue with Google"],
    unknown: ["sad", "You're not on the hostel list", "The hostel doesn't have this email. Ask your warden to add it, then sign in again.", ""],
    failed: ["sad", "The hostel didn't answer", "Your gym pass is fine. Sign in once more to try the gate pass again.", "Try again"],
    inactive: ["sad", "Your hostel account is off", "Ask your warden to switch it on, then sign in again.", ""],
  }[why] || ["sad", "Can't reach the hostel", detail || "Try again in a minute.", "Try again"];
  root.innerHTML = `<div class="gp-empty">${pax(pose)}<strong>${title}</strong><p>${escapeHtml(text)}</p>${button ? `<button type="button" class="gp-go" data-do="${why === "signin" || why === "failed" ? "signin" : "again"}">${button}</button>` : ""}</div>`;
}

function render(force = false) {
  const p = data.data;
  const key = p ? `${p.id}:${stateOf(p)}` : `ask:${data.history.length}`;
  if (key === shown && !force) return;
  shown = key;
  root.innerHTML = `<div class="gp-main">${mode === "preview" ? previewNote() : ""}${p ? passView(p) + (mode === "preview" ? stepsView(p) : "") : askView()}</div><div class="gp-side">${historyView()}</div>`;
  if (p) drawQr();
  else syncAsk();
}

const previewNote = () => `<div class="gp-note is-preview">${icon("gate")}<span><b>Preview, not a real pass.</b> This isn't connected to the hostel yet. To really go out, <a href="${COLLEGE_APP}" target="_blank" rel="noopener">ask in the college app</a>.</span></div>`;

// ---- Asking ----
function askView() {
  const r = data.rules;
  const both = r.allowHomePass && r.allowDailyPass;
  if (!r.allowHomePass && !r.allowDailyPass) return `<div class="gp-empty">${pax("sad")}<strong>No passes right now</strong><p>Passes are closed at the moment. Ask your warden if it's urgent.</p></div>`;
  if (!both) draft.type = r.allowHomePass ? "home" : "daily";
  const last = data.history[0];
  const no = last?.isRejected && Date.now() - new Date(last.createdAt) < DAY;
  const pills = (list, field) => (list.length ? `<div class="gp-pills">${list.map((t) => `<button type="button" data-fill="${field}" data-text="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join("")}</div>` : "");
  return `
    ${no ? `<div class="gp-note is-bad">${icon("x")}<span><b>Your last request wasn't approved.</b> Talk to your warden, or ask again.</span></div>` : `<div class="gp-hi"><h3>Going somewhere?</h3><p>Ask here. Your warden answers, and your QR shows up.</p>${pax("happy")}</div>`}
    <form id="gpForm" class="gp-form" novalidate>
      <div class="gp-types" role="radiogroup" aria-label="Which pass">
        ${r.allowHomePass ? `<label class="gp-type"><input type="radio" name="type" value="home" ${draft.type === "home" ? "checked" : ""} />${icon("gate")}<b>Home pass</b><small>For a few days</small></label>` : ""}
        ${r.allowDailyPass ? `<label class="gp-type"><input type="radio" name="type" value="daily" ${draft.type === "daily" ? "checked" : ""} />${icon("clock")}<b>Day pass</b><small>Back tonight</small></label>` : ""}
      </div>
      <div class="gp-field"><label for="gpWhere">Where are you going?</label><input id="gpWhere" name="location" maxlength="120" autocomplete="off" placeholder="Bhilai" value="${escapeHtml(draft.location)}" />${pills(r.recentLocations, "location")}</div>
      <div class="gp-field"><label for="gpWhy">What for?</label><input id="gpWhy" name="purpose" maxlength="120" autocomplete="off" placeholder="Family function" value="${escapeHtml(draft.purpose)}" />${pills(r.recentReasons, "purpose")}</div>
      <div id="gpDates" class="gp-dates">
        <div class="gp-field"><label for="gpFrom">Leaving</label><input id="gpFrom" name="from" type="date" value="${draft.from}" /></div>
        <div class="gp-field"><label for="gpTo">Back by</label><input id="gpTo" name="to" type="date" value="${draft.to}" /></div>
      </div>
      <p id="gpBack" class="gp-back"></p>
      <label class="gp-risk"><input type="checkbox" name="risk" ${draft.risk ? "checked" : ""} /><span><b>I'm going at my own risk</b><small>I take responsibility for the trip.</small></span></label>
      <p id="gpErr" class="gp-err" role="alert"></p>
      <button type="submit" class="gp-go" id="gpSend"></button>
    </form>`;
}
function windowOpen() {
  const a = minutes(data.rules.gatepassApplyStartTime);
  const b = minutes(data.rules.gatepassApplyEndTime);
  if (a === null || b === null) return true;
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  return a <= b ? now >= a && now <= b : now >= a || now <= b;
}
// The last moment of a day pass: tonight's closing time, or tomorrow's if that has already gone
function tonight() {
  const end = minutes(data.rules.gatepassScanEndTime) ?? 23 * 60 + 59;
  const d = at(dayKey(new Date()), Math.floor(end / 60), end % 60);
  return d > new Date() ? d : new Date(d.getTime() + DAY);
}
function syncAsk() {
  const home = draft.type === "home";
  const r = data.rules;
  $("gpDates").classList.toggle("hidden", !home);
  $("gpFrom").min = dayKey(new Date());
  $("gpFrom").max = $("gpTo").max = dayKey(new Date(Date.now() + 30 * DAY));
  $("gpTo").min = draft.from;
  if (draft.to < draft.from) $("gpTo").value = draft.to = draft.from;
  const nights = Math.round((at(draft.to, 0, 0) - at(draft.from, 0, 0)) / DAY);
  $("gpBack").textContent = home ? `${nights ? `${nights} night${nights > 1 ? "s" : ""} away. ` : ""}Be back by the end of ${day(at(draft.to, 12, 0)).replace(/^T/, "t")}.` : `Be back by ${clock(tonight())}${day(tonight()) === "Today" ? " tonight" : " tomorrow"}, or it's marked late.`;
  const open = windowOpen();
  $("gpSend").disabled = !open || busy;
  $("gpSend").textContent = busy ? "Sending…" : home ? "Ask for a home pass" : "Ask for a day pass";
  if (!open) $("gpErr").textContent = `You can ask between ${clockOf(r.gatepassApplyStartTime)} and ${clockOf(r.gatepassApplyEndTime)}.`;
}
root.addEventListener("input", (e) => {
  const { name, value, type, checked } = e.target;
  if (!(name in draft)) return;
  draft[name] = type === "checkbox" ? checked : value;
  $("gpErr").textContent = "";
  syncAsk();
});
root.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  const miss = (msg, id) => {
    $("gpErr").textContent = msg;
    (id ? $(id) : root.querySelector("[name=risk]")).focus();
  };
  if (!draft.location.trim()) return miss("Write where you're going.", "gpWhere");
  if (!draft.purpose.trim()) return miss("Write what it's for.", "gpWhy");
  const home = draft.type === "home";
  if (home && (!draft.from || !draft.to)) return miss("Choose both dates.", "gpFrom");
  if (!draft.risk) return miss("Tick that you're going at your own risk.");
  const now = new Date();
  const from = !home || draft.from === dayKey(now) ? now : at(draft.from, 0, 0);
  const to = home ? at(draft.to, 23, 59) : tonight();
  busy = true;
  syncAsk();
  try {
    const pass = { type: draft.type, purpose: draft.purpose.trim(), location: draft.location.trim(), approvedFrom: from.toISOString(), approvedTo: to.toISOString() };
    if (mode === "preview") preview.ask(pass);
    else await api("/api/gate", { method: "POST", body: JSON.stringify(pass) });
    draft.risk = false;
    draft.location = draft.purpose = "";
    busy = false;
    await load();
    scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    busy = false;
    syncAsk();
    $("gpErr").textContent = err.message;
  }
});

// ---- The pass ----
const SAY = {
  waiting: ["With your warden", "We'll change this the moment they answer."],
  ready: ["Good to go", "Show this at the gate when you leave."],
  out: ["You're out", "Show this again when you come back."],
  late: ["You're late", "Come back soon and show this at the gate."],
};
function passView(p) {
  const s = stateOf(p);
  const [title, sub] = SAY[s];
  const end = (iso, label) => `<div><small>${label}</small><b>${day(new Date(iso))}</b><span>${clock(new Date(iso))}</span></div>`;
  return `
    <article class="gp-pass is-${s}">
      <div class="gp-top">
        <span class="gp-kind">${icon(p.type === "home" ? "gate" : "clock")}${typeName(p.type)}</span>
        <h3>${title}</h3>
        <p>${sub}</p>
        ${s === "waiting" ? `<span class="gp-rep" aria-hidden="true">${pax("curious")}</span>` : ""}
      </div>
      ${s === "waiting" ? "" : `<button type="button" class="gp-qr" data-do="qr" aria-label="Make the QR bigger"><span id="gpQr"></span></button>`}
      <div class="gp-when">${end(p.scannedOut || p.approvedFrom, p.scannedOut ? "Left" : "From")}<i aria-hidden="true"></i>${end(p.approvedTo, "Back by")}</div>
      <dl class="gp-facts"><div><dt>Going to</dt><dd>${escapeHtml(p.location)}</dd></div><div><dt>For</dt><dd>${escapeHtml(p.purpose)}</dd></div></dl>
    </article>
    ${p.scannedOut ? "" : `<button type="button" class="gp-cancel" data-do="cancel">Cancel this pass</button>`}`;
}
function qrImage() {
  if (typeof window.qrcode !== "function") return "";
  const qr = window.qrcode(0, "M");
  qr.addData(mode === "live" ? data.data.id : "SAMPLE - NOT A GATE PASS"); // the gate scans the pass's id
  qr.make();
  return `<img src="${qr.createDataURL(8, 16)}" alt="Gate pass QR" />${mode === "live" ? "" : `<em class="gp-stamp">Sample</em>`}`;
}
function drawQr() {
  if ($("gpQr")) $("gpQr").innerHTML = qrImage();
}
function bigQr() {
  const el = document.createElement("div");
  el.className = "gp-big";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "Gate pass QR");
  el.innerHTML = `${qrImage()}<p>${typeName(data.data.type)}</p><button type="button">Close</button>`;
  const back = document.activeElement;
  const close = () => {
    el.remove();
    removeEventListener("keydown", esc);
    back?.focus?.();
  };
  const esc = (e) => e.key === "Escape" && close();
  el.addEventListener("click", close);
  addEventListener("keydown", esc);
  document.body.append(el);
  el.querySelector("button").focus();
}

// ---- Past passes ----
function historyView() {
  if (!data.history.length) return "";
  const tag = (p) => (p.isCancelled ? ["Cancelled", ""] : p.isRejected ? ["Not approved", "bad"] : !p.scannedOut ? ["Not used", ""] : p.isLate ? ["Late", "bad"] : ["On time", "ok"]);
  return `<section class="gp-old"><h3>Past passes</h3><ul>${data.history
    .slice(0, 12)
    .map((p) => {
      const [t, cls] = tag(p);
      const a = new Date(p.approvedFrom);
      const b = new Date(p.approvedTo);
      const when = dayKey(a) === dayKey(b) ? day(a) : `${a.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${b.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
      return `<li><span class="gp-ic ${p.type === "home" ? "is-home" : ""}">${icon(p.type === "home" ? "gate" : "clock")}</span><span class="gp-mid"><b>${escapeHtml(p.location)}</b><small>${when} · ${escapeHtml(p.purpose)}</small></span><em class="${cls}">${t}</em></li>`;
    })
    .join("")}</ul></section>`;
}

// ---- Preview only: the warden's and the gate's side ----
function stepsView(p) {
  const acts = { waiting: [["approve", "Warden says yes"], ["reject", "Warden says no"]], ready: [["out", "Scan out at the gate"]], out: [["in", "Scan back in"], ["late", "Come back late"]], late: [["in", "Scan back in"]] }[stateOf(p)];
  return `<section class="gp-sample"><b>See what comes next</b><div>${acts.map(([a, t]) => `<button type="button" data-act="${a}">${t}</button>`).join("")}</div></section>`;
}

root.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.fill) {
    draft[b.dataset.fill] = b.dataset.text;
    $(b.dataset.fill === "location" ? "gpWhere" : "gpWhy").value = b.dataset.text;
    $("gpErr").textContent = "";
    syncAsk();
  } else if (b.dataset.do === "again") load();
  else if (b.dataset.do === "signin") {
    b.disabled = true;
    sessionStorage.setItem("afterSignIn", "/gatepass");
    location.assign("/api/auth/google/start");
  } else if (b.dataset.do === "qr") bigQr();
  else if (b.dataset.do === "cancel") {
    if (!(await showDialog({ title: "Cancel this pass?", message: "You can ask for a new one afterwards.", tone: "danger", confirmText: "Cancel pass", cancelText: "Keep it" }))) return;
    try {
      if (mode === "preview") preview.act("cancel");
      else await api(`/api/gate/${data.data.id}/cancel`, { method: "PUT" });
      toast("Pass cancelled");
    } catch (err) {
      toast(err.message, "error");
    }
    load();
  } else if (b.dataset.act) {
    preview.act(b.dataset.act);
    load();
  }
});

initShell("gatepass", null, (auth) => {
  if (!auth.user) return location.replace("/");
  load();
  // Waiting for the warden or the gate: look often. With no pass open there is nothing to wait for.
  setInterval(() => document.visibilityState === "visible" && mode === "live" && data?.data && load(), 6000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && mode === "live" && load());
});
