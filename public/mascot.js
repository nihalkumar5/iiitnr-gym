// "Rep" — the app's mascot. A soft, squishy gym buddy in an IIITNR sweatband.
// Pure SVG so it stays crisp at any size and can change mood/pose in place.
//
//   mascot("happy", { size: 96 })            -> html string
//   setMood(el, "lift")                      -> swaps face + pose with a hop
//
// Moods (each has its own pose):
//   happy    arms relaxed          proud    holding a dumbbell
//   excited  cheering, arm up      fired    double bicep flex
//   lift     barbell overhead      curious  hand on chin
//   sleepy   dozing, zzz           sad      droopy

let uid = 0;
// Unique per page load, so two copies of this module never share gradient ids.
const PREFIX = `rep${Math.random().toString(36).slice(2, 7)}`;


const INK = "#2b1a1c";

const TONES = {
  green: { body: ["#c4f2d2", "#62cf8c", "#2fae6a", "#18774f"], limb: ["#62cf8c", "#1f8a58"], deep: "#0b4a30", rim: "#a8ecc0", stripe: "#2fae6a" },
};

// ---------- faces (drawn in a 200-wide space, then fitted under the band) ----------
const EYES_OPEN = (rx = 9, ry = 12.5) => `
  <g class="m-eye"><ellipse cx="80" cy="124" rx="${rx}" ry="${ry}" fill="${INK}"/><circle cx="77" cy="118.5" r="3.4" fill="#fff"/><circle cx="83" cy="129" r="1.4" fill="#fff" opacity=".7"/></g>
  <g class="m-eye"><ellipse cx="120" cy="124" rx="${rx}" ry="${ry}" fill="${INK}"/><circle cx="117" cy="118.5" r="3.4" fill="#fff"/><circle cx="123" cy="129" r="1.4" fill="#fff" opacity=".7"/></g>`;
const EYES_SMILE = `
  <path d="M70 127 Q80 113 90 127" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
  <path d="M110 127 Q120 113 130 127" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`;
const EYES_SHUT = `
  <path d="M70 124 Q80 131 90 124" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M110 124 Q120 131 130 124" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`;
const OPEN_MOUTH = `
  <path d="M85 143 Q100 146 115 143 Q113 166 100 166 Q87 166 85 143Z" fill="${INK}"/>
  <path d="M91 158 Q100 152 109 158 Q106 165 100 165 Q94 165 91 158Z" fill="#ff7b86"/>`;
const SMILE = `<path d="M87 146 Q100 159 113 146" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`;

