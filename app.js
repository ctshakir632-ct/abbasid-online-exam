// ===== app.js (Admission Gate + English UI + Malayalam Exam Content) =====
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwP1JP4uuQYXZUh90jZI-PhYj5hwm3c3xcph66uPOd4DoW9gvcjEpOxI77TmJLnTgmmYA/exec";
const EXAM_DURATION_MINUTES = 30;
const MAX_PART_A = 10; // out of 13 (0.5 mark each)
const MAX_PART_B = 15; // out of 20 (1 mark each)

let student = { admissionNo: "", name: "", email: "", setNo: 1 };
let partAQuestions = [];
let partBQuestions = [];
let answers = {}; // { questionId: optionIndex }
let examActive = false;
let isSubmitted = false;
let timerInterval = null;
let endTime = 0;
let antiCheatArmedAt = 0;
let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3600);
}

// Seeded shuffle for unique sets & option randomization
function seededShuffle(array, seed) {
  const arr = [...array];
  let m = arr.length, t, i;
  let s = seed * 9301 + 49297;
  while (m) {
    s = (s * 9301 + 49297) % 233280;
    i = Math.floor((s / 233280) * m--);
    t = arr[m];
    arr[m] = arr[i];
    arr[i] = t;
  }
  return arr;
}

function getQuestionsForSet(setNo) {
  const r = Math.max(1, parseInt(setNo, 10) || 1);
  const setA = HALF_MARK_POOL.length >= r * 13
    ? HALF_MARK_POOL.slice((r - 1) * 13, r * 13)
    : seededShuffle(HALF_MARK_POOL, r * 17).slice(0, 13);

  const setB = ONE_MARK_POOL.length >= r * 20
    ? ONE_MARK_POOL.slice((r - 1) * 20, r * 20)
    : seededShuffle(ONE_MARK_POOL, r * 31).slice(0, 20);

  const randomizeOpts = (qObj, marks, seedBase) => {
    const indexed = qObj.opts.map((text, idx) => ({ text, isCorrect: idx === qObj.ans }));
    const shuffled = seededShuffle(indexed, seedBase);
    return {
      id: qObj.id,
      q: qObj.q,
      marks,
      opts: shuffled.map(o => o.text),
      ans: shuffled.findIndex(o => o.isCorrect)
    };
  };

  return {
    partA: setA.map((q, idx) => randomizeOpts(q, 0.5, r * 100 + idx)),
    partB: setB.map((q, idx) => randomizeOpts(q, 1, r * 200 + idx))
  };
}

// ===== STEP 1: VERIFY ADMISSION NUMBER GATE =====
document.getElementById("verify-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const admInput = document.getElementById("admission-no").value.trim().toUpperCase();
  const errEl = document.getElementById("gate-error");
  const btn = document.getElementById("verify-btn");

  errEl.classList.add("hidden");
  if (!admInput) return;

  if (localStorage.getItem(`exam_used_adm_${admInput}`)) {
    errEl.textContent = "Access Denied: This Admission Number has already been used on this device.";
    errEl.classList.remove("hidden");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Verifying Admission Number...";

  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "verify", admissionNo: admInput })
    });
    const data = await res.json();

    if (data.status !== "ok") {
      errEl.textContent = data.message || "Invalid Admission Number.";
      errEl.classList.remove("hidden");
      btn.disabled = false;
      btn.textContent = "Verify & Enter Portal";
      return;
    }

    // Verified! Unlock Welcome & Guidelines screen
    student = data.student;
    document.getElementById("welcome-student-name").textContent = student.name || "Verified Student";
    document.getElementById("welcome-adm-no").textContent = student.admissionNo;
    document.getElementById("student-email").value = student.email || "";

    document.getElementById("gate-screen").classList.add("hidden");
    document.getElementById("welcome-screen").classList.remove("hidden");
  } catch (err) {
    errEl.textContent = "Connection error. Please verify your internet or SCRIPT_URL.";
    errEl.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Verify & Enter Portal";
  }
});

