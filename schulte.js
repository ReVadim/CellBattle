(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // ---------- Symbol pool (100 unique, visually distinct) ----------
  // 33 Russian uppercase + 26 English lowercase + 6 Greek uppercase
  // + 14 Greek lowercase + 21 math/misc = 100.
  // Greek letters that look identical to Cyrillic (Π, Φ, Γ) are intentionally omitted.
  const LETTER_POOL = [
    "А", "Б", "В", "Г", "Д", "Е", "Ё", "Ж", "З", "И", "Й", "К", "Л", "М", "Н", "О", "П", "Р", "С", "Т", "У", "Ф", "Х", "Ц", "Ч", "Ш", "Щ", "Ъ", "Ы", "Ь", "Э", "Ю", "Я",
    "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z",
    "Δ", "Θ", "Λ", "Ξ", "Σ", "Ω",
    "β", "γ", "δ", "ζ", "η", "θ", "λ", "μ", "ξ", "π", "σ", "φ", "ψ", "ω",
    "∞", "√", "≈", "≠", "±", "÷", "∂", "∇", "∫", "∠", "⊥", "≡", "≤", "≥", "∝", "♯", "⊕", "¤", "∅", "∈", "∪"
  ];

  const STORAGE_PREFIX = "schulte-best-v2";
  const DEFAULTS = {
    size: 5,
    type: "numeric",
    order: "forward",
    difficulty: "hard",
    shuffle: true
  };

  // ---------- Elements ----------
  const badgeEl = $("s-badge");
  const subtitleEl = $("s-subtitle");
  const settingsEl = $("s-settings");
  const gameEl = $("s-game");
  const boardEl = $("s-board");

  const sizeGrid = $("s-size-grid");
  const typeSegment = $("s-type-segment");
  const orderSegment = $("s-order-segment");
  const difficultySegment = $("s-difficulty-segment");
  const difficultyHintEl = $("s-difficulty-hint");
  const shuffleSegment = $("s-shuffle-segment");
  const settingsRecordEl = $("s-settings-record");

  const startBtn = $("s-start-btn");
  const infoBtn = $("s-info-btn");
  const backSettingsBtn = $("s-back-settings-btn");

  const targetEl = $("s-target");
  const progressEl = $("s-progress");
  const timerEl = $("s-timer");

  const infoOverlay = $("s-info-overlay");
  const infoClose = $("s-info-close");
  const infoOk = $("s-info-ok");

  const resultOverlay = $("s-result-overlay");
  const resultTimeEl = $("s-result-time");
  const resultRecordEl = $("s-result-record");
  const resultNewEl = $("s-result-new");
  const playAgainBtn = $("s-play-again-btn");
  const resultSettingsBtn = $("s-result-settings-btn");

  // ---------- State ----------
  const settings = {
    size: DEFAULTS.size,
    type: DEFAULTS.type,
    order: DEFAULTS.order,
    difficulty: DEFAULTS.difficulty,
    shuffle: DEFAULTS.shuffle
  };

  let sequence = [];
  let boardValues = [];
  let foundCount = 0;
  let nextIndex = 0;
  let running = false;
  let finished = false;
  let startTimeMs = 0;
  let elapsedMs = 0;
  let timerId = 0;
  let hardShuffleTimer = 0;
  let lastFocusedBeforeModal = null;

  // ---------- Utilities ----------
  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function formatTime(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function typeLabel(type) {
    return type === "numeric" ? "Числовая" : "Буквенная";
  }

  function orderLabel(order) {
    if (order === "forward") return "Прямой порядок";
    if (order === "reverse") return "Обратный порядок";
    return "Случайный порядок";
  }

  function difficultyLabel(difficulty) {
    return difficulty === "easy" ? "Легко" : "Сложно";
  }

  function shuffleLabel(shuffle) {
    return shuffle ? "перемешивание" : "без перемешивания";
  }

  function totalCells() {
    return settings.size * settings.size;
  }

  function settingsKey(s) {
    return STORAGE_PREFIX + ":" + s.size + ":" + s.type + ":" + s.order + ":" + s.difficulty;
  }

  function readRecord(s) {
    try {
      const raw = localStorage.getItem(settingsKey(s));
      if (raw === null) return null;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) return null;
      return n;
    } catch (e) {
      return null;
    }
  }

  function writeRecord(s, ms) {
    try {
      localStorage.setItem(settingsKey(s), String(ms));
    } catch (e) {
      // ignore storage errors (private mode / file:// restrictions)
    }
  }

  // ---------- Settings / UI sync ----------
  function updateHeader() {
    badgeEl.textContent = settings.size + " × " + settings.size;
    subtitleEl.textContent = typeLabel(settings.type) + " · " + orderLabel(settings.order) + " · " + difficultyLabel(settings.difficulty);
  }

  function updateSettingsRecord() {
    const rec = readRecord(settings);
    settingsRecordEl.textContent = rec === null ? "—" : formatTime(rec);
  }

  function syncPickGroup(container, attr, value) {
    const buttons = container.querySelectorAll(".s-pick");
    buttons.forEach((btn) => {
      const isActive = String(btn.dataset[attr]) === String(value);
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-checked", isActive ? "true" : "false");
    });
  }

  function syncSettingsUI() {
    const hardMode = settings.difficulty === "hard";

    syncPickGroup(sizeGrid, "size", settings.size);
    syncPickGroup(typeSegment, "type", settings.type);
    syncPickGroup(orderSegment, "order", settings.order);
    syncPickGroup(difficultySegment, "difficulty", settings.difficulty);
    syncPickGroup(shuffleSegment, "shuffle", hardMode ? "on" : (settings.shuffle ? "on" : "off"));

    shuffleSegment.querySelectorAll(".s-pick").forEach((btn) => {
      btn.disabled = hardMode;
      btn.setAttribute("aria-disabled", hardMode ? "true" : "false");
    });

    difficultyHintEl.textContent = hardMode
      ? "Сложно: без подсветки, новая раскладка после каждого нажатия."
      : "Легко: найденные символы подсвечиваются и остаются на месте.";

    updateHeader();
    updateSettingsRecord();
  }

  function setSetting(name, value) {
    settings[name] = value;
    syncSettingsUI();
  }

  function handleSettingsClick(ev) {
    const btn = ev.target.closest(".s-pick");
    if (!btn) return;

    if (btn.dataset.size) {
      const size = clamp(Number(btn.dataset.size) || DEFAULTS.size, 3, 10);
      setSetting("size", size);
      return;
    }
    if (btn.dataset.type) {
      const type = btn.dataset.type === "letter" ? "letter" : "numeric";
      setSetting("type", type);
      return;
    }
    if (btn.dataset.order) {
      const order = ["forward", "reverse", "random"].indexOf(btn.dataset.order) >= 0
        ? btn.dataset.order
        : "forward";
      setSetting("order", order);
      return;
    }
    if (btn.dataset.difficulty) {
      const difficulty = btn.dataset.difficulty === "easy" ? "easy" : "hard";
      setSetting("difficulty", difficulty);
      return;
    }
    if (btn.dataset.shuffle) {
      setSetting("shuffle", btn.dataset.shuffle === "on");
    }
  }

  // ---------- Sequence / board data ----------
  function buildBaseSymbols() {
    const n = totalCells();
    if (settings.type === "numeric") {
      const out = [];
      for (let i = 1; i <= n; i++) {
        out.push(String(i));
      }
      return out;
    }
    return LETTER_POOL.slice(0, n);
  }

  function buildSequence() {
    const base = buildBaseSymbols();
    if (settings.order === "forward") {
      return base.slice();
    }
    if (settings.order === "reverse") {
      return base.slice().reverse();
    }
    const perm = base.slice();
    shuffleArray(perm);
    return perm;
  }

  function buildBoardValues() {
    const values = buildBaseSymbols().slice();
    shuffleArray(values);
    return values;
  }

  // ---------- Board rendering ----------
  function cellLabel(value) {
    if (settings.type === "numeric") {
      return "Число " + value;
    }
    return "Символ " + value;
  }

  function renderBoard() {
    boardEl.innerHTML = "";
    boardEl.style.setProperty("--s-size", String(settings.size));

    const frag = document.createDocumentFragment();
    for (let i = 0; i < boardValues.length; i++) {
      const value = boardValues[i];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "s-cell";
      btn.dataset.value = value;
      btn.dataset.index = String(i);
      btn.setAttribute("role", "gridcell");
      btn.setAttribute("aria-label", cellLabel(value));

      const span = document.createElement("span");
      span.className = "s-cell__text";
      span.textContent = value;
      btn.appendChild(span);

      frag.appendChild(btn);
    }
    boardEl.appendChild(frag);
  }

  function updateCellElement(cell, value) {
    cell.dataset.value = value;
    cell.setAttribute("aria-label", cellLabel(value));
    const span = cell.querySelector(".s-cell__text");
    if (span) {
      span.textContent = value;
    } else {
      cell.textContent = value;
    }
  }

  function updateTarget() {
    const current = sequence[nextIndex] || "";
    targetEl.textContent = current;
  }

  function updateProgress() {
    progressEl.textContent = foundCount + " / " + totalCells();
  }

  function updateTimerDisplay() {
    timerEl.textContent = formatTime(elapsedMs);
  }

  function resetTimer() {
    stopTimerInterval();
    startTimeMs = 0;
    elapsedMs = 0;
    updateTimerDisplay();
  }

  function startTimer() {
    stopTimerInterval();
    startTimeMs = Date.now();
    elapsedMs = 0;
    updateTimerDisplay();
    timerId = window.setInterval(() => {
      if (!running) return;
      elapsedMs = Date.now() - startTimeMs;
      updateTimerDisplay();
    }, 200);
  }

  function stopTimerInterval() {
    if (timerId) {
      window.clearInterval(timerId);
      timerId = 0;
    }
  }

  function stopTimer() {
    if (running) {
      elapsedMs = Date.now() - startTimeMs;
    }
    running = false;
    stopTimerInterval();
    updateTimerDisplay();
  }

  function showSettingsScreen() {
    gameEl.hidden = true;
    settingsEl.hidden = false;
    updateHeader();
    updateSettingsRecord();
  }

  function showGameScreen() {
    settingsEl.hidden = true;
    gameEl.hidden = false;
    updateHeader();
  }

  // ---------- Game flow ----------
  function clearWrongMarks() {
    const wrongCells = boardEl.querySelectorAll(".s-cell.is-wrong, .s-cell.is-wrong-shake");
    wrongCells.forEach((cell) => {
      cell.classList.remove("is-wrong", "is-wrong-shake");
    });
  }

  function clearHardShuffleTimer() {
    if (hardShuffleTimer) {
      window.clearTimeout(hardShuffleTimer);
      hardShuffleTimer = 0;
    }
  }

  function discardRound() {
    running = false;
    finished = false;
    stopTimerInterval();
    clearHardShuffleTimer();
    clearWrongMarks();
  }

  function startRound() {
    closeResult();
    discardRound();

    sequence = buildSequence();
    boardValues = buildBoardValues();
    foundCount = 0;
    nextIndex = 0;
    finished = false;

    renderBoard();
    updateTarget();
    updateProgress();
    updateHeader();
    showGameScreen();

    // Timer starts exactly when Start is pressed.
    running = true;
    startTimer();
  }

  function restartRound() {
    startRound();
  }

  function backToSettings() {
    closeResult();
    discardRound();
    resetTimer();
    foundCount = 0;
    nextIndex = 0;
    sequence = [];
    boardValues = [];
    targetEl.textContent = "—";
    progressEl.textContent = "0 / " + totalCells();
    showSettingsScreen();
    startBtn.focus({ preventScroll: true });
  }

  function finishRound() {
    clearHardShuffleTimer();
    stopTimer();
    finished = true;
    showResult();
  }

  // ---------- Shuffle logic ----------
  function reshuffleRemaining() {
    const cells = Array.from(boardEl.querySelectorAll(".s-cell"));
    const remainingCells = [];
    const remainingValues = [];

    cells.forEach((cell) => {
      if (cell.classList.contains("is-found")) return;
      remainingCells.push(cell);
      remainingValues.push(cell.dataset.value || "");
    });

    if (remainingCells.length <= 1) return;

    shuffleArray(remainingValues);
    for (let i = 0; i < remainingCells.length; i++) {
      updateCellElement(remainingCells[i], remainingValues[i]);
    }
  }

  function reshuffleAll() {
    const cells = Array.from(boardEl.querySelectorAll(".s-cell"));
    if (cells.length <= 1) return;

    const values = cells.map((cell) => cell.dataset.value || "");
    shuffleArray(values);
    for (let i = 0; i < cells.length; i++) {
      updateCellElement(cells[i], values[i]);
    }
  }

  function scheduleHardReshuffle(delay) {
    clearHardShuffleTimer();
    hardShuffleTimer = window.setTimeout(() => {
      hardShuffleTimer = 0;
      if (running && !finished && settings.difficulty === "hard") {
        reshuffleAll();
      }
    }, delay);
  }

  // ---------- Interaction ----------
  function markWrong(cell) {
    const wrongClass = settings.difficulty === "hard" ? "is-wrong-shake" : "is-wrong";
    cell.classList.remove("is-wrong", "is-wrong-shake");
    // Restart the animation reliably.
    void cell.offsetWidth;
    cell.classList.add(wrongClass);
    window.setTimeout(() => {
      cell.classList.remove(wrongClass);
    }, 280);
  }

  function markFound(cell) {
    cell.classList.add("is-found");
    cell.disabled = true;
    cell.setAttribute("aria-label", cellLabel(cell.dataset.value || "") + ", найдено");
  }

  function handleBoardClick(ev) {
    const cell = ev.target.closest(".s-cell");
    if (!cell || !boardEl.contains(cell)) return;
    if (!running || finished) return;
    if (cell.classList.contains("is-found") || cell.disabled) return;

    const hardMode = settings.difficulty === "hard";
    const value = cell.dataset.value || "";
    const expected = sequence[nextIndex];

    if (value !== expected) {
      markWrong(cell);
      if (hardMode) {
        scheduleHardReshuffle(170);
      }
      return;
    }

    if (!hardMode) {
      markFound(cell);
    }

    foundCount += 1;
    nextIndex += 1;
    updateProgress();

    if (foundCount >= totalCells()) {
      targetEl.textContent = "✓";
      finishRound();
      return;
    }

    if (hardMode) {
      scheduleHardReshuffle(0);
    } else if (settings.shuffle) {
      reshuffleRemaining();
    }

    updateTarget();
  }

  // ---------- Result ----------
  function showResult() {
    const recordBefore = readRecord(settings);
    const isNewRecord = recordBefore === null || elapsedMs < recordBefore;

    if (isNewRecord) {
      writeRecord(settings, elapsedMs);
    }

    const best = readRecord(settings);
    resultTimeEl.textContent = formatTime(elapsedMs);
    resultRecordEl.textContent = "Рекорд: " + (best === null ? "—" : formatTime(best));
    resultNewEl.hidden = !isNewRecord;

    updateSettingsRecord();
    openOverlay(resultOverlay);
  }

  function closeResult() {
    closeOverlay(resultOverlay);
  }

  // ---------- Modals ----------
  function getFocusable(container) {
    return Array.from(
      container.querySelectorAll(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.hidden && el.offsetParent !== null);
  }

  function openOverlay(overlay) {
    if (!overlay.hidden) return;
    lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    overlay.hidden = false;
    document.body.classList.add("s-modal-open");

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
    if (infoOverlay.hidden && resultOverlay.hidden) {
      document.body.classList.remove("s-modal-open");
    }
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus({ preventScroll: true });
    }
  }

  function closeInfo() {
    closeOverlay(infoOverlay);
  }

  function openInfo() {
    openOverlay(infoOverlay);
  }

  function onOverlayBackdropClick(ev) {
    if (ev.target === infoOverlay) {
      closeInfo();
      return;
    }
    // Result overlay is intentionally not closed by backdrop click.
  }

  function handleDocumentKeydown(ev) {
    if (ev.key === "Escape") {
      if (!infoOverlay.hidden) {
        ev.preventDefault();
        closeInfo();
        return;
      }
      // Result stays until user chooses an action.
    }

    if (ev.key === "Tab") {
      const activeOverlay = !resultOverlay.hidden ? resultOverlay : (!infoOverlay.hidden ? infoOverlay : null);
      if (!activeOverlay) return;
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
  }

  function handleVisibilityChange() {
    if (!running) return;
    elapsedMs = Date.now() - startTimeMs;
    updateTimerDisplay();
  }

  // ---------- Wiring ----------
  function bindEvents() {
    sizeGrid.addEventListener("click", handleSettingsClick);
    typeSegment.addEventListener("click", handleSettingsClick);
    orderSegment.addEventListener("click", handleSettingsClick);
    difficultySegment.addEventListener("click", handleSettingsClick);
    shuffleSegment.addEventListener("click", handleSettingsClick);

    startBtn.addEventListener("click", startRound);
    infoBtn.addEventListener("click", openInfo);
    backSettingsBtn.addEventListener("click", backToSettings);

    boardEl.addEventListener("click", handleBoardClick);

    infoClose.addEventListener("click", closeInfo);
    infoOk.addEventListener("click", closeInfo);
    infoOverlay.addEventListener("click", onOverlayBackdropClick);
    resultOverlay.addEventListener("click", onOverlayBackdropClick);

    playAgainBtn.addEventListener("click", restartRound);
    resultSettingsBtn.addEventListener("click", backToSettings);

    document.addEventListener("keydown", handleDocumentKeydown);
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  function init() {
    bindEvents();
    syncSettingsUI();
    resetTimer();
    updateProgress();
    updateTarget();
    showSettingsScreen();
  }

  init();
})();