const FACES = {
  happy: `${EYES_OPEN()}${SMILE}`,
  proud: `${EYES_OPEN()}${SMILE}`,
  excited: `${EYES_SMILE}${OPEN_MOUTH}`,
  curious: `${EYES_OPEN(10, 13.5)}
    <path d="M70 107 Q80 101 90 106" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    <path d="M110 105 Q120 99 130 106" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="96" cy="152" rx="5.5" ry="6.5" fill="${INK}"/>`,
  fired: `${EYES_OPEN(8.5, 11)}
    <path d="M67 106 L91 113" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
    <path d="M133 106 L109 113" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
    <path d="M86 147 Q100 155 114 145" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`,
  lift: `
    <path d="M70 116 L87 124 L70 132" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M130 116 L113 124 L130 132" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${OPEN_MOUTH}`,
  sleepy: `${EYES_SHUT}<path d="M92 149 Q100 154 108 149" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
  sad: `${EYES_OPEN(9, 12)}
    <path d="M70 108 L89 102" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M130 108 L111 102" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M89 155 Q100 145 111 155" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`,
};
export const MOODS = Object.keys(FACES);

const faceFor = (mood) => FACES[mood] || FACES.happy;

// ---------- poses ----------
const arm = (d, g) => `<path d="${d}" fill="none" stroke="url(#${g})" stroke-width="25" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${d}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" transform="translate(-2.5 -3.5)"/>`;
const ARMS_DOWN = (g) => arm("M54 106 L32 140", g) + arm("M146 106 L168 140", g);
const SPARKS = `<g class="m-sparks" stroke="#ffb020" stroke-width="4.5" stroke-linecap="round"><path d="M160 22 L166 8"/><path d="M174 32 L188 24"/><path d="M40 22 L34 8"/></g>`;

// back: drawn behind the body. front: drawn over it.
const POSES = {
  happy: (g) => ({ back: ARMS_DOWN(g) }),
  sleepy: (g) => ({ back: ARMS_DOWN(g) }),
  sad: (g) => ({ back: arm("M56 110 L40 146", g) + arm("M144 110 L160 146", g) }),
  excited: (g) => ({ back: arm("M54 106 L32 140", g) + arm("M148 100 L176 62", g), front: SPARKS }),
  fired: (g) => ({ back: arm("M52 104 L20 104 L22 74", g) + arm("M148 104 L180 104 L178 74", g), front: SPARKS }),
  curious: (g) => ({ back: arm("M54 106 L32 140", g) + arm("M146 106 L162 132", g), front: `<circle cx="124" cy="146" r="12" fill="url(#${g})" stroke="#000" stroke-opacity=".12" stroke-width="2"/>` }),
  proud: (g) => ({
    back: arm("M54 106 L32 140", g) + arm("M146 106 L170 138", g),
    front: `<g transform="translate(172 143) scale(1.45) translate(-172 -143)"><rect x="150" y="128" width="10" height="30" rx="4" fill="#3d3842"/><rect x="183" y="128" width="10" height="30" rx="4" fill="#3d3842"/>
      <rect x="158" y="140" width="28" height="6" rx="3" fill="#8b8794"/><rect x="152" y="130" width="3" height="26" rx="1.5" fill="#fff" opacity=".18"/>
      <circle cx="172" cy="143" r="9" fill="url(#${g})" stroke="#000" stroke-opacity=".12" stroke-width="1.5"/></g>`,
  }),
  lift: (g) => ({
    back: arm("M58 84 L42 30", g) + arm("M142 84 L158 30", g),
    front: `<g><rect x="0" y="25" width="200" height="7" rx="3.5" fill="#8b8794"/>
      <rect x="4" y="4" width="16" height="50" rx="5" fill="#3d3842"/><rect x="20" y="12" width="9" height="34" rx="4" fill="#4a4550"/>
      <rect x="180" y="4" width="16" height="50" rx="5" fill="#3d3842"/><rect x="171" y="12" width="9" height="34" rx="4" fill="#4a4550"/>
      <circle cx="42" cy="29" r="12" fill="url(#${g})"/><circle cx="158" cy="29" r="12" fill="url(#${g})"/></g>${SPARKS.replace('class="m-sparks"', 'class="m-sparks" transform="translate(0 6)"')}`,
  }),
};

// Squarish, soft body like a gummy, a touch wider at the bottom.
const BODY = "M100 34C148 34 160 46 162 88L165 132C166 166 148 174 100 174C52 174 34 166 35 132L38 88C40 46 52 34 100 34Z";

function poseHtml(mood, g) {
  return (POSES[mood] || POSES.happy)(g);
}

export function mascot(mood = "happy", opts = {}) {
  const { size = 96, className = "", label = "" } = opts;
  const id = `${PREFIX}${++uid}`;
  const t = TONES.green;
  const g = `${id}l`;
  const pose = poseHtml(mood, g);
  const B = BODY;
  const a11y = label ? `role="img" aria-label="${label}"` : `aria-hidden="true"`;
  return `<span class="mascot mood-${mood} ${className}" data-mood="${mood}" data-limb="${g}" style="--m-size:${size}px" ${a11y}>
  <svg viewBox="0 0 200 210" class="mascot-svg">
    <defs>
      <radialGradient id="${id}b" cx="34%" cy="26%" r="82%">
        <stop offset="0" stop-color="${t.body[0]}"/><stop offset=".3" stop-color="${t.body[1]}"/>
        <stop offset=".66" stop-color="${t.body[2]}"/><stop offset="1" stop-color="${t.body[3]}"/>
      </radialGradient>
      <radialGradient id="${id}d" cx="50%" cy="112%" r="60%">
        <stop offset=".35" stop-color="${t.deep}" stop-opacity=".34"/><stop offset="1" stop-color="${t.deep}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${id}r" cx="80%" cy="80%" r="40%">
        <stop offset="0" stop-color="${t.rim}" stop-opacity=".6"/><stop offset="1" stop-color="${t.rim}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="0" y1="20" x2="0" y2="200">
        <stop offset="0" stop-color="${t.limb[0]}"/><stop offset="1" stop-color="${t.limb[1]}"/>
      </linearGradient>
      <linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9e4ee"/>
      </linearGradient>
      <linearGradient id="${id}hr" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#6b3b2c"/><stop offset="1" stop-color="#2f1912"/>
      </linearGradient>
      <filter id="${id}s" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
      <filter id="${id}g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
      <filter id="${id}ao" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter>
      <filter id="${id}t" x="-20%" y="-100%" width="140%" height="300%"><feGaussianBlur stdDeviation="1.6"/></filter>
      <radialGradient id="${id}lg" cx="38%" cy="28%" r="80%">
        <stop offset="0" stop-color="${t.body[1]}"/><stop offset=".6" stop-color="${t.body[2]}"/><stop offset="1" stop-color="${t.body[3]}"/>
      </radialGradient>
      <clipPath id="${id}c"><path d="${B}"/></clipPath>
    </defs>
    <g class="mascot-shadow"><ellipse cx="100" cy="194" rx="58" ry="6.5" fill="#2b1a1c" opacity=".13" filter="url(#${id}s)"/>
      <ellipse cx="78" cy="193.5" rx="15" ry="3" fill="#2b1a1c" opacity=".32" filter="url(#${id}t)"/><ellipse cx="122" cy="193.5" rx="15" ry="3" fill="#2b1a1c" opacity=".32" filter="url(#${id}t)"/></g>
    <g class="mascot-body">
      <ellipse cx="78" cy="181" rx="17.5" ry="13.5" fill="url(#${id}lg)"/>
      <ellipse cx="122" cy="181" rx="17.5" ry="13.5" fill="url(#${id}lg)"/>
      <ellipse cx="72" cy="176" rx="6" ry="3" fill="#fff" opacity=".3" filter="url(#${id}t)"/><ellipse cx="116" cy="176" rx="6" ry="3" fill="#fff" opacity=".3" filter="url(#${id}t)"/>
      <ellipse cx="100" cy="171" rx="44" ry="5" fill="${t.deep}" opacity=".22" filter="url(#${id}t)"/>
      <g class="mascot-back">${pose.back || ""}</g>
      <path d="${B}" fill="url(#${id}b)"/>
      <path d="${B}" fill="url(#${id}d)"/>
      <path d="${B}" fill="url(#${id}r)"/>
      <g clip-path="url(#${id}c)">
        <path d="M20 56 Q100 70 180 56 L180 84 Q100 98 20 84Z" fill="url(#${id}h)"/>
        <path d="M20 84 Q100 98 180 84 L180 90 Q100 104 20 90Z" fill="${t.deep}" opacity=".22" filter="url(#${id}t)"/>
        <path d="M20 59 Q100 73 180 59" fill="none" stroke="#fff" stroke-width="2.5" opacity=".9"/>
        <path d="M52 64 L60 64 L53 88 L45 88Z M64 65 L72 65 L65 89 L57 89Z" fill="${t.stripe}"/>
        <text x="110" y="85" text-anchor="middle" font-family="Geist, system-ui, sans-serif" font-weight="800" font-size="17" letter-spacing=".6" fill="${INK}">IIITNR</text>
        <path d="${B}" fill="none" stroke="${t.deep}" stroke-opacity=".42" stroke-width="18" filter="url(#${id}ao)"/>
        <ellipse cx="100" cy="176" rx="54" ry="12" fill="${t.rim}" opacity=".55" filter="url(#${id}g)"/>
        <ellipse cx="150" cy="120" rx="8" ry="34" fill="${t.rim}" opacity=".35" filter="url(#${id}g)"/>
      </g>
      <ellipse cx="72" cy="48" rx="30" ry="11" transform="rotate(-12 72 48)" fill="#fff" opacity=".32" filter="url(#${id}g)"/>
      <ellipse cx="60" cy="44" rx="9" ry="3.2" transform="rotate(-18 60 44)" fill="#fff" opacity=".8" filter="url(#${id}t)"/>
      <ellipse cx="52" cy="104" rx="4" ry="14" fill="#fff" opacity=".18" filter="url(#${id}t)"/>
      <ellipse cx="58" cy="128" rx="11" ry="6" fill="#ff4f6d" opacity=".3" filter="url(#${id}g)"/>
      <ellipse cx="142" cy="128" rx="11" ry="6" fill="#ff4f6d" opacity=".3" filter="url(#${id}g)"/>
      <g transform="translate(100 125) scale(1.04) translate(-100 -134)"><g class="mascot-face">${faceFor(mood)}</g></g>
      <g class="mascot-front">${pose.front || ""}</g>
    </g>
    <g class="mascot-z" fill="#9a8fa8" font-family="Geist, system-ui, sans-serif" font-weight="800">
      <text x="160" y="40" font-size="26">z</text><text x="178" y="18" font-size="19">z</text>
    </g>
  </svg>
</span>`;
}

// Change face and pose on a mascot already in the page, with a little hop.
export function setMood(el, mood) {
  if (!el || !FACES[mood]) return;
  const wrap = el.classList.contains("mascot") ? el : el.querySelector(".mascot");
  if (!wrap || wrap.dataset.mood === mood) return;
  wrap.classList.remove(`mood-${wrap.dataset.mood}`);
  wrap.classList.add(`mood-${mood}`);
  wrap.dataset.mood = mood;
  const pose = poseHtml(mood, wrap.dataset.limb);
  wrap.querySelector(".mascot-face").innerHTML = faceFor(mood);
  wrap.querySelector(".mascot-back").innerHTML = pose.back || "";
  wrap.querySelector(".mascot-front").innerHTML = pose.front || "";
  hop(wrap);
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
  return `<svg class="cloud ${className}" viewBox="-20 -14 280 134" aria-hidden="true"><g fill="#fff0b3" transform="translate(-14 -10)"><circle cx="70" cy="74" r="40"/><circle cx="118" cy="52" r="48"/><circle cx="170" cy="60" r="42"/><circle cx="212" cy="82" r="30"/><rect x="34" y="72" width="204" height="46" rx="23"/></g><g fill="#ffffff"><circle cx="70" cy="74" r="40"/><circle cx="118" cy="52" r="48"/><circle cx="170" cy="60" r="42"/><circle cx="212" cy="82" r="30"/><rect x="34" y="72" width="204" height="46" rx="23"/></g></svg>`;
}
