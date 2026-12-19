// First-login onboarding: Rep, the mascot, asks one question at a time in a
// speech bubble, types it out, then reacts to each answer.
import { api, escapeHtml, icon, applyLook, dayPicker, daysToSet, slotsFor } from "/shared.js?v=32";
import { mascot, setMood, hop, cloud } from "/mascot.js?v=23";

const GOALS = [
  { value: "muscle", title: "Build muscle", sub: "Size and shape", mood: "fired", say: "Let's build some muscle!" },
  { value: "fat-loss", title: "Lose fat", sub: "Lean out, feel lighter", mood: "excited", say: "Lean and light. We'll get there." },
  { value: "strength", title: "Get stronger", sub: "Lift heavier", mood: "lift", say: "Heavier every week. Love it." },
  { value: "fitness", title: "Get fit", sub: "Stamina and health", mood: "happy", say: "Stamina and health. Great pick." },
  { value: "active", title: "Stay active", sub: "Keep a routine going", mood: "proud", say: "Showing up is half the work." },
];

const BRANCHES = ["CSE", "ECE", "DSAI"];
const slotLines = (slots) => (slots?.length ? slots.map((x) => `<span class="ob-slot">${escapeHtml(x)}</span>`).join("") : "Set by admin");
const ROLL_RE = /^\d{9}$/; // like 263200113
const REDUCED = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const targetMood = (n) => (n <= 2 ? "sleepy" : n <= 4 ? "happy" : n <= 5 ? "fired" : n <= 6 ? "excited" : "lift");
const targetLine = (n) =>
  n <= 2
    ? "A gentle start. You can raise it later."
    : n <= 4
    ? "That's a solid routine."
    : n <= 5
    ? "Serious commitment!"
    : n <= 6
    ? "Beast mode."
    : "Every single day? Respect.";

// The same sky as the sign-in screen, for the welcome hero
const SKY_DECO = `<div class="landing-deco"> <span class="sun"></span> <svg class="puff p1" viewBox="0 0 260 120"><g fill="#fff"><circle cx="70" cy="74" r="40"/><circle cx="118" cy="52" r="48"/><circle cx="170" cy="60" r="42"/><circle cx="212" cy="82" r="30"/><rect x="34" y="72" width="204" height="46" rx="23"/></g></svg> <svg class="puff p2" viewBox="0 0 260 120"><g fill="#fff"><circle cx="70" cy="74" r="40"/><circle cx="118" cy="52" r="48"/><circle cx="170" cy="60" r="42"/><circle cx="212" cy="82" r="30"/><rect x="34" y="72" width="204" height="46" rx="23"/></g></svg> <svg class="float f-db" viewBox="0 0 64 32"><g fill="#ffb48d"><rect x="2" y="4" width="10" height="24" rx="4"/><rect x="12" y="8" width="7" height="16" rx="3"/><rect x="45" y="8" width="7" height="16" rx="3"/><rect x="52" y="4" width="10" height="24" rx="4"/><rect x="18" y="13" width="28" height="6" rx="3"/></g></svg> <svg class="float f-kb" viewBox="0 0 40 44"><g fill="#ffbf9e"><path d="M10 16 Q20 -2 30 16" fill="none" stroke="#ffbf9e" stroke-width="6" stroke-linecap="round"/><ellipse cx="20" cy="28" rx="17" ry="15"/></g></svg> <svg class="float f-bt" viewBox="0 0 24 48"><g fill="#ffc4a6"><rect x="8" y="0" width="8" height="6" rx="2"/><rect x="3" y="7" width="18" height="40" rx="7"/></g><rect x="3" y="20" width="18" height="10" fill="#ffd9c6"/></svg> <svg class="float f-s1" viewBox="0 0 24 24"><path d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0Z" fill="#ffa57a"/></svg> <svg class="float f-s2" viewBox="0 0 24 24"><path d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0Z" fill="#ffb995"/></svg> <svg class="float f-s3" viewBox="0 0 24 24"><path d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0Z" fill="#ffc8ab"/></svg> </div>`;
const BANK_BACK = `<svg class="cloud-bank back" viewBox="0 0 420 160" preserveAspectRatio="none" aria-hidden="true"><g class="cb-fill"><circle cx="20" cy="104" r="58"/><circle cx="104" cy="74" r="60"/><circle cx="196" cy="62" r="56"/><circle cx="288" cy="76" r="62"/><circle cx="388" cy="96" r="64"/><rect x="0" y="100" width="420" height="60"/></g></svg>`;
const BANK_FRONT = `<svg class="cloud-bank front" viewBox="0 0 420 160" preserveAspectRatio="none" aria-hidden="true"><g fill="#ffffff"><circle cx="-6" cy="122" r="56"/><circle cx="74" cy="114" r="50"/><circle cx="146" cy="128" r="46"/><circle cx="226" cy="118" r="54"/><circle cx="306" cy="126" r="48"/><circle cx="398" cy="112" r="60"/><rect x="0" y="126" width="420" height="34"/></g></svg>`;

