// ===== app.js =====
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwP1JP4uuQYXZUh90jZI-PhYj5hwm3c3xcph66uPOd4DoW9gvcjEpOxI77TmJLnTgmmYA/exec"; // <-- ഇവിടെ URL നൽകുക
const EXAM_DURATION_MINUTES = 30; // പരീക്ഷാ സമയം (മിനിറ്റിൽ)
const MAX_PART_A = 10; // 13-ൽ എഴുതേണ്ടത് (0.5 മാർക്ക്)
const MAX_PART_B = 15; // 20-ൽ എഴുതേണ്ടത് (1 മാർക്ക്)

let student = { rollNo: "", name: "", email: "" };
let partAQuestions = [];
let partBQuestions = [];
let answers = {}; // { questionId: selectedOptionIndex }
let examActive = false;
let isSubmitted = false;
let timerInterval = null;
let endTime = 0;
let antiCheatArmedAt = 0;

// റോൾ നമ്പർ 1 മുതൽ 20 വരെ ലോഡ് ചെയ്യുന്നു
const rollSelect = document.getElementById("roll-no");
for (let i = 1; i <= 20; i++) {
  const opt = document.createElement("option");
  opt.value = i;
  opt.textContent = `റോൾ നമ്പർ ${i}`;
  rollSelect.appendChild(opt);
}

// Seeded shuffle (ചോദ്യങ്ങൾ 660 എണ്ണം തികയുന്നതിന് മുമ്പ് ഓരോ റോൾ നമ്പറിനും വ്യത്യസ്ത കോമ്പിനേഷൻ ലഭിക്കാൻ)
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

function getQuestionsForRoll(rollNo) {
  const r = parseInt(rollNo, 10);
  let setA, setB;

  // 20 കുട്ടികൾക്കുള്ള പൂർണ്ണ ചോദ്യബാങ്ക് (260 + 400 = 660) ഉണ്ടെങ്കിൽ ഒട്ടും ആവർത്തനമില്ലാത്ത സ്ലൈസ് എടുക്കും
  if (HALF_MARK_POOL.length >= r * 13) {
    setA = HALF_MARK_POOL.slice((r - 1) * 13, r * 13);
  } else {
    setA = seededShuffle(HALF_MARK_POOL, r * 17).slice(0, 13);
  }

  if (ONE_MARK_POOL.length >= r * 20) {
    setB = ONE_MARK_POOL.slice((r - 1) * 20, r * 20);
  } else {
    setB = seededShuffle(ONE_MARK_POOL, r * 31).slice(0, 20);
  }

  // ഓപ്ഷനുകളും ഷഫിൾ ചെയ്യുന്നു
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

function showToast(msg) {
  const toast = document.getElementById("toast-msg");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3000);
}

// ലോഗിൻ & Single Attempt പരിശോധന
document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const rollNo = rollSelect.value;
  const name = document.getElementById("student-name").value.trim();
  const email = document.getElementById("student-email").value.trim();
  const errEl = document.getElementById("login-error");
  const startBtn = document.getElementById("start-btn");

  errEl.classList.add("hidden");

  if (localStorage.getItem(`exam_used_roll_${rollNo}`)) {
    errEl.textContent = "ഈ ഉപകരണത്തിൽ നിന്ന് ഈ റോൾ നമ്പർ ഉപയോഗിച്ച് പരീക്ഷ ഇതിനകം എഴുതിക്കഴിഞ്ഞു!";
    errEl.classList.remove("hidden");
    return;
  }

  startBtn.disabled = true;
  startBtn.textContent = "പരിശോധിക്കുന്നു...";

  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "start", rollNo, name, email })
    });
    const result = await res.json();

    if (result.status === "blocked") {
      errEl.textContent = result.message;
      errEl.classList.remove("hidden");
      startBtn.disabled = false;
      startBtn.textContent = "പരീക്ഷ ആരംഭിക്കുക";
      return;
    }

    if (result.status !== "ok") {
      throw new Error(result.message || "സെർവർ തകരാർ");
    }

    student = { rollNo, name, email };
    localStorage.setItem(`exam_used_roll_${rollNo}`, "started");
    startExam();
  } catch (err) {
    errEl.textContent = "സെർവറുമായി ബന്ധപ്പെടാനായില്ല. SCRIPT_URL ശരിയാണോ എന്ന് പരിശോധിക്കുക.";
    errEl.classList.remove("hidden");
    startBtn.disabled = false;
    startBtn.textContent = "പരീക്ഷ ആരംഭിക്കുക";
  }
});

