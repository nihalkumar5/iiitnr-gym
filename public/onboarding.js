// First-login onboarding: a full-screen, one-question-per-screen flow.
import { api, escapeHtml, icon } from "/shared.js?v=21";
import { mascot, setMood, hop, setMascotGender } from "/mascot.js?v=21";

const STEP_MOOD = { name: "happy", roll: "curious", branch: "happy", hours: "curious", goal: "fired", experience: "curious", target: "happy", phone: "happy" };
const targetMood = (n) => (n <= 2 ? "sleepy" : n <= 4 ? "happy" : n <= 5 ? "fired" : n <= 6 ? "excited" : "lift");

const GOALS = [
  { value: "muscle", title: "Build muscle", sub: "Size and shape" },
  { value: "fat-loss", title: "Lose fat", sub: "Lean out, feel lighter" },
  { value: "strength", title: "Get stronger", sub: "Lift heavier" },
  { value: "fitness", title: "Get fit", sub: "Stamina and health" },
  { value: "active", title: "Stay active", sub: "Keep a routine going" },
];

const EXPERIENCE = [
  { value: "beginner", title: "Just starting", sub: "New, or under 6 months" },
  { value: "intermediate", title: "Some experience", sub: "6 months to 2 years" },
  { value: "advanced", title: "Experienced", sub: "More than 2 years" },
];

