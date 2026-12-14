(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // ---------- Elements ----------
  const badgeEl = $("m-badge");
  const subtitleEl = $("m-subtitle");
  const levelLabelEl = $("m-level-label");
  const boardEl = $("m-board");
  const dpadEl = $("m-dpad");

  const startOverlay = $("m-start-overlay");
  const panelHome = $("m-panel-home");
  const panelDifficulty = $("m-panel-difficulty");
  const panelSize = $("m-panel-size");
  const sizeLabelEl = $("m-size-label");
  const startGameBtn = $("m-start-game-btn");
  const aboutBtn = $("m-about-btn");
  const difficultyBackBtn = $("m-difficulty-back-btn");
  const sizeBackBtn = $("m-size-back-btn");

  const aboutOverlay = $("m-about-overlay");
  const aboutClose = $("m-about-close");
  const aboutOk = $("m-about-ok");

  const resultOverlay = $("m-result-overlay");
  const resultTitleEl = $("m-result-title");
  const resultTextEl = $("m-result-text");
  const resultMetaEl = $("m-result-meta");
  const nextLevelBtn = $("m-next-level-btn");
  const playAgainBtn = $("m-play-again-btn");
  const resultSettingsBtn = $("m-result-settings-btn");
  const settingsBtn = $("m-settings-btn");

  const DIFFICULTY_NAMES = {
    easy: "Лёгкий",
    hard: "Сложный"
  };

  const MOVE_INTERVAL_MS = 120;

  const DIRECTION_BY_NAME = {
    up: { dr: -1, dc: 0 },
    down: { dr: 1, dc: 0 },
    left: { dr: 0, dc: -1 },
    right: { dr: 0, dc: 1 }
  };

  // ---------- State ----------
  let selectedDifficulty = "easy";
  let config = { size: 10, difficulty: "easy", difficultyName: "Лёгкий" };
  let maze = [];
  let trail = [];
  let filled = [];
  let cellEls = [];
  let player = { r: 0, c: 0 };
  let startCell = { r: 0, c: 0 };
  let endCell = { r: 0, c: 0 };
  let running = false;
  let finished = false;
  let activeKey = null;
  let moveIntervalId = 0;
  let dpadPointerAt = 0;
  let dpadPointerActive = false;
  let lastFocusedBeforeModal = null;
  let playerToken = null;

  // ---------- Utilities ----------
  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function cellKey(r, c) {
    return r + "," + c;
  }

  function inBounds(r, c) {
    return r >= 0 && r < config.size && c >= 0 && c < config.size;
  }

  function isStartCell(r, c) {
    return r === startCell.r && c === startCell.c;
  }

  function isEndCell(r, c) {
    return r === endCell.r && c === endCell.c;
  }

  function edgeCells(size, kind) {
    const cells = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (kind === "start" && (r === 0 || c === 0)) {
          cells.push({ r: r, c: c });
        }
        if (kind === "end" && (r === size - 1 || c === size - 1)) {
          cells.push({ r: r, c: c });
        }
      }
    }
    return cells;
  }

  function openInMaze(maze, r, c, dr, dc) {
    const n = maze.length;
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= n || nc < 0 || nc >= n) return false;
    const w = maze[r][c];
    if (dr === -1) return !w.t;
    if (dr === 1) return !w.b;
    if (dc === -1) return !w.l;
    if (dc === 1) return !w.r;
    return false;
  }

  function bfsMoves(maze, start) {
    const n = maze.length;
    const dist = Array.from({ length: n }, () => Array(n).fill(-1));
    const queue = [start];
    dist[start.r][start.c] = 0;

    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      for (const d of [
        { dr: -1, dc: 0 },
        { dr: 1, dc: 0 },
        { dr: 0, dc: -1 },
        { dr: 0, dc: 1 }
      ]) {
        if (!openInMaze(maze, cur.r, cur.c, d.dr, d.dc)) continue;
        const nr = cur.r + d.dr;
        const nc = cur.c + d.dc;
        if (dist[nr][nc] !== -1) continue;
        dist[nr][nc] = dist[cur.r][cur.c] + 1;
        queue.push({ r: nr, c: nc });
      }
    }

    return dist;
  }

  function findEdgePairs(size, maze, minMoves) {
    const starts = edgeCells(size, "start");
    const ends = edgeCells(size, "end");
    const qualifying = [];
    let best = null;

    for (const start of starts) {
      const dist = bfsMoves(maze, start);
      for (const end of ends) {
        if (start.r === end.r && start.c === end.c) continue;
        const moves = dist[end.r][end.c];
        if (moves < 0) continue;

        const pair = { start: start, end: end, moves: moves };
        if (!best || moves > best.moves) best = pair;
        if (moves >= minMoves) qualifying.push(pair);
      }
    }

    return { qualifying: qualifying, best: best };
  }

  function generateMazeWithPath(size) {
    const minMoves = Math.ceil((size * size) / 3);
    let fallback = null;

    for (let attempt = 0; attempt < 30; attempt++) {
      const maze = generateMaze(size);
      const result = findEdgePairs(size, maze, minMoves);

      if (result.best && (!fallback || result.best.moves > fallback.moves)) {
        fallback = {
          maze: maze,
          start: result.best.start,
          end: result.best.end,
          moves: result.best.moves
        };
      }

      if (result.qualifying.length > 0) {
        const pick = result.qualifying[Math.floor(Math.random() * result.qualifying.length)];
        return {
          maze: maze,
          start: pick.start,
          end: pick.end,
          moves: pick.moves
        };
      }
    }

    return fallback;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  // ---------- Maze generation (recursive backtracker / DFS) ----------
  function generateMaze(size) {
    const walls = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      for (let c = 0; c < size; c++) {
        row.push({ t: true, r: true, b: true, l: true });
      }
      walls.push(row);
    }

    const visited = Array.from({ length: size }, () => Array(size).fill(false));
    const stack = [];
    const sr = 0;
    const sc = 0;
    visited[sr][sc] = true;
    stack.push({ r: sr, c: sc });

    const dirs = [
      { dr: -1, dc: 0, wall: "t", opp: "b" },
      { dr: 0, dc: 1, wall: "r", opp: "l" },
      { dr: 1, dc: 0, wall: "b", opp: "t" },
      { dr: 0, dc: -1, wall: "l", opp: "r" }
    ];

    while (stack.length > 0) {
      const cur = stack[stack.length - 1];
      const neighbors = [];

      for (let i = 0; i < dirs.length; i++) {
        const d = dirs[i];
        const nr = cur.r + d.dr;
        const nc = cur.c + d.dc;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && !visited[nr][nc]) {
          neighbors.push({ nr: nr, nc: nc, d: d });
        }
      }

      if (neighbors.length === 0) {
        stack.pop();
        continue;
      }

      const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
      walls[cur.r][cur.c][pick.d.wall] = false;
      walls[pick.nr][pick.nc][pick.d.opp] = false;
      visited[pick.nr][pick.nc] = true;
      stack.push({ r: pick.nr, c: pick.nc });
    }

    return walls;
  }

  function openEntrances() {
    // Start: an outer wall on the left or top edge.
    if (startCell.c === 0) {
      maze[startCell.r][0].l = false;
    }
    if (startCell.r === 0) {
      maze[0][startCell.c].t = false;
    }

    // End: an outer wall on the right or bottom edge.
    if (endCell.c === config.size - 1) {
      maze[endCell.r][config.size - 1].r = false;
    }
    if (endCell.r === config.size - 1) {
      maze[config.size - 1][endCell.c].b = false;
    }
  }

  // ---------- Board rendering ----------
  function buildBoard() {
    boardEl.innerHTML = "";
    boardEl.style.setProperty("--m-size", String(config.size));
    cellEls = Array.from({ length: config.size }, () => Array(config.size).fill(null));

    const frag = document.createDocumentFragment();
    const size = config.size;
    const wallPx = size >= 20 ? "2px" : "2px";

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = document.createElement("div");
        cell.className = "m-cell";
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.setAttribute("role", "gridcell");
        cell.setAttribute("aria-label", "Клетка " + (r + 1) + ", " + (c + 1));

        const w = maze[r][c];
        cell.style.borderTopWidth = w.t ? wallPx : "0";
        cell.style.borderLeftWidth = w.l ? wallPx : "0";
        cell.style.borderRightWidth = (c === size - 1 && w.r) ? wallPx : "0";
        cell.style.borderBottomWidth = (r === size - 1 && w.b) ? wallPx : "0";

        if (isStartCell(r, c)) {
          cell.classList.add("is-start");
          cell.setAttribute("aria-label", "Старт, клетка " + (r + 1) + ", " + (c + 1));
        }

        if (isEndCell(r, c)) {
          cell.classList.add("is-end");
          cell.setAttribute("aria-label", "Выход, клетка " + (r + 1) + ", " + (c + 1));
        }

        frag.appendChild(cell);
        cellEls[r][c] = cell;
      }
    }

    boardEl.appendChild(frag);

    playerToken = document.createElement("span");
    playerToken.className = "m-player";
    playerToken.setAttribute("aria-hidden", "true");
  }

  function renderPlayer() {
    for (let r = 0; r < config.size; r++) {
      for (let c = 0; c < config.size; c++) {
        const cell = cellEls[r][c];
        if (!cell) continue;
        cell.classList.toggle("is-filled", filled[r][c]);
        cell.classList.toggle("is-player", r === player.r && c === player.c);
      }
    }

    // Place token in current cell.
    const currentCell = cellEls[player.r][player.c];
    if (currentCell && playerToken) {
      if (playerToken.parentNode !== currentCell) {
        currentCell.appendChild(playerToken);
      }
    }
  }

  function updateHeader() {
    badgeEl.textContent = config.size + " × " + config.size;
    subtitleEl.textContent = "Найдите выход из случайного лабиринта.";
    levelLabelEl.textContent = config.difficultyName + " · " + config.size + " × " + config.size;
  }

  function setIdleHeader() {
    badgeEl.textContent = "2 уровня";
    subtitleEl.textContent = "Найдите выход из случайного лабиринта.";
    levelLabelEl.textContent = "Выберите уровень сложности";
  }

  // ---------- Movement ----------
  function canMove(fromR, fromC, toR, toC) {
    if (!inBounds(toR, toC)) return false;
    const dr = toR - fromR;
    const dc = toC - fromC;
    const w = maze[fromR][fromC];

    if (dr === -1 && dc === 0) return !w.t;
    if (dr === 1 && dc === 0) return !w.b;
    if (dr === 0 && dc === 1) return !w.r;
    if (dr === 0 && dc === -1) return !w.l;
    return false;
  }

  function findTrailIndex(r, c) {
    for (let i = trail.length - 1; i >= 0; i--) {
      if (trail[i].r === r && trail[i].c === c) return i;
    }
    return -1;
  }

  function clearFilledCell(r, c) {
    if (isStartCell(r, c)) return;
    filled[r][c] = false;
  }

  function finishRound() {
    running = false;
    finished = true;
    stopMoveInterval();
    showResult();
  }

  function tryMove(dr, dc) {
    if (!running || finished) return false;

    const curR = player.r;
    const curC = player.c;
    const nr = curR + dr;
    const nc = curC + dc;

    if (!canMove(curR, curC, nr, nc)) return false;

    const showTrail = config.difficulty === "easy";
    const prevIndex = trail.length - 2;
    const isBacktrack = prevIndex >= 0 && trail[prevIndex].r === nr && trail[prevIndex].c === nc;

    if (isBacktrack) {
      // Move back: in easy mode remove fill from the cell we are leaving.
      const leaving = trail[trail.length - 1];
      if (showTrail) {
        clearFilledCell(leaving.r, leaving.c);
      }
      trail.pop();
      player = { r: nr, c: nc };
    } else {
      const existingIndex = findTrailIndex(nr, nc);
      if (existingIndex !== -1) {
        // Robustness: target already in trail (should not happen in a perfect maze).
        for (let i = trail.length - 1; i > existingIndex; i--) {
          if (showTrail) {
            clearFilledCell(trail[i].r, trail[i].c);
          }
        }
        trail = trail.slice(0, existingIndex + 1);
        player = { r: nr, c: nc };
      } else {
        // Forward move.
        trail.push({ r: nr, c: nc });
        if (showTrail) {
          filled[nr][nc] = true;
        }
        player = { r: nr, c: nc };
      }
    }

    renderPlayer();

    if (isEndCell(player.r, player.c)) {
      finishRound();
    }

    return true;
  }

  function directionFromKey(key) {
    switch (key) {
      case "ArrowUp": return { dr: -1, dc: 0 };
      case "ArrowDown": return { dr: 1, dc: 0 };
      case "ArrowLeft": return { dr: 0, dc: -1 };
      case "ArrowRight": return { dr: 0, dc: 1 };
      default: return null;
    }
  }

  function clearDpadPressed() {
    if (!dpadEl) return;
    dpadEl.querySelectorAll(".is-pressed").forEach((btn) => {
      btn.classList.remove("is-pressed");
    });
  }

  function stopMoveInterval() {
    if (moveIntervalId) {
      window.clearInterval(moveIntervalId);
      moveIntervalId = 0;
    }
    activeKey = null;
    clearDpadPressed();
  }

  function startMoveInterval(key, fixedDir) {
    stopMoveInterval();
    activeKey = key;
    moveIntervalId = window.setInterval(() => {
      if (!running || finished) {
        stopMoveInterval();
        return;
      }
      const dir = fixedDir || directionFromKey(activeKey);
      if (!dir) {
        stopMoveInterval();
        return;
      }
      tryMove(dir.dr, dir.dc);
    }, MOVE_INTERVAL_MS);
  }

  function handleKeyDown(ev) {
    const dir = directionFromKey(ev.key);
    if (!dir) {
      if (ev.key === "Escape") {
        handleEscape();
      }
      return;
    }

    // Prevent page scrolling for arrow keys always.
    ev.preventDefault();

    if (ev.repeat) {
      // We handle repeat ourselves with a fixed interval.
      return;
    }

    if (!running || finished) return;
    if (isAnyModalOpen()) return;

    // The keyboard takes over from a held on-screen button.
    dpadPointerActive = false;

    // Immediate single step.
    tryMove(dir.dr, dir.dc);

    // If the move finished the game, don't start interval.
    if (!running || finished) {
      stopMoveInterval();
      return;
    }

    startMoveInterval(ev.key);
  }

  function handleKeyUp(ev) {
    const dir = directionFromKey(ev.key);
    if (!dir) return;
    ev.preventDefault();
    if (activeKey === ev.key) {
      stopMoveInterval();
    }
  }

  function dpadButtonFromEvent(ev) {
    if (!dpadEl || !(ev.target instanceof Element)) return null;
    const btn = ev.target.closest("[data-dir]");
    return btn && dpadEl.contains(btn) ? btn : null;
  }

  function handleDpadPointerDown(ev) {
    const btn = dpadButtonFromEvent(ev);
    if (!btn) return;

    // Keep the press from selecting text, scrolling the page or firing a
    // synthetic click that would move the player twice.
    ev.preventDefault();
    dpadPointerAt = Date.now();

    if (!running || finished || isAnyModalOpen()) return;

    const dir = DIRECTION_BY_NAME[btn.dataset.dir];
    if (!dir) return;

    dpadPointerActive = true;
    tryMove(dir.dr, dir.dc);
    if (!running || finished || isAnyModalOpen()) {
      stopMoveInterval();
      dpadPointerActive = false;
      return;
    }

    startMoveInterval("dpad:" + btn.dataset.dir, dir);
    btn.classList.add("is-pressed");
  }

  function handleDpadPointerUp() {
    if (!dpadPointerActive) return;
    dpadPointerActive = false;
    stopMoveInterval();
  }

  function handleDpadClick(ev) {
    const btn = dpadButtonFromEvent(ev);
    if (!btn) return;

    // Touch and pen presses already move on pointerdown.
    if (Date.now() - dpadPointerAt < 600) return;
    if (!running || finished || isAnyModalOpen()) return;

    const dir = DIRECTION_BY_NAME[btn.dataset.dir];
    if (!dir) return;
    tryMove(dir.dr, dir.dc);
  }

  function handleWindowBlur() {
    dpadPointerActive = false;
    stopMoveInterval();
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      dpadPointerActive = false;
      stopMoveInterval();
    }
  }

  // ---------- Panels / overlays ----------
  function isOverlayVisible(overlay) {
    return overlay && !overlay.hidden;
  }

  function isAnyModalOpen() {
    return isOverlayVisible(startOverlay) || isOverlayVisible(aboutOverlay) || isOverlayVisible(resultOverlay);
  }

  function syncBodyModalState() {
    document.body.classList.toggle("m-modal-open", isAnyModalOpen());
  }

  function getFocusable(container) {
    return Array.from(
      container.querySelectorAll(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.hidden && el.offsetParent !== null);
  }

  function openOverlay(overlay, focusEl) {
    if (!overlay) return;
    lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    overlay.hidden = false;
    syncBodyModalState();

    const target = focusEl || getFocusable(overlay)[0] || overlay;
    window.requestAnimationFrame(() => {
      if (target && typeof target.focus === "function") {
        target.focus({ preventScroll: true });
      }
    });
  }

  function closeOverlay(overlay, restoreFocus) {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    syncBodyModalState();

    if (restoreFocus && lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus({ preventScroll: true });
    }
  }

  function showStartPanelHome() {
    panelHome.hidden = false;
    panelDifficulty.hidden = true;
    panelSize.hidden = true;
  }

  function syncDifficultySelection() {
    panelDifficulty.querySelectorAll("[data-difficulty]").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.difficulty === selectedDifficulty);
    });
  }

  function showStartPanelDifficulty() {
    panelHome.hidden = true;
    panelDifficulty.hidden = false;
    panelSize.hidden = true;
    syncDifficultySelection();
  }

  function showStartPanelSize() {
    panelHome.hidden = true;
    panelDifficulty.hidden = true;
    panelSize.hidden = false;
    sizeLabelEl.textContent = "Размер поля · " + DIFFICULTY_NAMES[selectedDifficulty];
  }

  function openStartOverlay(panel) {
    closeOverlay(resultOverlay, false);
    closeOverlay(aboutOverlay, false);
    if (panel === "difficulty") {
      showStartPanelDifficulty();
    } else if (panel === "size") {
      showStartPanelSize();
    } else {
      showStartPanelHome();
    }
    if (startOverlay.hidden) {
      openOverlay(startOverlay);
    } else {
      syncBodyModalState();
      const focusEl = panel === "difficulty"
        ? panelDifficulty.querySelector(".m-difficulty")
        : (panel === "size"
          ? panelSize.querySelector(".m-difficulty")
          : startGameBtn);
      if (focusEl) {
        focusEl.focus({ preventScroll: true });
      }
    }
  }

  function closeStartOverlay() {
    closeOverlay(startOverlay, false);
  }

  function openAbout() {
    openOverlay(aboutOverlay, aboutClose);
  }

  function closeAbout(restoreFocus) {
    closeOverlay(aboutOverlay, restoreFocus !== false);
  }

  function openResult() {
    resultMetaEl.textContent = config.difficultyName + " · " + config.size + " × " + config.size;
    openOverlay(resultOverlay, nextLevelBtn.hidden ? playAgainBtn : nextLevelBtn);
  }

  function closeResult(restoreFocus) {
    closeOverlay(resultOverlay, restoreFocus === true);
  }

  function resetRoundState() {
    stopMoveInterval();
    running = false;
    finished = false;
    trail = [];
    filled = Array.from({ length: config.size }, () => Array(config.size).fill(false));
    player = { r: startCell.r, c: startCell.c };
  }

  function startRound() {
    const generated = generateMazeWithPath(config.size);
    maze = generated.maze;
    startCell = generated.start;
    endCell = generated.end;
    openEntrances();
    resetRoundState();

    // In easy mode the start cell is filled; in hard mode the background is static.
    trail.push({ r: startCell.r, c: startCell.c });
    if (config.difficulty === "easy") {
      filled[startCell.r][startCell.c] = true;
    }
    player = { r: startCell.r, c: startCell.c };

    buildBoard();
    renderPlayer();
    updateHeader();

    closeResult(false);
    closeAbout(false);
    closeStartOverlay();

    running = true;
    finished = false;

    window.requestAnimationFrame(() => {
      boardEl.focus({ preventScroll: true });
    });
  }

  function startRoundWithConfig(size, difficulty) {
    const normalized = clamp(Number(size) || 10, 10, 20);
    const normalizedDifficulty = difficulty === "hard" ? "hard" : "easy";
    config = {
      size: normalized,
      difficulty: normalizedDifficulty,
      difficultyName: DIFFICULTY_NAMES[normalizedDifficulty]
    };
    startRound();
  }

  function restartSameSize() {
    if (!config || !config.size) {
      openStartOverlay("difficulty");
      return;
    }
    startRound();
  }

  function getNextConfig() {
    const sizes = [10, 14, 20];
    const index = sizes.indexOf(config.size);
    if (index < 0) return null;

    if (config.difficulty === "easy") {
      if (index < sizes.length - 1) {
        return { size: sizes[index + 1], difficulty: "easy" };
      }
      return { size: 20, difficulty: "hard" };
    }

    if (config.difficulty === "hard" && index < sizes.length - 1) {
      return { size: sizes[index + 1], difficulty: "hard" };
    }

    return null;
  }

  function startNextLevel() {
    const next = getNextConfig();
    if (!next) return;

    selectedDifficulty = next.difficulty;
    config = {
      size: next.size,
      difficulty: next.difficulty,
      difficultyName: DIFFICULTY_NAMES[next.difficulty]
    };
    startRound();
  }

  function goToDifficultyPanel() {
    stopMoveInterval();
    running = false;
    finished = false;
    closeResult(false);
    closeAbout(false);
    setIdleHeader();
    openStartOverlay("difficulty");
  }

  function showResult() {
    const next = getNextConfig();

    resultTitleEl.textContent = "Лабиринт пройден!";
    resultTextEl.textContent = "Вы нашли выход.";
    resultMetaEl.textContent = config.difficultyName + " · " + config.size + " × " + config.size;
    nextLevelBtn.hidden = !next;
    playAgainBtn.classList.toggle("btn--ghost", !!next);
    openResult();
  }

  function handleEscape() {
    if (isOverlayVisible(aboutOverlay)) {
      closeAbout(true);
      return;
    }
    // Result overlay and start overlay do not close on Escape.
  }

  function handleDocumentKeydown(ev) {
    if (ev.key === "Tab") {
      handleTabTrap(ev);
      // Don't return; Tab doesn't affect game.
    }
    handleKeyDown(ev);
  }

  function handleTabTrap(ev) {
    if (ev.key !== "Tab") return;

    const activeOverlay = isOverlayVisible(aboutOverlay)
      ? aboutOverlay
      : (isOverlayVisible(resultOverlay)
        ? resultOverlay
        : (isOverlayVisible(startOverlay) ? startOverlay : null));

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

  function handleOverlayBackdropClick(ev) {
    if (ev.target === aboutOverlay) {
      closeAbout(true);
      return;
    }
    // Start and result overlays are not closed by backdrop click.
  }

  function bindEvents() {
    startGameBtn.addEventListener("click", () => {
      showStartPanelDifficulty();
      const first = panelDifficulty.querySelector(".m-difficulty");
      if (first) first.focus({ preventScroll: true });
    });

    difficultyBackBtn.addEventListener("click", () => {
      showStartPanelHome();
      startGameBtn.focus({ preventScroll: true });
    });

    panelDifficulty.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-difficulty]");
      if (!btn) return;
      selectedDifficulty = btn.dataset.difficulty === "hard" ? "hard" : "easy";
      syncDifficultySelection();
      showStartPanelSize();
      const firstSize = panelSize.querySelector(".m-difficulty");
      if (firstSize) firstSize.focus({ preventScroll: true });
    });

    panelSize.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-size]");
      if (!btn) return;
      startRoundWithConfig(Number(btn.dataset.size), selectedDifficulty);
    });

    sizeBackBtn.addEventListener("click", () => {
      showStartPanelDifficulty();
      const first = panelDifficulty.querySelector(".m-difficulty");
      if (first) first.focus({ preventScroll: true });
    });

    aboutBtn.addEventListener("click", () => {
      openAbout();
    });

    aboutClose.addEventListener("click", () => {
      closeAbout(true);
    });

    aboutOk.addEventListener("click", () => {
      closeAbout(true);
    });

    aboutOverlay.addEventListener("click", handleOverlayBackdropClick);
    resultOverlay.addEventListener("click", handleOverlayBackdropClick);
    startOverlay.addEventListener("click", handleOverlayBackdropClick);

    settingsBtn.addEventListener("click", () => {
      goToDifficultyPanel();
    });

    nextLevelBtn.addEventListener("click", () => {
      startNextLevel();
    });

    playAgainBtn.addEventListener("click", () => {
      restartSameSize();
    });

    resultSettingsBtn.addEventListener("click", () => {
      goToDifficultyPanel();
    });

    if (dpadEl) {
      dpadEl.addEventListener("pointerdown", handleDpadPointerDown);
      dpadEl.addEventListener("click", handleDpadClick);
      dpadEl.addEventListener("contextmenu", (ev) => ev.preventDefault());
      document.addEventListener("pointerup", handleDpadPointerUp);
      document.addEventListener("pointercancel", handleDpadPointerUp);
    }

    document.addEventListener("keydown", handleDocumentKeydown);
    document.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  function init() {
    bindEvents();
    showStartPanelHome();
    // Start overlay is visible by default in HTML.
    syncBodyModalState();

    // Prepare a default preview board so the page is not empty behind the overlay.
    config = { size: 10, difficulty: "easy", difficultyName: "Лёгкий" };
    const preview = generateMazeWithPath(config.size);
    maze = preview.maze;
    startCell = preview.start;
    endCell = preview.end;
    openEntrances();
    resetRoundState();
    trail.push({ r: startCell.r, c: startCell.c });
    filled[startCell.r][startCell.c] = true;
    player = { r: startCell.r, c: startCell.c };
    buildBoard();
    renderPlayer();
    // Keep round not running until user chooses difficulty.
    running = false;
    finished = false;
    setIdleHeader();

    // Focus the primary action for keyboard users.
    window.requestAnimationFrame(() => {
      if (isOverlayVisible(startOverlay)) {
        startGameBtn.focus({ preventScroll: true });
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
