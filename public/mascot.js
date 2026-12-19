// The crew: gym equipment come to life. Each pose is a pre-rendered 3D picture
// in /rep/<who>-<pose>.webp (transparent; source: scripts/mascot-3d.html).
//
//   rep    Rep, the kettlebell. The app's main mascot.
//   disk   Disk, a bumper plate
//   twins  Dum & Bell, a dumbbell: one is always awake, the other never
//   sip    Sip, a shaker bottle
//
//   mascot("happy", { size: 96 })             -> html string
//   mascot("cheer", { who: "sip", size: 96 }) -> one of the friends
//   setMood(el, "lift")                       -> swaps the pose with a hop

let uid = 0;
// Unique per page load, so two copies of this module never share ids.
const PREFIX = `rep${Math.random().toString(36).slice(2, 7)}`;

const POSES = {
  rep: ["happy", "proud", "excited", "fired", "lift", "curious", "sleepy", "sad"],
  disk: ["happy", "cheer"],
  twins: ["happy"],
  sip: ["happy", "cheer"],
};
export const MOODS = POSES.rep;
const poseFor = (mood, who) => (POSES[who].includes(mood) ? mood : "happy");
// Rep wears a violet kit in the women's look (set by applyLook in shared.js)
// (her: true asks for the violet kit whatever the page look, e.g. a woman scanned at the gate)
const kit = (who, her) => (who === "rep" && (her ?? document.documentElement.dataset.look === "her") ? "her" : who);
const src = (mood, who, her) => `/rep/${kit(who, her)}-${poseFor(mood, who)}.webp`;

export function mascot(mood = "happy", opts = {}) {
  const { size = 96, className = "", label = "", who: name = "rep", her } = opts;
  const id = `${PREFIX}${++uid}`;
  const who = POSES[name] ? name : "rep";
  const m = poseFor(mood, who);
  const a11y = label ? `role="img" aria-label="${label}"` : `aria-hidden="true"`;
  return `<span class="mascot mood-${m} ${className}" data-mood="${m}" data-who="${who}" style="--m-size:${size}px" ${a11y}>
  <svg viewBox="0 0 200 210" class="mascot-svg">
    <defs><filter id="${id}" x="-20%" y="-100%" width="140%" height="300%"><feGaussianBlur stdDeviation="4"/></filter></defs>
    <g class="mascot-shadow"><ellipse cx="100" cy="199" rx="54" ry="6" fill="#1c1412" opacity=".35" filter="url(#${id})"/></g>
    <g class="mascot-body"><g class="mascot-face"><image class="mascot-img" href="${src(m, who, her)}" x="-20" y="-30" width="240" height="240"/></g></g>
    <g class="mascot-z" fill="#1c1412" font-family="Bricolage Grotesque, system-ui, sans-serif" font-weight="800">
      <text x="146" y="58" font-size="24">z</text><text x="162" y="40" font-size="17">z</text>
    </g>
  </svg>
</span>`;
}

// Change the pose of a mascot already in the page, with a little hop. The new
// picture is loaded first so he never blinks out in between.
export function setMood(el, mood) {
  if (!el || !MOODS.includes(mood)) return;
  const wrap = el.classList.contains("mascot") ? el : el.querySelector(".mascot");
  if (!wrap || wrap.dataset.mood === mood) return;
  wrap.classList.remove(`mood-${wrap.dataset.mood}`);
  wrap.classList.add(`mood-${mood}`);
  wrap.dataset.mood = mood;
  const pic = new Image();
  pic.onload = () => {
    if (wrap.dataset.mood !== mood) return;
    wrap.querySelector(".mascot-img").setAttribute("href", pic.src);
    hop(wrap);
  };
  pic.src = src(mood, wrap.dataset.who);
}

export function hop(el) {
  const wrap = el?.classList?.contains("mascot") ? el : el?.querySelector?.(".mascot");
  if (!wrap) return;
  wrap.classList.remove("is-hop");
  void wrap.offsetWidth;
  wrap.classList.add("is-hop");
}

// A flat, two-tone cloud (white with a soft peach layer behind) as a
// self-contained SVG, so it renders anywhere.
export function cloud(className = "") {
  return `<svg class="cloud ${className}" viewBox="-20 -14 280 134" aria-hidden="true"><g fill="#ffe2db" transform="translate(-14 -10)"><circle cx="70" cy="74" r="40"/><circle cx="118" cy="52" r="48"/><circle cx="170" cy="60" r="42"/><circle cx="212" cy="82" r="30"/><rect x="34" y="72" width="204" height="46" rx="23"/></g><g fill="#ffffff"><circle cx="70" cy="74" r="40"/><circle cx="118" cy="52" r="48"/><circle cx="170" cy="60" r="42"/><circle cx="212" cy="82" r="30"/><rect x="34" y="72" width="204" height="46" rx="23"/></g></svg>`;
}
