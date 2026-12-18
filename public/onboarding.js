// First-login onboarding: Rep, the mascot, asks one question at a time in a
// speech bubble, types it out, then reacts to each answer.
import { api, escapeHtml, icon } from "/shared.js?v=21";
import { mascot, setMood, hop, cloud } from "/mascot.js?v=21";

const GOALS = [
  { value: "muscle", title: "Build muscle", sub: "Size and shape", mood: "fired", say: "Let's build some muscle!" },
  { value: "fat-loss", title: "Lose fat", sub: "Lean out, feel lighter", mood: "excited", say: "Lean and light. We'll get there." },
  { value: "strength", title: "Get stronger", sub: "Lift heavier", mood: "lift", say: "Heavier every week. Love it." },
  { value: "fitness", title: "Get fit", sub: "Stamina and health", mood: "happy", say: "Stamina and health. Great pick." },
  { value: "active", title: "Stay active", sub: "Keep a routine going", mood: "proud", say: "Showing up is half the work." },
];

const EXPERIENCE = [
  { value: "beginner", title: "Just starting", sub: "New, or under 6 months", mood: "happy", say: "Everyone starts somewhere. I've got you." },
  { value: "intermediate", title: "Some experience", sub: "6 months to 2 years", mood: "proud", say: "Nice, you know the drill." },
  { value: "advanced", title: "Experienced", sub: "More than 2 years", mood: "fired", say: "A veteran! Show them how it's done." },
];