function startExam() {
  const sets = getQuestionsForRoll(student.rollNo);
  partAQuestions = sets.partA;
  partBQuestions = sets.partB;

  document.getElementById("header-student").textContent = `${student.name} (Roll: ${student.rollNo})`;
  renderSection(partAQuestions, "section-a-container", "A");
  renderSection(partBQuestions, "section-b-container", "B");

  document.getElementById("login-screen").classList.add("hidden");
  document.getElementById("exam-screen").classList.remove("hidden");

  examActive = true;
  antiCheatArmedAt = Date.now() + 3000; // ആദ്യ 3 സെക്കൻഡ് മൊബൈൽ കീബോർഡ് ക്ലോസ് ആകാൻ സമയം നൽകുന്നു
  endTime = Date.now() + EXAM_DURATION_MINUTES * 60 * 1000;

  timerInterval = setInterval(updateTimer, 1000);
  updateTimer();
}

function renderSection(questions, containerId, sectionCode) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";

  questions.forEach((item, index) => {
    const card = document.createElement("div");
    card.className = "q-card";
    card.id = `card-${item.id}`;

    let optionsHtml = "";
    item.opts.forEach((optText, optIdx) => {
      optionsHtml += `
        <label class="option-label">
          <input type="radio" name="q-${item.id}" value="${optIdx}"
                 onchange="handleOptionChange('${item.id}', ${optIdx}, '${sectionCode}')" />
          <span>${optText}</span>
        </label>`;
    });

    card.innerHTML = `
      <p class="q-text">${index + 1}. ${item.q} <small>(${item.marks} മാർക്ക്)</small></p>
      ${optionsHtml}
      <button type="button" id="clear-${item.id}" class="btn clear-btn hidden"
              onclick="clearAnswer('${item.id}')">ഉത്തരം ഒഴിവാക്കുക</button>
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

function updateCountersUI() {
  const { countA, countB, total } = getSectionCounts();
  document.getElementById("count-a").textContent = countA;
  document.getElementById("count-b").textContent = countB;
  document.getElementById("count-total").textContent = total;
}

window.handleOptionChange = function (qId, optIdx, sectionCode) {
  const alreadyAnswered = answers[qId] !== undefined;
  const { countA, countB } = getSectionCounts();

  if (!alreadyAnswered) {
    if (sectionCode === "A" && countA >= MAX_PART_A) {
      document.querySelectorAll(`input[name="q-${qId}"]`).forEach(r => r.checked = false);
      showToast("വിഭാഗം A-യിൽ 10 ചോദ്യങ്ങൾ തികഞ്ഞു! മാറ്റണമെങ്കിൽ മുമ്പ് ചെയ്ത ഒരെണ്ണം ഒഴിവാക്കുക.");
      return;
    }
    if (sectionCode === "B" && countB >= MAX_PART_B) {
      document.querySelectorAll(`input[name="q-${qId}"]`).forEach(r => r.checked = false);
      showToast("വിഭാഗം B-യിൽ 15 ചോദ്യങ്ങൾ തികഞ്ഞു! മാറ്റണമെങ്കിൽ മുമ്പ് ചെയ്ത ഒരെണ്ണം ഒഴിവാക്കുക.");
      return;
    }
  }

  answers[qId] = optIdx;
  document.getElementById(`card-${qId}`).classList.add("answered");
  document.getElementById(`clear-${qId}`).classList.remove("hidden");
  updateCountersUI();
};

window.clearAnswer = function (qId) {
  delete answers[qId];
  document.querySelectorAll(`input[name="q-${qId}"]`).forEach(r => r.checked = false);
  document.getElementById(`card-${qId}`).classList.remove("answered");
  document.getElementById(`clear-${qId}`).classList.add("hidden");
  updateCountersUI();
};

function updateTimer() {
  const remaining = Math.max(0, endTime - Date.now());
  const mins = Math.floor(remaining / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);
  document.getElementById("timer-badge").textContent =
    `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  if (remaining <= 0) {
    submitExam("പരീക്ഷാ സമയം അവസാനിച്ചു (Auto-Submit)", false);
  }
}

// ===== Anti-Cheat: ടാബ് മാറൽ, മിനിമൈസ്, ക്ലോസ് എന്നിവ പിടികൂടുന്നു =====
document.addEventListener("visibilitychange", () => {
  if (document.hidden && examActive && !isSubmitted && Date.now() > antiCheatArmedAt) {
    submitExam("വേറെ ടാബ് തുറന്നു / മിനിമൈസ് ചെയ്തു (Auto-Submit)", false);
  }
});

window.addEventListener("blur", () => {
  if (examActive && !isSubmitted && Date.now() > antiCheatArmedAt) {
    submitExam("പരീക്ഷാ വിൻഡോയിൽ നിന്ന് പുറത്തുപോയി (Auto-Submit)", false);
  }
});

window.addEventListener("pagehide", () => {
  if (examActive && !isSubmitted) {
    submitExam("ടാബ് ക്ലോസ് ചെയ്തു / റീഫ്രഷ് ചെയ്തു (Auto-Submit)", true);
  }
});

// മാനുവൽ സബ്മിറ്റ് മോഡൽ
document.getElementById("open-confirm-btn").addEventListener("click", () => {
  const { countA, countB, total } = getSectionCounts();
  document.getElementById("confirm-summary").textContent =
    `വിഭാഗം A: ${countA}/10 | വിഭാഗം B: ${countB}/15 (ആകെ ${total}/25 ചോദ്യങ്ങൾക്ക് ഉത്തരം നൽകി). സബ്മിറ്റ് ചെയ്യട്ടെ?`;
  document.getElementById("confirm-modal").classList.remove("hidden");
});

document.getElementById("cancel-submit-btn").addEventListener("click", () => {
  document.getElementById("confirm-modal").classList.add("hidden");
});

document.getElementById("final-submit-btn").addEventListener("click", () => {
  document.getElementById("confirm-modal").classList.add("hidden");
  submitExam("വിദ്യാർത്ഥി സ്വയം സബ്മിറ്റ് ചെയ്തു", false);
});

function buildSubmissionPayload(reason) {
  const allQuestions = [...partAQuestions, ...partBQuestions];
  let score = 0;
  let answeredCount = 0;
  const review = [];

  allQuestions.forEach((q) => {
    const chosen = answers[q.id];
    let status = "ഒഴിവാക്കി";
    let selectedText = "ഉത്തരം നൽകിയില്ല";

    if (chosen !== undefined) {
      answeredCount++;
      selectedText = q.opts[chosen];
      if (chosen === q.ans) {
        score += q.marks;
        status = "ശരി";
      } else {
        status = "തെറ്റ്";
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
    rollNo: student.rollNo,
    name: student.name,
    email: student.email,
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
  localStorage.setItem(`exam_used_roll_${student.rollNo}`, "submitted");

  const payload = buildSubmissionPayload(reason);

  if (useBeacon && navigator.sendBeacon) {
    const blob = new Blob([JSON.stringify(payload)], { type: "text/plain;charset=utf-8" });
    navigator.sendBeacon(SCRIPT_URL, blob);
    return;
  }

  // സ്ക്രീനിൽ റിസൾട്ടും ശരിയുത്തരങ്ങളും കാണിക്കുന്നു
  renderResultScreen(payload);

  // സെർവറിലേക്ക് (Google Sheet & Email) അയക്കുന്നു
  try {
    await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    document.getElementById("email-status-text").textContent =
      "വിജയകരം! ഉസ്താദിന്റെ മെയിലിലേക്കും നിങ്ങളുടെ മെയിലിലേക്കും റിസൾട്ടും ശരിയുത്തരങ്ങളും അയച്ചിട്ടുണ്ട്.";
  } catch (e) {
    document.getElementById("email-status-text").textContent =
      "സ്ക്രീനിൽ റിസൾട്ട് കാണാം (മെയിൽ അയക്കുന്നതിൽ നെറ്റ്‌വർക്ക് തടസ്സമുണ്ടായി).";
  }
}

function renderResultScreen(payload) {
  document.getElementById("exam-screen").classList.add("hidden");
  document.getElementById("confirm-modal").classList.add("hidden");
  document.getElementById("result-screen").classList.remove("hidden");

  document.getElementById("result-student-info").textContent =
    `പേര്: ${payload.name} | റോൾ നമ്പർ: ${payload.rollNo} | എഴുതിയ ചോദ്യങ്ങൾ: ${payload.answeredCount}/25`;
  document.getElementById("final-score").textContent = payload.score;
  document.getElementById("submit-reason-text").textContent = `സബ്മിറ്റ് ആയ കാരണം: ${payload.reason}`;

  const container = document.getElementById("review-container");
  container.innerHTML = "";
  payload.review.forEach((item, idx) => {
    const cls = item.status === "ശരി" ? "correct" : (item.status === "തെറ്റ്" ? "wrong" : "skipped");
    const div = document.createElement("div");
    div.className = `review-item ${cls}`;
    div.innerHTML = `
      <p><strong>${idx + 1}. ${item.question}</strong> (${item.marks} മാർക്ക്)</p>
      <p>നിങ്ങൾ എഴുതിയത്: <strong>${item.selectedText}</strong> — <em>${item.status}</em></p>
      <p style="color:#15803d;">ശരിയുത്തരം: <strong>${item.correctText}</strong></p>
    `;
    container.appendChild(div);
  });
}