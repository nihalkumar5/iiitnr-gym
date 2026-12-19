// Gym buddies: add friends by roll number, see who's in, send a "Gym chalein?" ping.
import { $, api, escapeHtml, face, icon, notify, onLive, openActionMenu, showDialog, toast, chime } from "/shared.js?v=27";

const MESSAGES = ["Gym chalein?", "I'm at the gym. Come!", "Leg day today?", "Skipping today? Not allowed."];
let started = false;
let friends = [];

export function initBuddies() {
  if (started) return;
  started = true;
  $("buddies").classList.remove("hidden");
  load();
  checkPings();
  onLive((reason) => {
    if (reason === "ping" || reason === "poll") checkPings();
    if (reason === "friends" || reason === "entry" || reason === "exit" || reason === "force-exit") load();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkPings();
  });
}

async function load() {
  try {
    ({ friends } = await api("/api/friends"));
    render();
  } catch {
    // signed out mid-way: leave the card as it was
  }
}

function render() {
  const list = $("buddyList");
  const inside = friends.filter((f) => f.status === "friend" && f.inside).length;
  const n = friends.filter((f) => f.status === "friend").length;
  $("buddiesSub").textContent = !n
    ? "Add a friend and ping them when you're going"
    : inside
    ? n === 1
      ? "Your buddy is in the gym now"
      : `${inside} of your ${n} buddies ${inside === 1 ? "is" : "are"} in the gym now`
    : "Ping a friend when you're going";
  if (!friends.length) {
    list.innerHTML = `<li class="bd-empty">No buddies yet. Tap Add and enter a friend's roll number.</li>`;
    return;
  }
  list.innerHTML = friends
    .map((f) => {
      const name = escapeHtml(f.name);
      const status =
        f.status === "incoming"
          ? "Wants to be gym buddies"
          : f.status === "outgoing"
          ? "Request sent"
          : f.inside
          ? `<b class="bd-in">In the gym now</b>`
          : f.member_type === "staff"
          ? "Staff"
          : "Not in right now";
      const actions =
        f.status === "incoming"
          ? `<button type="button" class="bd-yes" data-accept="${escapeHtml(String(f.link_id))}">Accept</button>
             <button type="button" class="bd-ghost" data-remove="${escapeHtml(String(f.link_id))}" aria-label="Decline ${name}">${icon("x")}</button>`
          : f.status === "outgoing"
          ? `<button type="button" class="bd-ghost" data-remove="${escapeHtml(String(f.link_id))}">Cancel</button>`
          : `<button type="button" class="bd-ping" data-ping="${Number(f.id)}" data-name="${name}">${icon("bell")}<span>Ping</span></button>
             <button type="button" class="bd-ghost bd-more" data-more="${escapeHtml(String(f.link_id))}" data-name="${name}" aria-label="More for ${name}">${icon("dots")}</button>`;
      return `<li class="${f.inside ? "is-in" : ""}">${face(f.name, f.photo)}<div class="who"><strong>${name}</strong><span>${status}</span></div><div class="bd-actions">${actions}</div></li>`;
    })
    .join("");
}

$("buddyAddBtn")?.addEventListener("click", () => {
  const form = $("buddyAddForm");
  const open = form.classList.contains("hidden");
  form.classList.toggle("hidden", !open);
  $("buddyAddBtn").setAttribute("aria-expanded", open);
  if (open) $("buddyRoll").focus();
});
$("buddyRoll")?.addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 9);
});
$("buddyAddForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const res = await api("/api/friends", { method: "POST", body: JSON.stringify({ roll_no: $("buddyRoll").value }) });
    $("buddyRoll").value = "";
    $("buddyAddForm").classList.add("hidden");
    $("buddyAddBtn").setAttribute("aria-expanded", "false");
    toast(res.accepted ? `You and ${res.name} are gym buddies now` : `Request sent to ${res.name}`);
    load();
  } catch (err) {
    toast(err.message, "error");
  }
});

$("buddyList")?.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  try {
    if (b.dataset.accept) {
      await api(`/api/friends/${encodeURIComponent(b.dataset.accept)}/accept`, { method: "POST" });
      toast("You're gym buddies now");
      load();
    } else if (b.dataset.remove) {
      await api(`/api/friends/${encodeURIComponent(b.dataset.remove)}`, { method: "DELETE" });
      load();
    } else if (b.dataset.ping) {
      pickMessage(b, Number(b.dataset.ping), b.dataset.name);
    } else if (b.dataset.more) {
      openActionMenu(b, [
        {
          label: "Remove buddy",
          icon: "trash",
          tone: "danger",
          onClick: async () => {
            const ok = await showDialog({ title: `Remove ${b.dataset.name}?`, message: "You'll stop seeing each other in the gym, and can't ping each other.", icon: "trash", tone: "danger", confirmText: "Remove" });
            if (!ok) return;
            await api(`/api/friends/${encodeURIComponent(b.dataset.more)}`, { method: "DELETE" });
            load();
          },
        },
      ]);
    }
  } catch (err) {
    toast(err.message, "error");
  }
});

// Ping: choose one of a few friendly lines
function pickMessage(anchor, to, name) {
  openActionMenu(
    anchor,
    MESSAGES.map((message) => ({
      label: message,
      icon: "bell",
      onClick: async () => {
        try {
          await api("/api/friends/ping", { method: "POST", body: JSON.stringify({ to, message }) });
          chime("ping");
          toast(`Pinged ${name.split(/\s+/)[0]}`);
        } catch (err) {
          toast(err.message, "error");
        }
      },
    }))
  );
}

// Someone pinged me: the app's own notification, with its chime
let checking = false;
async function checkPings() {
  if (checking) return;
  checking = true;
  try {
    const { pings } = await api("/api/pings");
    for (const p of pings) {
      await notify({ title: `${p.from.split(/\s+/)[0]}: ${p.message}`, body: "Tap Ping to answer back.", tag: `ping-${p.at}`, sound: "ping" });
    }
  } catch {
    // offline: try again on the next change
  } finally {
    checking = false;
  }
}