const BRANCHES = ["CSE", "ECE", "DSAI"];
const ROLL_RE = /^\d{5}[A-Z]{2,}\d{2,}$/;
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
    goal: student?.goal || "",
    experience: student?.experience || "",
    weekly_target: student?.weekly_target || 3,
    phone: student?.phone || "",
  };

  const maleSlots = timing?.maleSlots?.join("  ·  ") || "Set by admin";
  const femaleSlots = timing?.femaleSlots?.join("  ·  ") || "Set by admin";
  const hi = () => escapeHtml(firstName(answers.name));

  // Each step: say() -> what Rep asks, mood, render() -> answer UI, valid(),
  // auto: advance on pick, react(value) -> [mood, line] after a pick
  const steps = [
    {
      key: "welcome",
      chrome: false,
      cta: "Let's go",
      mood: "excited",
      say: () => `Hey ${hi()}! I'm Rep.`,
      hint: () => `Your gym buddy at ${escapeHtml(gymName || "IIIT-NR Gym")}. Let's set you up in about 30 seconds.`,
      valid: () => true,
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
      say: () => `Nice to meet you, ${hi()}! What's your roll number?`,
      hint: () => "It's on your college ID, like 24100BTCSE042.",
      render: () => `<input class="ob-input ob-mono ob-in" id="obRoll" type="text" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="24100BTCSE042" value="${escapeHtml(answers.roll_no)}" />`,
      bind: (root) => {
        const el = root.querySelector("#obRoll");
        el.addEventListener("input", () => {
          el.value = el.value.toUpperCase().replace(/\s+/g, "");
          answers.roll_no = el.value;
          const m = el.value.match(/BT(CSE|ECE|DSAI)/);
          if (m && !answers.branch) answers.branch = m[1];
          refresh();
        });
        return el;
      },
      valid: () => answers.roll_no.trim().length >= 5,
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
      hint: () => "Men and women have separate time slots.",
      auto: true,
      render: () => `
        <div class="ob-stack">
          <button type="button" class="ob-opt ob-opt-hours ob-in" style="--i:0" data-field="gender" data-value="Male">
            <span class="ob-dot male"></span>
            <span><strong>Male hours</strong><small>${escapeHtml(maleSlots)}</small></span>
            <span class="ob-check">${icon("check")}</span>
          </button>
          <button type="button" class="ob-opt ob-opt-hours ob-in" style="--i:1" data-field="gender" data-value="Female">
            <span class="ob-dot female"></span>
            <span><strong>Female hours</strong><small>${escapeHtml(femaleSlots)}</small></span>
            <span class="ob-check">${icon("check")}</span>
          </button>
        </div>`,
      react: (v) => ["proud", `Got it. I'll only show you the ${v.toLowerCase()} hours.`],
      valid: () => Boolean(answers.gender),
    },
    {
      key: "goal",
      mood: "fired",
      say: () => "What are we training for?",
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
    {
      key: "experience",
      mood: "curious",
      say: () => "How long have you been training?",
      auto: true,
      render: () => `
        <div class="ob-stack">
          ${EXPERIENCE.map((g, i) => `
            <button type="button" class="ob-opt ob-in" style="--i:${i}" data-field="experience" data-value="${g.value}">
              <span class="ob-bars" data-level="${i + 1}" aria-hidden="true"><i></i><i></i><i></i></span>
              <span><strong>${g.title}</strong><small>${g.sub}</small></span>
              <span class="ob-check">${icon("check")}</span>
            </button>`).join("")}
        </div>`,
      react: (v) => {
        const g = EXPERIENCE.find((x) => x.value === v);
        return [g.mood, g.say];
      },
      valid: () => Boolean(answers.experience),
    },
    {
      key: "target",
      mood: () => targetMood(answers.weekly_target),
      say: () => "How many days a week can you show up?",
      hint: () => targetLine(answers.weekly_target),
      render: () => `
        <div class="ob-target ob-in">
          <button type="button" class="ob-step" data-delta="-1" aria-label="Fewer days">&minus;</button>
          <div class="ob-target-num"><span id="obTarget">${answers.weekly_target}</span><small>days / week</small></div>
          <button type="button" class="ob-step" data-delta="1" aria-label="More days">+</button>
        </div>
        <div class="ob-week ob-in" style="--i:1" id="obWeek">
          ${["M", "T", "W", "T", "F", "S", "S"].map((d) => `<span>${d}</span>`).join("")}
        </div>`,
      bind: (root) => {
        const paint = (live) => {
          root.querySelector("#obTarget").textContent = answers.weekly_target;
          root.querySelectorAll("#obWeek span").forEach((el, i) => {
            el.classList.toggle("on", i < answers.weekly_target);
          });
          if (live) {
            setMood(root.querySelector(".ob-mascot"), targetMood(answers.weekly_target));
            const hint = root.querySelector(".ob-hint");
            if (hint) hint.textContent = targetLine(answers.weekly_target);
          }
        };
        root.querySelectorAll(".ob-step").forEach((b) =>
          b.addEventListener("click", () => {
            answers.weekly_target = Math.min(7, Math.max(1, answers.weekly_target + Number(b.dataset.delta)));
            const num = root.querySelector(".ob-target-num");
            num.classList.remove("bump");
            void num.offsetWidth;
            num.classList.add("bump");
            paint(true);
          })
        );
        paint(false);
      },
      valid: () => true,
    },
    {
      key: "phone",
      mood: "happy",
      say: () => "Last one! A phone number, in case staff need to reach you.",
      hint: () => "Optional. Only staff can see it.",
      optional: true,
      render: () => `<input class="ob-input ob-mono ob-in" id="obPhone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="10-digit number" value="${escapeHtml(answers.phone)}" />`,
      bind: (root) => {
        const el = root.querySelector("#obPhone");
        el.addEventListener("input", () => { answers.phone = el.value.replace(/[^\d+ ]/g, ""); el.value = answers.phone; refresh(); });
        return el;
      },
      valid: () => !answers.phone || answers.phone.replace(/\D/g, "").length >= 10,
      cta: "Finish",
    },
  ];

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
  const fill = overlay.querySelector(".ob-progress-fill");
  const errorEl = overlay.querySelector(".ob-error");

  let index = 0;
  let busy = false;
  let typingRun = 0; // bumps on every new line, so an old typewriter stops

  function refresh() {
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
    const step = steps[index];
    errorEl.textContent = "";

    const old = stage.querySelector(".ob-screen");
    if (old) {
      old.classList.add(dir > 0 ? "leave-left" : "leave-right");
      setTimeout(() => old.remove(), 320);
    }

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
           ${chatHtml(step, 92)}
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
        markSelected(screen);
        if (navigator.vibrate) navigator.vibrate(8);

        const reaction = step.react?.(b.dataset.value);
        if (reaction) {
          const [mood, line] = reaction;
          setMood(screen.querySelector(".ob-mascot"), mood);
          hop(screen.querySelector(".ob-mascot"));
          const hint = screen.querySelector(".ob-hint");
          if (hint) hint.classList.add("gone");
          say(screen, escapeHtml(line), { speed: 16 }).then(() => {
            if (step.auto && steps[index] === step) setTimeout(() => next(), 650);
          });
        } else {
          hop(screen.querySelector(".ob-mascot"));
          refresh();
          if (step.auto) setTimeout(() => next(), 340);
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
    if (busy) return;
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
          roll_no: answers.roll_no.trim(),
          branch: answers.branch === "Other" ? "" : answers.branch,
          gender: answers.gender,
          goal: answers.goal,
          experience: answers.experience,
          weekly_target: answers.weekly_target,
          phone: answers.phone.trim(),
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

    const done = { mood: "excited", hint: () => "Show your pass at the gate and I'll count every day you train." };
    const screen = document.createElement("div");
    screen.className = "ob-screen ob-done enter from-right";
    screen.innerHTML = `
      <div class="ob-burst" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--a:${i * (360 / 14)}deg"></i>`).join("")}</div>
      <div class="ob-welcome">${chatHtml(done, 176, true)}</div>`;
    stage.appendChild(screen);
    requestAnimationFrame(() => requestAnimationFrame(() => screen.classList.remove("enter")));

    errorEl.textContent = "";
    cta.classList.remove("loading");
    cta.textContent = "Show my pass";
    say(screen, `You're all set, ${hi()}!`).then(() => screen.querySelector(".ob-hint")?.classList.add("in"));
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
  back.addEventListener("click", () => index > 0 && !busy && show(index - 1, -1));
  skip.addEventListener("click", () => {
    answers.phone = "";
    next();
  });
  document.addEventListener("keydown", onKey);

  show(0, 1);
}