const BRANCHES = ["CSE", "ECE", "DSAI"];
const ROLL_RE = /^\d{5}[A-Z]{2,}\d{2,}$/;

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

  // Each step: render() -> html, valid() -> bool, optional autoAdvance for single choice
  const steps = [
    {
      key: "welcome",
      chrome: false,
      cta: "Let's go",
      render: () => `
        <div class="ob-welcome">
          <div class="ob-mascot">${mascot("excited", { size: 150, label: "Rep, the gym mascot" })}</div>
          <p class="ob-kicker ob-in">${escapeHtml(gymName || "IIIT-NR Gym")}</p>
          <h1 class="ob-title ob-in">Hey ${escapeHtml(firstName(answers.name))},<br/>welcome in.</h1>
          <p class="ob-sub ob-in">A few quick questions to set up your pass and track your training. It takes about 30 seconds.</p>
        </div>`,
      valid: () => true,
    },
    {
      key: "name",
      q: "What should we call you?",
      hint: "This name goes on your pass and ID card.",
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
      q: "Your roll number?",
      hint: "It's on your college ID, like 24100BTCSE042.",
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
      q: "Which branch are you in?",
      auto: true,
      render: () => `
        <div class="ob-grid-3">
          ${BRANCHES.map((b, i) => `
            <button type="button" class="ob-opt ob-opt-center ob-in" style="--i:${i}" data-field="branch" data-value="${b}">
              <strong>${b}</strong>
            </button>`).join("")}
        </div>
        <button type="button" class="ob-link ob-in" style="--i:3" data-field="branch" data-value="Other">Something else</button>`,
      valid: () => Boolean(answers.branch),
    },
    {
      key: "hours",
      q: "Which gym hours are yours?",
      hint: "Men and women have separate time slots.",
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
      valid: () => Boolean(answers.gender),
    },
    {
      key: "goal",
      q: "What's your main goal?",
      hint: "Pick the one that matters most right now.",
      auto: true,
      render: () => `
        <div class="ob-stack">
          ${GOALS.map((g, i) => `
            <button type="button" class="ob-opt ob-in" style="--i:${i}" data-field="goal" data-value="${g.value}">
              <span><strong>${g.title}</strong><small>${g.sub}</small></span>
              <span class="ob-check">${icon("check")}</span>
            </button>`).join("")}
        </div>`,
      valid: () => Boolean(answers.goal),
    },
    {
      key: "experience",
      q: "How long have you been training?",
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
      valid: () => Boolean(answers.experience),
    },
    {
      key: "target",
      q: "How many days a week will you train?",
      hint: "We'll track your streak and week against this.",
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
        const paint = () => {
          root.querySelector("#obTarget").textContent = answers.weekly_target;
          root.querySelectorAll("#obWeek span").forEach((el, i) => {
            el.classList.toggle("on", i < answers.weekly_target);
          });
          setMood(root.querySelector(".ob-mascot"), targetMood(answers.weekly_target));
        };
        root.querySelectorAll(".ob-step").forEach((b) =>
          b.addEventListener("click", () => {
            answers.weekly_target = Math.min(7, Math.max(1, answers.weekly_target + Number(b.dataset.delta)));
            const num = root.querySelector(".ob-target-num");
            num.classList.remove("bump");
            void num.offsetWidth;
            num.classList.add("bump");
            paint();
          })
        );
        paint();
      },
      valid: () => true,
    },
    {
      key: "phone",
      q: "Phone number?",
      hint: "Optional. Only staff can see it.",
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

  setMascotGender(answers.gender);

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
  let direction = 1;
  let busy = false;

  function refresh() {
    const step = steps[index];
    cta.disabled = !step.valid();
    cta.textContent = step.cta || "Continue";
  }

  function markSelected(root) {
    root.querySelectorAll("[data-field]").forEach((b) => {
      b.classList.toggle("selected", answers[b.dataset.field] === b.dataset.value);
    });
  }

  function show(newIndex, dir = 1) {
    index = newIndex;
    direction = dir;
    const step = steps[index];
    errorEl.textContent = "";

    const old = stage.querySelector(".ob-screen");
    if (old) {
      old.classList.add(dir > 0 ? "leave-left" : "leave-right");
      setTimeout(() => old.remove(), 320);
    }

    const screen = document.createElement("div");
    screen.className = `ob-screen enter ${dir > 0 ? "from-right" : "from-left"}`;
    screen.innerHTML = step.chrome === false
      ? step.render()
      : `<div class="ob-q">
           <div class="ob-mascot ob-in">${mascot(step.key === "target" ? targetMood(answers.weekly_target) : STEP_MOOD[step.key] || "happy", { size: 80 })}</div>
           <p class="ob-count ob-in">${index} of ${steps.length - 1}</p>
           <h2 class="ob-title ob-in">${step.q}</h2>
           ${step.hint ? `<p class="ob-sub ob-in">${step.hint}</p>` : ""}
           <div class="ob-body">${step.render()}</div>
         </div>`;
    stage.appendChild(screen);
    requestAnimationFrame(() => requestAnimationFrame(() => screen.classList.remove("enter")));

    overlay.classList.toggle("is-welcome", step.chrome === false);
    back.style.visibility = index === 0 ? "hidden" : "visible";
    skip.style.visibility = step.optional ? "visible" : "hidden";
    fill.style.transform = `scaleX(${index / (steps.length - 1)})`;

    markSelected(screen);
    screen.querySelectorAll("[data-field]").forEach((b) =>
      b.addEventListener("click", () => {
        answers[b.dataset.field] = b.dataset.value;
        if (b.dataset.field === "gender") {
          setMascotGender(b.dataset.value);
          const slot = screen.querySelector(".ob-mascot");
          if (slot) slot.innerHTML = mascot(STEP_MOOD[step.key] || "happy", { size: 80 });
        }
        markSelected(screen);
        refresh();
        hop(screen.querySelector(".ob-mascot"));
        if (navigator.vibrate) navigator.vibrate(8);
        if (step.auto) setTimeout(() => next(), 340);
      })
    );

    const focusEl = step.bind ? step.bind(screen) : null;
    if (focusEl) setTimeout(() => focusEl.focus({ preventScroll: true }), 360);
    refresh();
  }

  function next() {
    if (busy) return;
    const step = steps[index];
    if (!step.valid()) return;
    if (index < steps.length - 1) show(index + 1, 1);
    else save();
  }

  async function save() {
    busy = true;
    cta.disabled = true;
    cta.classList.add("loading");
    cta.textContent = "Setting up your pass";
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
      finish(res.student);
    } catch (err) {
      busy = false;
      cta.classList.remove("loading");
      // A taken roll number sends them back to that question
      if (err.status === 409) {
        show(steps.findIndex((s) => s.key === "roll"), -1);
        setTimeout(() => { errorEl.textContent = err.message; }, 50);
      } else {
        errorEl.textContent = err.message || "Something went wrong. Try again.";
        refresh();
      }
    }
  }

  function finish(savedStudent) {
    const old = stage.querySelector(".ob-screen");
    if (old) {
      old.classList.add("leave-left");
      setTimeout(() => old.remove(), 320);
    }
    overlay.classList.add("is-done");
    fill.style.transform = "scaleX(1)";
    back.style.visibility = "hidden";
    skip.style.visibility = "hidden";

    const screen = document.createElement("div");
    screen.className = "ob-screen ob-done enter from-right";
    screen.innerHTML = `
      <div class="ob-burst" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg"></i>`).join("")}</div>
      <div class="ob-mascot">${mascot("excited", { size: 140, label: "Rep is celebrating" })}</div>
      <h2 class="ob-title ob-in">You're all set, ${escapeHtml(firstName(answers.name))}.</h2>
      <p class="ob-sub ob-in">Your pass is ready. Show it at the gate and we'll track every day you train.</p>`;
    stage.appendChild(screen);
    requestAnimationFrame(() => requestAnimationFrame(() => screen.classList.remove("enter")));

    errorEl.textContent = "";
    cta.classList.remove("loading");
    cta.disabled = false;
    cta.textContent = "Show my pass";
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