document.getElementById("change-adm-btn").addEventListener("click", () => {
  document.getElementById("welcome-screen").classList.add("hidden");
  document.getElementById("gate-screen").classList.remove("hidden");
  document.getElementById("admission-no").value = "";
  document.getElementById("admission-no").focus();
});

// ===== STEP 2: LOCK ATTEMPT & START EXAM =====
document.getElementById("start-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("student-email").value.trim();
  const errEl = document.getElementById("start-error");
  const btn = document.getElementById("start-btn");

  errEl.classList.add("hidden");
  btn.disabled = true;
  btn.textContent = "Preparing Your Question Paper...";

  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "start",
        admissionNo: student.admissionNo,
        name: student.name,
        email
      })
    });
    const data = await res.json();

    if (data.status !== "ok") {
      errEl.textContent = data.message || "Unable to start examination.";
      errEl.classList.remove("hidden");
      btn.disabled = false;
      btn.textContent = "Start Examination Now";
      return;
    }

    student.email = email;
    localStorage.setItem(`exam_used_adm_${student.admissionNo.toUpperCase()}`, "started");
    launchExam();
  } catch (err) {
    errEl.textContent = "Server error while starting exam. Please try again.";
    errEl.classList.remove("hidden");
    btn.disabled = false;
    btn.textContent = "Start Examination Now";
  }
});