function firstName(name) {
  return String(name || "").trim().split(/\s+/)[0] || "there";
}

export function runOnboarding({ student, user, timing, gymName, onDone }) {
  const answers = {
    name: student?.name || user?.name || "",
    roll_no: ROLL_RE.test(student?.roll_no || "") ? student.roll_no : "",
    branch: BRANCHES.includes(student?.branch) ? student.branch : student?.branch || "",
    gender: student?.gender || "",
    member_type: student?.member_type === "staff" ? "staff" : "",
    goal: student?.goal || "",
    days: daysToSet(student?.training_days || "1,3,5"),
  };

  const maleSlots = slotLines(timing?.maleSlots);
  const femaleSlots = slotLines(timing?.femaleSlots);
  const hi = () => escapeHtml(firstName(answers.name));

  // Google already gave us a name: only ask when it is missing
  const hasName = answers.name.trim().length >= 2;

  // Each step: say() -> what Rep asks, mood, render() -> answer UI, valid(),
  // auto: advance on pick, react(value) -> [mood, line] after a pick
  const steps = [
    {
      key: "welcome",
      chrome: false,
      cta: "Let's go",
      mood: "excited",
      say: () => `Hey ${hi()}! I'm Rep.`,
      hint: () => `Your gym buddy at ${escapeHtml(gymName || "IIIT-NR Gym")}. A few quick questions and your pass is ready.`,
      valid: () => true,
    },
    {
      key: "type",
      mood: "curious",
      say: () => "Are you a student here, or staff?",
      hint: () => "Faculty and staff can use the gym too.",
      auto: true,
      render: () => `
        <div class="ob-stack">
          <button type="button" class="ob-opt ob-in" style="--i:0" data-field="member_type" data-value="student">
            <span><strong>Student</strong><small>I study at IIIT-NR</small></span>
            <span class="ob-check">${icon("check")}</span>
          </button>
          <button type="button" class="ob-opt ob-in" style="--i:1" data-field="member_type" data-value="staff">
            <span><strong>Staff</strong><small>Faculty, or I work at IIIT-NR</small></span>
            <span class="ob-check">${icon("check")}</span>
          </button>
        </div>`,
      react: (v) => {
        fitSteps(v);
        return ["excited", v === "staff" ? "Welcome! Staff train here too." : "Nice. Let's set you up."];
      },
      valid: () => Boolean(answers.member_type),
    },
    {
      key: "name",
      mood: "happy",
      say: () => "First things first. What should I call you?",
      hint: () => "This name goes on your pass and ID card.",
      render: () => `<input class="ob-input ob-in" id="obName" type="text" autocomplete="name" placeholder="Full name" value="${escapeHtml(answers.name)}" />`,
      bind: (root) => {
        const el = root.querySelector("#obName");
        el.addEventListener("input", () => { answers.name = el.value; refresh(); });
        return el;
      },
      valid: () => answers.name.trim().length >= 2,
    },
    {
      key: "roll",
      mood: "curious",
      say: () => "What's your roll number?",
      hint: () => "The 9 digits on your college ID, like 263200113.",
      render: () => `<input class="ob-input ob-in" id="obRoll" type="text" inputmode="numeric" maxlength="9" autocomplete="off" placeholder="263200113" value="${escapeHtml(answers.roll_no)}" />`,
      bind: (root) => {
        const el = root.querySelector("#obRoll");
        el.addEventListener("input", () => {
          el.value = el.value.replace(/\D/g, "").slice(0, 9);
          answers.roll_no = el.value;
          refresh();
        });
        return el;
      },
      valid: () => ROLL_RE.test(answers.roll_no),
    },
    {
      key: "branch",
      mood: "happy",
      say: () => "Which branch are you in?",
      auto: true,
      render: () => `
        <div class="ob-grid-3">
          ${BRANCHES.map((b, i) => `
            <button type="button" class="ob-opt ob-opt-center ob-in" style="--i:${i}" data-field="branch" data-value="${b}">
              <strong>${b}</strong>
            </button>`).join("")}
        </div>
        <button type="button" class="ob-link ob-in" style="--i:3" data-field="branch" data-value="Other">Something else</button>`,
      react: (v) => (v === "Other" ? ["happy", "Cool, noted."] : ["excited", `${v}! Nice.`]),
      valid: () => Boolean(answers.branch),
    },
    {
      key: "hours",
      mood: "curious",
      say: () => "Which gym hours are yours?",
      hint: () => "Women have their own hours, and can come in the men's hours too.",
      auto: true,
      render: () => `
        <div class="ob-stack">
          <button type="button" class="ob-opt ob-opt-hours ob-in" style="--i:0" data-field="gender" data-value="Male">
            <span><strong>Male hours</strong><small>${maleSlots}</small></span>
            <span class="ob-check">${icon("check")}</span>
          </button>
          <button type="button" class="ob-opt ob-opt-hours ob-in" style="--i:1" data-field="gender" data-value="Female">
            <span><strong>Female hours</strong><small>${femaleSlots}</small></span>
            <span class="ob-check">${icon("check")}</span>
          </button>
        </div>`,
      react: (v) => ["proud", v === "Female" ? "Nice. Yours, plus the men's hours." : "Got it. These are your hours."],
      valid: () => Boolean(answers.gender),
    },
    {
      key: "target",
      mood: () => targetMood(answers.days.size),
      say: () => "Which days will you train?",
      hint: () => targetLine(answers.days.size),
      render: () => `
        <div class="ob-presets ob-in" role="group" aria-label="Quick picks">
          <button type="button" data-preset="1,3,5"><b>3 days</b><small>Mon Wed Fri</small></button>
          <button type="button" data-preset="1,2,4,5"><b>4 days</b><small>Mon Tue Thu Fri</small></button>
          <button type="button" data-preset="1,2,3,4,5"><b>5 days</b><small>Weekdays</small></button>
          <button type="button" data-preset="1,2,3,4,5,6,7"><b>Every day</b><small>No days off</small></button>
        </div>
        <div class="ob-in ob-week" style="--i:1" id="obDays"></div>
        <div class="ob-load ob-in" style="--i:2" aria-live="polite">
          <div class="ob-bar" id="obBar" aria-hidden="true"></div>
          <p id="obDayLine"></p>
        </div>`,
      bind: (root) => {
        const picker = root.querySelector("#obDays");
        // a barbell that loads one plate per training day, on both sides;
        // built once, so the plates spring on and off as the days change
        const side = Array.from({ length: 7 }, (_, i) => `<i style="--k:${i}"></i>`).join("");
        root.querySelector("#obBar").innerHTML = `<span class="ob-side l">${side}</span><span class="ob-pole"></span><span class="ob-side r">${side}</span>`;
        const update = () => {
          const n = answers.days.size;
          root.querySelectorAll(".ob-side").forEach((s) => s.querySelectorAll("i").forEach((p, i) => p.classList.toggle("on", i < n)));
          root.querySelector("#obDayLine").innerHTML = n
            ? `<strong>${n} ${n === 1 ? "day" : "days"} a week</strong> · about ${Math.round(n * 4.3)} sessions a month. Rest days won't break your streak.`
            : "Pick at least one day.";
          // days off are marked as rest
          picker.querySelectorAll("button").forEach((b) => b.toggleAttribute("data-rest", !answers.days.has(Number(b.dataset.day))));
          root.querySelectorAll("[data-preset]").forEach((b) => b.classList.toggle("on", b.dataset.preset === [...answers.days].sort((x, y) => x - y).join(",")));
          if (n) {
            setMood(root.querySelector(".ob-mascot"), targetMood(n));
            const hint = root.querySelector(".ob-hint");
            if (hint) hint.textContent = targetLine(n);
          }
          refresh();
        };
        dayPicker(picker, answers.days, update);
        // the day you tap gives a little bounce (Safari doesn't focus a tapped button, so go by the tap)
        picker.addEventListener("click", (e) => {
          const b = e.target.closest("[data-day]");
          if (!b) return;
          b.classList.remove("pop");
          void b.offsetWidth;
          b.classList.add("pop");
        });
        root.querySelector(".ob-presets").addEventListener("click", (e) => {
          const b = e.target.closest("[data-preset]");
          if (!b) return;
          answers.days.clear();
          b.dataset.preset.split(",").forEach((d) => answers.days.add(Number(d)));
          picker.querySelectorAll("button").forEach((x) => {
            const on = answers.days.has(Number(x.dataset.day));
            x.classList.toggle("on", on);
            x.setAttribute("aria-pressed", on);
          });
          update();
        });
        update();
      },
      valid: () => answers.days.size > 0,
    },
    {
      key: "goal",
      mood: "fired",
      say: () => "Last one. What are we training for?",
      hint: () => "Pick the one that matters most right now.",
      auto: true,
      render: () => `
        <div class="ob-stack">
          ${GOALS.map((g, i) => `
            <button type="button" class="ob-opt ob-in" style="--i:${i}" data-field="goal" data-value="${g.value}">
              <span><strong>${g.title}</strong><small>${g.sub}</small></span>
              <span class="ob-check">${icon("check")}</span>
            </button>`).join("")}
        </div>`,
      react: (v) => {
        const g = GOALS.find((x) => x.value === v);
        return [g.mood, g.say];
      },
      valid: () => Boolean(answers.goal),
    },
  ];
  if (hasName) steps.splice(steps.findIndex((x) => x.key === "name"), 1);
  // Staff have no roll number or branch to ask about
  const allSteps = [...steps];
  function fitSteps(type) {
    const keep = allSteps.filter((x) => type !== "staff" || !["roll", "branch"].includes(x.key));
    steps.splice(0, steps.length, ...keep);
  }
  fitSteps(answers.member_type);


  // ---------- DOM ----------
  const overlay = document.createElement("div");
  overlay.className = "ob";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Set up your gym pass");
  overlay.innerHTML = `
    <div class="ob-top">
      <button type="button" class="ob-back" aria-label="Back">${icon("arrow")}</button>
      <div class="ob-progress" aria-hidden="true"><div class="ob-progress-fill"></div></div>
      <button type="button" class="ob-skip">Skip</button>
    </div>
    <button type="button" class="ob-out">Not you? Sign out</button>
    <div class="ob-stage"></div>
    <div class="ob-bottom">
      <p class="ob-error" role="alert"></p>
      <button type="button" class="ob-cta">Continue</button>
    </div>`;
  document.body.appendChild(overlay);
  document.documentElement.classList.add("ob-lock");
  requestAnimationFrame(() => overlay.classList.add("open"));

  const stage = overlay.querySelector(".ob-stage");
  const cta = overlay.querySelector(".ob-cta");
  const back = overlay.querySelector(".ob-back");
  const skip = overlay.querySelector(".ob-skip");
  // Wrong account? Leave without finishing, and stay signed out
  overlay.querySelector(".ob-out").addEventListener("click", async () => {
    try {
      localStorage.setItem("signedOut", "1");
    } catch {
      // private mode
    }
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/";
  });
  const fill = overlay.querySelector(".ob-progress-fill");
  const errorEl = overlay.querySelector(".ob-error");

  let index = 0;
  let busy = false;
  let typingRun = 0; // bumps on every new line, so an old typewriter stops
  let visit = 0; // bumps with every new screen, so a late auto-advance from an old one does nothing
  let shownAt = 0;
  // A screen ignores Continue and Back while it slides in, so a double tap can't skip a question
  const settling = () => performance.now() - shownAt < 350;

  function refresh() {
    if (overlay.classList.contains("is-done")) return;
    const step = steps[index];
    cta.disabled = !step.valid() || overlay.classList.contains("is-talking");
    cta.textContent = step.cta || "Continue";
  }

  function markSelected(root) {
    root.querySelectorAll("[data-field]").forEach((b) => {
      b.classList.toggle("selected", answers[b.dataset.field] === b.dataset.value);
    });
  }

  const moodOf = (step) => (typeof step.mood === "function" ? step.mood() : step.mood) || "happy";

  // Rep "says" a line: types it out with the mascot bobbing, then resolves
  function say(screen, html, { speed = 22 } = {}) {
    const run = ++typingRun;
    const el = screen.querySelector(".ob-say");
    const wrap = screen.querySelector(".mascot");
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const text = tmp.textContent;
    el.setAttribute("aria-label", text);
    if (REDUCED) {
      el.textContent = text;
      return Promise.resolve();
    }
    overlay.classList.add("is-talking");
    wrap?.classList.add("is-talking");
    el.textContent = "";
    el.classList.add("typing");
    return new Promise((resolve) => {
      let i = 0;
      const finish = () => {
        el.textContent = text;
        el.classList.remove("typing");
        wrap?.classList.remove("is-talking");
        overlay.classList.remove("is-talking");
        refresh();
        resolve();
      };
      // Tap the bubble to skip ahead
      (el.closest(".ob-bubble") || el).onclick = () => { if (run === typingRun) { typingRun++; finish(); } };
      const tick = () => {
        if (run !== typingRun) return finish();
        i += 1;
        el.textContent = text.slice(0, i);
        if (i >= text.length) return finish();
        const ch = text[i - 1];
        setTimeout(tick, /[.!?]/.test(ch) ? speed * 9 : ch === "," ? speed * 5 : speed);
      };
      setTimeout(tick, 180);
    });
  }

  // Big screens (welcome, done) put Rep on clouds, like the sign-in screen

  function chatHtml(step, size, sky = false) {
    const rep = `<div class="ob-mascot">${mascot(moodOf(step), { size, label: "Rep, the gym mascot" })}</div>`;
    return `
      <div class="ob-chat">
        ${sky ? `<div class="ob-sky">${cloud("c3")}${cloud("c4")}${rep}${cloud("c1")}${cloud("c2")}</div>` : rep}
        <div class="ob-bubble" aria-live="polite">
          <p class="ob-say"></p>
          ${step.hint ? `<p class="ob-hint">${step.hint()}</p>` : ""}
        </div>
      </div>`;
  }

  function show(newIndex, dir = 1) {
    index = newIndex;
    const here = ++visit;
    shownAt = performance.now();
    const step = steps[index];
    errorEl.textContent = "";

    // Slide out every screen that isn't already on its way out, so none is left behind
    stage.querySelectorAll(".ob-screen:not(.leave-left):not(.leave-right)").forEach((old) => {
      old.classList.add(dir > 0 ? "leave-left" : "leave-right");
      setTimeout(() => old.remove(), 320);
    });

    const screen = document.createElement("div");
    const welcome = step.chrome === false;
    screen.className = `ob-screen enter ${dir > 0 ? "from-right" : "from-left"}`;
    screen.innerHTML = welcome
      ? `<div class="ob-hello-screen">
           <div class="landing-hero ob-hero" aria-hidden="true">
             ${SKY_DECO}${BANK_BACK}
             <span class="landing-mascot ob-mascot">${mascot(moodOf(step), { size: 210, label: "Rep, the gym mascot" })}</span>
             ${BANK_FRONT}
           </div>
           <div class="ob-hello">
             <h1 class="ob-say"></h1>
             <p class="ob-hint">${step.hint()}</p>
             <div class="ob-steps">
               <span style="--i:0">${icon("pass")}<b>Your pass</b></span>
               <span style="--i:1">${icon("clock")}<b>Your hours</b></span>
               <span style="--i:2">${icon("target")}<b>Your goal</b></span>
             </div>
           </div>
         </div>`
      : `<div class="ob-q">
           <p class="ob-count">${index} of ${steps.length - 1}</p>
           ${chatHtml(step, 112)}
           <div class="ob-body is-waiting">${step.render()}</div>
         </div>`;
    stage.appendChild(screen);
    requestAnimationFrame(() => requestAnimationFrame(() => screen.classList.remove("enter")));

    overlay.classList.toggle("is-welcome", welcome);
    back.style.visibility = index === 0 ? "hidden" : "visible";
    skip.style.visibility = step.optional ? "visible" : "hidden";
    fill.style.transform = `scaleX(${index / (steps.length - 1)})`;

    markSelected(screen);
    screen.querySelectorAll("[data-field]").forEach((b) =>
      b.addEventListener("click", () => {
        if (busy) return;
        answers[b.dataset.field] = b.dataset.value;
        if (b.dataset.field === "gender") applyLook(b.dataset.value); // the screen changes right away
        markSelected(screen);
        if (navigator.vibrate) navigator.vibrate(8);

        const reaction = step.react?.(b.dataset.value);
        if (reaction) {
          const [mood, line] = reaction;
          setMood(screen.querySelector(".ob-mascot"), mood);
          hop(screen.querySelector(".ob-mascot"));
          const hint = screen.querySelector(".ob-hint");
          if (hint) hint.classList.add("gone");
          // moves on by itself, unless Continue or Back got there first
          say(screen, escapeHtml(line), { speed: 16 }).then(() => {
            if (step.auto) setTimeout(() => visit === here && next(), 650);
          });
        } else {
          hop(screen.querySelector(".ob-mascot"));
          refresh();
          if (step.auto) setTimeout(() => visit === here && next(), 340);
        }
      })
    );

    const focusEl = step.bind ? step.bind(screen) : null;
    refresh();

    // Ask the question, then let the answers rise in
    setTimeout(() => {
      say(screen, step.say()).then(() => {
        screen.querySelector(".ob-hint")?.classList.add("in");
        screen.querySelector(".ob-steps")?.classList.add("in");
        const body = screen.querySelector(".ob-body");
        if (body) body.classList.replace("is-waiting", "is-ready");
        if (focusEl) setTimeout(() => focusEl.focus({ preventScroll: true }), 200);
      });
    }, 260);
  }

  function next() {
    if (busy || settling()) return;
    const step = steps[index];
    if (!step.valid()) return;
    if (overlay.classList.contains("is-talking")) typingRun++; // finish the line instantly
    if (index < steps.length - 1) show(index + 1, 1);
    else save();
  }

  async function save() {
    busy = true;
    cta.disabled = true;
    cta.classList.add("loading");
    cta.textContent = "Setting up your pass";
    const screen = stage.querySelector(".ob-screen");
    if (screen) {
      setMood(screen.querySelector(".ob-mascot"), "lift");
      say(screen, "Hold on, printing your pass…", { speed: 18 });
    }
    try {
      const res = await api("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: answers.name.trim(),
          member_type: answers.member_type || "student",
          ...(answers.member_type === "staff"
            ? { branch: "" }
            : { roll_no: answers.roll_no.trim(), branch: answers.branch === "Other" ? "" : answers.branch }),
          gender: answers.gender,
          goal: answers.goal,
          training_days: [...answers.days],
          complete_onboarding: true,
        }),
      });
      busy = false;
      finish(res.student);
    } catch (err) {
      busy = false;
      cta.classList.remove("loading");
      // A taken roll number sends them back to that question
      if (err.status === 409) {
        show(steps.findIndex((s) => s.key === "roll"), -1);
        setTimeout(() => { errorEl.textContent = err.message; }, 50);
      } else {
        if (screen) setMood(screen.querySelector(".ob-mascot"), "sad");
        errorEl.textContent = err.message || "Something went wrong. Try again.";
        refresh();
      }
    }
  }

  function finish(savedStudent) {
    typingRun++;
    const old = stage.querySelector(".ob-screen");
    if (old) {
      old.classList.add("leave-left");
      setTimeout(() => old.remove(), 320);
    }
    overlay.classList.add("is-done");
    fill.style.transform = "scaleX(1)";
    back.style.visibility = "hidden";
    skip.style.visibility = "hidden";

    // The payoff: their own pass, real and ready to scan
    let qr = "";
    if (typeof window.qrcode === "function" && savedStudent?.qr_token) {
      const code = window.qrcode(0, "M");
      code.addData(savedStudent.qr_token);
      code.make();
      qr = `<img src="${code.createDataURL(6, 24)}" alt="Your gym pass QR" />`;
    }
    const slots = slotsFor(timing, answers.gender);
    const screen = document.createElement("div");
    screen.className = "ob-screen ob-done enter from-right";
    screen.innerHTML = `
      <div class="ob-burst" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--a:${i * (360 / 14)}deg"></i>`).join("")}</div>
      <div class="ob-ready">
        <h1 class="ob-say"></h1>
        <p class="ob-hint">Show it at the gate. I'll count every day you train.</p>
        <div class="ob-ticket">
          <span class="ob-mascot">${mascot("excited", { size: 168, label: "Rep, the gym mascot" })}</span>
          <div class="ob-ticket-card">
            <div class="ob-ticket-who"><strong>${escapeHtml(savedStudent?.name || answers.name)}</strong><span>${escapeHtml(savedStudent?.roll_no || answers.roll_no)}</span>
              ${slots?.length ? `<small>${slots.map(escapeHtml).join("<br/>")}</small>` : ""}</div>
            ${qr}
          </div>
        </div>
      </div>`;
    stage.appendChild(screen);
    requestAnimationFrame(() => requestAnimationFrame(() => screen.classList.remove("enter")));

    errorEl.textContent = "";
    cta.classList.remove("loading");
    cta.textContent = "Let's train";
    cta.disabled = false;
    say(screen, "Your pass is ready!").then(() => screen.querySelector(".ob-hint")?.classList.add("in"));
    cta.onclick = () => close(savedStudent);
  }

  function close(savedStudent) {
    overlay.classList.add("closing");
    document.documentElement.classList.remove("ob-lock");
    document.removeEventListener("keydown", onKey);
    setTimeout(() => overlay.remove(), 450);
    if (onDone) onDone(savedStudent);
  }

  function onKey(e) {
    if (e.key === "Enter" && !overlay.classList.contains("is-done")) {
      e.preventDefault();
      next();
    }
  }

  cta.addEventListener("click", () => {
    if (!overlay.classList.contains("is-done")) next();
  });
  back.addEventListener("click", () => index > 0 && !busy && !settling() && show(index - 1, -1));
  skip.addEventListener("click", () => {
    next();
  });
  document.addEventListener("keydown", onKey);

  show(0, 1);
}
