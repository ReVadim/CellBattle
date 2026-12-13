(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const COUNTS = [10, 20, 30, 50, 80, 100];
  const STORAGE_KEY = "kelly-stats-v2";
  const CORRECT_DELAY_MS = 320;
  const WRONG_DELAY_MS = 380;

  // ---------- Elements ----------
  const badgeEl = $("k-badge");
  const subtitleEl = $("k-subtitle");

  const menuEl = $("k-menu");
  const levelsEl = $("k-levels");
  const gameEl = $("k-game");

  const menuStartBtn = $("k-menu-start");
  const menuInfoBtn = $("k-menu-info");
  const menuRecordsBtn = $("k-menu-records");
  const levelsBackBtn = $("k-levels-back");
  const levelGrid = $("k-level-grid");

  const timerEl = $("k-timer");
  const progressEl = $("k-progress");
  const progressFillEl = $("k-progress-fill");
  const errorsEl = $("k-errors");
  const exitBtn = $("k-exit-btn");

  const cardEl = $("k-card");
  const exprEl = $("k-expr");
  const answerEl = $("k-answer");
  const keypadEl = $("k-keypad");
  const backspaceBtn = $("k-backspace");

  const infoOverlay = $("k-info-overlay");
  const infoClose = $("k-info-close");
  const infoOk = $("k-info-ok");

  const recordsOverlay = $("k-records-overlay");
  const recordsClose = $("k-records-close");
  const recordsOk = $("k-records-ok");
  const recordsBody = $("k-records-body");
  const resetBtn = $("k-reset-btn");

  const resultOverlay = $("k-result-overlay");
  const resultLevelEl = $("k-result-level");
  const resultTimeEl = $("k-result-time");
  const resultErrorsEl = $("k-result-errors");
  const resultRecordRowEl = $("k-result-record-row");
  const resultRecordLabelEl = $("k-result-record-label");
  const resultRecordEl = $("k-result-record");
  const resultNewEl = $("k-result-new");
  const playAgainBtn = $("k-play-again-btn");
  const resultMenuBtn = $("k-result-menu-btn");

  // ---------- State ----------
  let count = COUNTS[0];
  let current = null;
  let input = "";
  let solvedCount = 0;
  let errorCount = 0;
  let running = false;
  let startTimeMs = 0;
  let elapsedMs = 0;
  let timerId = 0;
  let lastExampleKey = "";
  let cardPulseTimer = 0;
  let inputLocked = false;
  let feedbackTimer = 0;
  let resetConfirmPending = false;
  let resetConfirmTimer = 0;
  let lastFocusedBeforeModal = null;

  // ---------- Utilities ----------
  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function formatTime(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  // ---------- Records storage ----------
  function emptyStats() {
    const stats = {};
    COUNTS.forEach((value) => {
      stats[value] = { games: 0, totalMs: 0, bestMs: null };
    });
    return stats;
  }

  function readStats() {
    const stats = emptyStats();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return stats;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return stats;

      COUNTS.forEach((value) => {
        const item = data[value];
        if (!item || typeof item !== "object") return;
        const games = Number(item.games);
        const best = Number(item.bestMs);
        const total = Number(item.totalMs);

        if (Number.isFinite(games) && games >= 0) {
          stats[value].games = Math.floor(games);
        }
        if (Number.isFinite(best) && best > 0) {
          stats[value].bestMs = best;
        }
        if (Number.isFinite(total) && total > 0) {
          stats[value].totalMs = total;
        } else if (stats[value].bestMs !== null && stats[value].games > 0) {
          // Old records did not store the total time: approximate it with the best time.
          stats[value].totalMs = stats[value].bestMs * stats[value].games;
        }
      });
    } catch (e) {
      // ignore storage errors (private mode / file:// restrictions)
    }
    return stats;
  }

  function writeStats(stats) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch (e) {
      // ignore storage errors
    }
  }

  function bestLabel(ms) {
    return ms === null ? "Рекорд: —" : "Рекорд: " + formatTime(ms);
  }

  function updateLevelBests(stats) {
    const levels = levelGrid.querySelectorAll(".k-level");
    levels.forEach((btn) => {
      const value = Number(btn.dataset.count);
      const bestEl = btn.querySelector(".k-level__best");
      if (!bestEl) return;
      const best = stats[value] ? stats[value].bestMs : null;
      bestEl.textContent = bestLabel(best);
    });
  }

  function renderRecords(stats) {
    recordsBody.innerHTML = "";
    COUNTS.forEach((value) => {
      const item = stats[value];
      const row = document.createElement("tr");

      const head = document.createElement("th");
      head.scope = "row";
      head.textContent = String(value);

      const gamesCell = document.createElement("td");
      gamesCell.textContent = String(item.games);

      const averageCell = document.createElement("td");
      averageCell.className = "k-table__time";
      averageCell.textContent = item.games > 0
        ? formatTime(Math.round(item.totalMs / item.games))
        : "00:00";

      const bestCell = document.createElement("td");
      bestCell.className = "k-table__time";
      bestCell.textContent = item.bestMs === null ? "00:00" : formatTime(item.bestMs);

      row.append(head, gamesCell, averageCell, bestCell);
      recordsBody.appendChild(row);
    });
  }

  function cancelResetConfirm() {
    if (resetConfirmTimer) {
      window.clearTimeout(resetConfirmTimer);
      resetConfirmTimer = 0;
    }
    resetConfirmPending = false;
    resetBtn.textContent = "Стереть результаты";
    resetBtn.classList.remove("is-confirming");
  }

  function handleResetClick() {
    if (!resetConfirmPending) {
      resetConfirmPending = true;
      resetBtn.textContent = "Точно стереть?";
      resetBtn.classList.add("is-confirming");
      resetConfirmTimer = window.setTimeout(cancelResetConfirm, 3000);
      return;
    }

    if (resetConfirmTimer) {
      window.clearTimeout(resetConfirmTimer);
      resetConfirmTimer = 0;
    }

    const stats = emptyStats();
    writeStats(stats);
    renderRecords(stats);
    updateLevelBests(stats);

    resetConfirmPending = false;
    resetBtn.textContent = "Стереть результаты";
    resetBtn.classList.remove("is-confirming");
  }

  // ---------- Screens ----------
  function setScreen(name) {
    menuEl.hidden = name !== "menu";
    levelsEl.hidden = name !== "levels";
    gameEl.hidden = name !== "game";
    updateHeader(name);
    window.scrollTo(0, 0);
  }

  function updateHeader(screen) {
    if (screen === "game") {
      badgeEl.textContent = count + " примеров";
      subtitleEl.textContent = "Сложение · вычитание · умножение · деление";
      return;
    }
    if (screen === "levels") {
      badgeEl.textContent = "Упражнения";
      subtitleEl.textContent = "Выберите количество примеров";
      return;
    }
    badgeEl.textContent = "Устный счёт";
    subtitleEl.textContent = "Простые примеры на время";
  }

  function showMenu() {
    closeResult();
    resetRoundState();
    updateLevelBests(readStats());
    setScreen("menu");
    menuStartBtn.focus({ preventScroll: true });
  }

  function showLevels() {
    updateLevelBests(readStats());
    setScreen("levels");
    const firstLevel = levelGrid.querySelector(".k-level");
    if (firstLevel) firstLevel.focus({ preventScroll: true });
  }

  // ---------- Example generation ----------
  function randomExample() {
    const kind = randInt(0, 3);

    if (kind === 0) {
      // Addition: both operands and the answer are positive, answer <= 99.
      const answer = randInt(4, 99);
      const a = randInt(2, answer - 2);
      return { a, b: answer - a, op: "+", answer };
    }

    if (kind === 1) {
      // Subtraction: no negatives, answer <= 99.
      const answer = randInt(2, 95);
      const b = randInt(2, 99 - answer);
      return { a: answer + b, b, op: "−", answer };
    }

    if (kind === 2) {
      // Multiplication table: answer <= 81.
      const a = randInt(2, 9);
      const b = randInt(2, 9);
      return { a, b, op: "×", answer: a * b };
    }

    // Division: integer quotient, answer <= 81.
    const b = randInt(2, 9);
    const answer = randInt(2, 9);
    return { a: b * answer, b, op: "÷", answer };
  }

  function buildExample() {
    let example = randomExample();
    for (let attempt = 0; attempt < 20; attempt++) {
      const key = example.a + example.op + example.b;
      if (key !== lastExampleKey) {
        lastExampleKey = key;
        return example;
      }
      example = randomExample();
    }
    return example;
  }

  // ---------- Rendering ----------
  function renderExample() {
    input = "";
    inputLocked = false;
    exprEl.textContent = current.a + " " + current.op + " " + current.b + " =";
    answerEl.classList.remove("is-correct", "is-wrong");
    renderAnswer();
  }

  function renderAnswer() {
    answerEl.textContent = input === "" ? "?" : input;
    answerEl.classList.toggle("is-filled", input !== "");
  }

  function updateProgress() {
    const percent = count > 0 ? (solvedCount / count) * 100 : 0;
    progressEl.textContent = solvedCount + " / " + count;
    progressFillEl.style.width = percent + "%";
  }

  function updateErrors() {
    errorsEl.textContent = String(errorCount);
    errorsEl.classList.toggle("is-active", errorCount > 0);
  }

  function updateTimerDisplay() {
    timerEl.textContent = formatTime(elapsedMs);
  }

  function pulseCard(className) {
    window.clearTimeout(cardPulseTimer);
    cardEl.classList.remove("is-correct", "is-wrong");
    // Restart the animation reliably.
    void cardEl.offsetWidth;
    cardEl.classList.add(className);
    cardPulseTimer = window.setTimeout(() => {
      cardEl.classList.remove(className);
      cardPulseTimer = 0;
    }, 350);
  }

  function clearFeedbackTimer() {
    if (feedbackTimer) {
      window.clearTimeout(feedbackTimer);
      feedbackTimer = 0;
    }
    inputLocked = false;
  }

  // ---------- Timer ----------
  function updateElapsed() {
    if (running) {
      elapsedMs = Date.now() - startTimeMs;
    }
    updateTimerDisplay();
  }

  function stopTimerInterval() {
    if (timerId) {
      window.clearInterval(timerId);
      timerId = 0;
    }
  }

  function startTimer() {
    stopTimerInterval();
    startTimeMs = Date.now();
    elapsedMs = 0;
    updateTimerDisplay();
    timerId = window.setInterval(updateElapsed, 200);
  }

  function stopTimer() {
    updateElapsed();
    running = false;
    stopTimerInterval();
  }

  // ---------- Round flow ----------
  function resetRoundState() {
    clearFeedbackTimer();
    running = false;
    stopTimerInterval();
    elapsedMs = 0;
    solvedCount = 0;
    errorCount = 0;
    input = "";
    current = null;
    lastExampleKey = "";
    answerEl.classList.remove("is-correct", "is-wrong");
    updateTimerDisplay();
    updateProgress();
    updateErrors();
    renderAnswer();
  }

  function startRound(nextCount) {
    closeResult();
    clearFeedbackTimer();

    count = COUNTS.indexOf(nextCount) >= 0 ? nextCount : COUNTS[0];
    solvedCount = 0;
    errorCount = 0;
    elapsedMs = 0;
    lastExampleKey = "";
    current = buildExample();

    updateProgress();
    updateErrors();
    updateTimerDisplay();
    renderExample();
    setScreen("game");
    gameEl.focus({ preventScroll: true });

    running = true;
    startTimer();
  }

  function handleDigit(digit) {
    if (!running || !current || inputLocked) return;

    const answerText = String(current.answer);
    if (input.length >= answerText.length) return;

    input += digit;
    renderAnswer();

    // A two-digit answer is checked only after the second digit is entered.
    if (input.length < answerText.length) return;

    if (input === answerText) {
      inputLocked = true;
      solvedCount += 1;
      updateProgress();
      pulseCard("is-correct");
      answerEl.classList.add("is-correct");

      feedbackTimer = window.setTimeout(() => {
        feedbackTimer = 0;
        if (!running) {
          inputLocked = false;
          return;
        }

        input = "";
        answerEl.classList.remove("is-correct");

        if (solvedCount >= count) {
          finishRound();
          return;
        }

        current = buildExample();
        renderExample();
      }, CORRECT_DELAY_MS);
      return;
    }

    inputLocked = true;
    errorCount += 1;
    updateErrors();
    pulseCard("is-wrong");
    answerEl.classList.add("is-wrong");

    feedbackTimer = window.setTimeout(() => {
      feedbackTimer = 0;
      if (!running) {
        inputLocked = false;
        return;
      }

      input = "";
      answerEl.classList.remove("is-wrong");
      renderAnswer();
      inputLocked = false;
    }, WRONG_DELAY_MS);
  }

  function handleBackspace() {
    if (!running || inputLocked || input === "") return;
    input = input.slice(0, -1);
    renderAnswer();
  }

  function finishRound() {
    stopTimer();
    running = false;

    const stats = readStats();
    const previousBest = stats[count].bestMs;
    const isNewRecord = previousBest === null || elapsedMs < previousBest;

    stats[count].games += 1;
    stats[count].totalMs += elapsedMs;
    if (isNewRecord) {
      stats[count].bestMs = elapsedMs;
    }
    writeStats(stats);
    updateLevelBests(stats);
    renderRecords(stats);

    resultLevelEl.textContent = count + " примеров";
    resultTimeEl.textContent = formatTime(elapsedMs);
    resultErrorsEl.textContent = String(errorCount);
    resultRecordLabelEl.textContent = "Рекорд";
    resultRecordEl.textContent = formatTime(stats[count].bestMs);
    resultRecordRowEl.classList.toggle("is-new", isNewRecord);
    resultNewEl.hidden = !isNewRecord;

    openOverlay(resultOverlay);
  }

  // ---------- Modals ----------
  function getFocusable(container) {
    return Array.from(
      container.querySelectorAll(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.hidden && el.offsetParent !== null);
  }

  function anyOverlayOpen() {
    return !resultOverlay.hidden || !recordsOverlay.hidden || !infoOverlay.hidden;
  }

  function openOverlay(overlay) {
    if (!overlay.hidden) return;
    if (!anyOverlayOpen()) {
      lastFocusedBeforeModal = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    }
    overlay.hidden = false;
    document.body.classList.add("k-modal-open");

    const focusables = getFocusable(overlay);
    const target = focusables[0] || overlay;
    window.requestAnimationFrame(() => {
      if (target && typeof target.focus === "function") {
        target.focus({ preventScroll: true });
      }
    });
  }

  function closeOverlay(overlay) {
    if (overlay.hidden) return;
    overlay.hidden = true;
    if (!anyOverlayOpen()) {
      document.body.classList.remove("k-modal-open");
      if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
        lastFocusedBeforeModal.focus({ preventScroll: true });
      }
      lastFocusedBeforeModal = null;
    }
  }

  function openInfo() {
    openOverlay(infoOverlay);
  }

  function closeInfo() {
    closeOverlay(infoOverlay);
  }

  function openRecords() {
    cancelResetConfirm();
    renderRecords(readStats());
    openOverlay(recordsOverlay);
  }

  function closeRecords() {
    cancelResetConfirm();
    closeOverlay(recordsOverlay);
  }

  function closeResult() {
    closeOverlay(resultOverlay);
  }

  // ---------- Interaction ----------
  function handleLevelGridClick(ev) {
    const level = ev.target.closest(".k-level");
    if (!level || !levelGrid.contains(level)) return;
    const value = Number(level.dataset.count);
    if (COUNTS.indexOf(value) < 0) return;
    startRound(value);
  }

  function handleKeypadClick(ev) {
    const key = ev.target.closest("[data-digit]");
    if (!key || !keypadEl.contains(key)) return;
    const digit = key.dataset.digit;
    if (!digit) return;
    handleDigit(digit);
  }

  function onOverlayBackdropClick(ev) {
    if (ev.target === infoOverlay) {
      closeInfo();
      return;
    }
    if (ev.target === recordsOverlay) {
      closeRecords();
    }
    // Result overlay is intentionally not closed by backdrop click.
  }

  function handleDocumentKeydown(ev) {
    const activeOverlay = !resultOverlay.hidden
      ? resultOverlay
      : (!recordsOverlay.hidden ? recordsOverlay : (!infoOverlay.hidden ? infoOverlay : null));

    if (activeOverlay) {
      if (ev.key === "Escape") {
        ev.preventDefault();
        if (activeOverlay === infoOverlay) {
          closeInfo();
        } else if (activeOverlay === recordsOverlay) {
          closeRecords();
        }
        return;
      }

      if (ev.key === "Tab") {
        const focusables = getFocusable(activeOverlay);
        if (focusables.length === 0) {
          ev.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (ev.shiftKey) {
          if (active === first || !activeOverlay.contains(active)) {
            ev.preventDefault();
            last.focus();
          }
        } else if (active === last) {
          ev.preventDefault();
          first.focus();
        }
      }
      return;
    }

    if (!running || gameEl.hidden) return;

    if (/^[0-9]$/.test(ev.key)) {
      ev.preventDefault();
      handleDigit(ev.key);
      return;
    }

    if (ev.key === "Backspace") {
      ev.preventDefault();
      handleBackspace();
    }
  }

  function handleVisibilityChange() {
    if (running) {
      updateElapsed();
    }
  }

  // ---------- Wiring ----------
  function bindEvents() {
    menuStartBtn.addEventListener("click", showLevels);
    menuInfoBtn.addEventListener("click", openInfo);
    menuRecordsBtn.addEventListener("click", openRecords);
    levelsBackBtn.addEventListener("click", showMenu);

    levelGrid.addEventListener("click", handleLevelGridClick);

    keypadEl.addEventListener("click", handleKeypadClick);
    backspaceBtn.addEventListener("click", handleBackspace);
    exitBtn.addEventListener("click", showMenu);

    infoClose.addEventListener("click", closeInfo);
    infoOk.addEventListener("click", closeInfo);
    infoOverlay.addEventListener("click", onOverlayBackdropClick);

    recordsClose.addEventListener("click", closeRecords);
    recordsOk.addEventListener("click", closeRecords);
    resetBtn.addEventListener("click", handleResetClick);
    recordsOverlay.addEventListener("click", onOverlayBackdropClick);

    resultOverlay.addEventListener("click", onOverlayBackdropClick);
    playAgainBtn.addEventListener("click", () => startRound(count));
    resultMenuBtn.addEventListener("click", showMenu);

    document.addEventListener("keydown", handleDocumentKeydown);
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  function init() {
    bindEvents();
    const stats = readStats();
    renderRecords(stats);
    updateLevelBests(stats);
    resetRoundState();
    setScreen("menu");
  }

  init();
})();