function launchExam() {
  const sets = getQuestionsForSet(student.setNo);
  partAQuestions = sets.partA;
  partBQuestions = sets.partB;

  // Populate Sidebar Profile
  document.getElementById("sidebar-name").textContent = student.name;
  document.getElementById("sidebar-adm").textContent = `Adm No: ${student.admissionNo}`;
  document.getElementById("sidebar-avatar").textContent = (student.name || "S").charAt(0).toUpperCase();

  renderSection(partAQuestions, "section-a-container", "palette-a", "A", 1);
  renderSection(partBQuestions, "section-b-container", "palette-b", "B", 14);

  document.getElementById("welcome-screen").classList.add("hidden");
  document.getElementById("exam-screen").classList.remove("hidden");

  examActive = true;
  antiCheatArmedAt = Date.now() + 3000;
  endTime = Date.now() + EXAM_DURATION_MINUTES * 60 * 1000;

  timerInterval = setInterval(updateTimer, 1000);
  updateTimer();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function renderSection(questions, containerId, paletteId, sectionCode, startNumber) {
  const container = document.getElementById(containerId);
  const palette = document.getElementById(paletteId);
  container.innerHTML = "";
  palette.innerHTML = "";

  questions.forEach((item, idx) => {
    const displayNum = startNumber + idx;

    // Sidebar navigator button
    const palBtn = document.createElement("button");
    palBtn.type = "button";
    palBtn.className = "pal-btn";
    palBtn.id = `pal-${item.id}`;
    palBtn.textContent = displayNum;
    palBtn.addEventListener("click", () => {
      document.getElementById(`card-${item.id}`).scrollIntoView({ behavior: "smooth", block: "center" });
    });
    palette.appendChild(palBtn);

    // Question card
    const card = document.createElement("div");
    card.className = "q-card";
    card.id = `card-${item.id}`;

    let optionsHtml = "";
    item.opts.forEach((optText, optIdx) => {
      optionsHtml += `
        <label class="option-label ml-text" id="opt-${item.id}-${optIdx}">
          <input type="radio" name="q-${item.id}" value="${optIdx}"
                 onchange="handleOptionChange('${item.id}', ${optIdx}, '${sectionCode}')" />
          <span>${optText}</span>
        </label>`;
    });

    card.innerHTML = `
      <div class="q-top">
        <span class="q-num">Question ${displayNum}</span>
        <span class="q-marks">${item.marks} ${item.marks === 1 ? "Mark" : "Mark"}</span>
      </div>
      <p class="q-text ml-text">${item.q}</p>
      <div class="options-grid">${optionsHtml}</div>
      <button type="button" id="clear-${item.id}" class="btn btn-clear hidden"
              onclick="clearAnswer('${item.id}')">Clear Selection</button>
    `;
    container.appendChild(card);
  });
}

function getSectionCounts() {
  let countA = 0, countB = 0;
  partAQuestions.forEach(q => { if (answers[q.id] !== undefined) countA++; });
  partBQuestions.forEach(q => { if (answers[q.id] !== undefined) countB++; });
  return { countA, countB, total: countA + countB };
}

function updateProgressUI() {
  const { countA, countB, total } = getSectionCounts();
  document.getElementById("count-a").textContent = countA;
  document.getElementById("count-b").textContent = countB;
  document.getElementById("bar-a").style.width = `${(countA / MAX_PART_A) * 100}%`;
  document.getElementById("bar-b").style.width = `${(countB / MAX_PART_B) * 100}%`;
  document.getElementById("pill-a").textContent = `${countA} / ${MAX_PART_A} Answered`;
  document.getElementById("pill-b").textContent = `${countB} / ${MAX_PART_B} Answered`;
  document.getElementById("bottom-total").textContent = total;
  document.getElementById("mobile-progress").textContent = `Answered: ${total}/25 (A:${countA}, B:${countB})`;
}

window.handleOptionChange = function (qId, optIdx, sectionCode) {
  const alreadyAnswered = answers[qId] !== undefined;
  const { countA, countB } = getSectionCounts();

  if (!alreadyAnswered) {
    if (sectionCode === "A" && countA >= MAX_PART_A) {
      document.querySelectorAll(`input[name="q-${qId}"]`).forEach(r => r.checked = false);
      showToast("Part A limit reached (10/10). Clear another Part A answer first to choose this one.");
      return;
    }
    if (sectionCode === "B" && countB >= MAX_PART_B) {
      document.querySelectorAll(`input[name="q-${qId}"]`).forEach(r => r.checked = false);
      showToast("Part B limit reached (15/15). Clear another Part B answer first to choose this one.");
      return;
    }
  }

  answers[qId] = optIdx;
  document.getElementById(`card-${qId}`).classList.add("answered");
  document.getElementById(`pal-${qId}`).classList.add("answered");
  document.getElementById(`clear-${qId}`).classList.remove("hidden");

  document.querySelectorAll(`#card-${qId} .option-label`).forEach(lbl => lbl.classList.remove("selected"));
  document.getElementById(`opt-${qId}-${optIdx}`).classList.add("selected");
  updateProgressUI();
};

window.clearAnswer = function (qId) {
  delete answers[qId];
  document.querySelectorAll(`input[name="q-${qId}"]`).forEach(r => r.checked = false);
  document.querySelectorAll(`#card-${qId} .option-label`).forEach(lbl => lbl.classList.remove("selected"));
  document.getElementById(`card-${qId}`).classList.remove("answered");
  document.getElementById(`pal-${qId}`).classList.remove("answered");
  document.getElementById(`clear-${qId}`).classList.add("hidden");
  updateProgressUI();
};

function updateTimer() {
  const remaining = Math.max(0, endTime - Date.now());
  const mins = Math.floor(remaining / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);
  const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  document.getElementById("timer-display").textContent = formatted;
  document.getElementById("mobile-timer-display").textContent = formatted;

  const timerCard = document.getElementById("timer-card");
  timerCard.classList.toggle("warning", remaining <= 300000 && remaining > 60000);
  timerCard.classList.toggle("danger", remaining <= 60000);

  if (remaining <= 0) {
    submitExam("Time Expired (Auto-Submit)", false);
  }
}

// ===== ANTI-CHEAT SAFEGUARDS =====
document.addEventListener("visibilitychange", () => {
  if (document.hidden && examActive && !isSubmitted && Date.now() > antiCheatArmedAt) {
    submitExam("Tab Switched or Minimized (Auto-Submit)", false);
  }
});

window.addEventListener("blur", () => {
  if (examActive && !isSubmitted && Date.now() > antiCheatArmedAt) {
    submitExam("Left Examination Window (Auto-Submit)", false);
  }
});

window.addEventListener("pagehide", () => {
  if (examActive && !isSubmitted) {
    submitExam("Tab Closed or Refreshed (Auto-Submit)", true);
  }
});

// ===== SUBMIT CONFIRMATION MODAL =====
function openConfirmModal() {
  const { countA, countB, total } = getSectionCounts();
  document.getElementById("confirm-summary").textContent =
    `You have answered ${total} out of 25 questions (Part A: ${countA}/10, Part B: ${countB}/15).`;
  document.getElementById("confirm-modal").classList.remove("hidden");
}

document.getElementById("sidebar-submit-btn").addEventListener("click", openConfirmModal);
document.getElementById("bottom-submit-btn").addEventListener("click", openConfirmModal);
document.getElementById("cancel-submit-btn").addEventListener("click", () => {
  document.getElementById("confirm-modal").classList.add("hidden");
});
document.getElementById("final-submit-btn").addEventListener("click", () => {
  document.getElementById("confirm-modal").classList.add("hidden");
  submitExam("Submitted Manually by Student", false);
});

function buildPayload(reason) {
  const all = [...partAQuestions, ...partBQuestions];
  let score = 0;
  let answeredCount = 0;
  const review = [];

  all.forEach((q) => {
    const chosen = answers[q.id];
    let status = "Skipped";
    let selectedText = "Not Answered";

    if (chosen !== undefined) {
      answeredCount++;
      selectedText = q.opts[chosen];
      if (chosen === q.ans) {
        score += q.marks;
        status = "Correct";
      } else {
        status = "Incorrect";
      }
    }

    review.push({
      question: q.q,
      marks: q.marks,
      selectedText,
      correctText: q.opts[q.ans],
      status
    });
  });

  return {
    action: "submit",
    admissionNo: student.admissionNo,
    name: student.name,
    email: student.email,
    setNo: student.setNo,
    score,
    answeredCount,
    reason,
    review
  };
}

async function submitExam(reason, useBeacon) {
  if (isSubmitted) return;
  isSubmitted = true;
  examActive = false;
  clearInterval(timerInterval);
  localStorage.setItem(`exam_used_adm_${student.admissionNo.toUpperCase()}`, "submitted");

  const payload = buildPayload(reason);

  if (useBeacon && navigator.sendBeacon) {
    const blob = new Blob([JSON.stringify(payload)], { type: "text/plain;charset=utf-8" });
    navigator.sendBeacon(SCRIPT_URL, blob);
    return;
  }

  renderResultScreen(payload);

  try {
    await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const banner = document.getElementById("email-status-banner");
    banner.textContent = "Result and Answer Key have been sent to the Teacher and your email address.";
    banner.classList.add("done");
  } catch (e) {
    document.getElementById("email-status-banner").textContent =
      "Your result is displayed below (email dispatch encountered a network issue).";
  }
}

function renderResultScreen(payload) {
  document.getElementById("exam-screen").classList.add("hidden");
  document.getElementById("confirm-modal").classList.add("hidden");
  document.getElementById("result-screen").classList.remove("hidden");

  document.getElementById("result-name").textContent = payload.name;
  document.getElementById("result-meta").textContent =
    `Admission No: ${payload.admissionNo}  •  Answered: ${payload.answeredCount} / 25`;
  document.getElementById("result-reason").textContent = `Status: ${payload.reason}`;
  document.getElementById("final-score").textContent = payload.score;

  const container = document.getElementById("review-container");
  container.innerHTML = "";

  payload.review.forEach((item, idx) => {
    const cls = item.status === "Correct" ? "correct" : (item.status === "Incorrect" ? "wrong" : "skipped");
    const div = document.createElement("div");
    div.className = `review-item ${cls}`;
    div.innerHTML = `
      <p class="ml-text"><strong>${idx + 1}. ${item.question}</strong> <small>(${item.marks}M)</small></p>
      <p>Your Answer: <strong class="ml-text">${item.selectedText}</strong> — <em>${item.status}</em></p>
      <p style="color:#065f46;">Correct Answer: <strong class="ml-text">${item.correctText}</strong></p>
    `;
    container.appendChild(div);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}