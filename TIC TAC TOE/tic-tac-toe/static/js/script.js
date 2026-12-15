/**
 * Tic-Tac-Toe Frontend Controller
 * Communicates with the Flask backend via Fetch API and updates the DOM.
 */

(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  // DOM Elements
  const modeButtons = document.querySelectorAll(".mode-btn");
  const playerXInput = document.getElementById("player-x-input");
  const playerOInput = document.getElementById("player-o-input");
  const playerOLabel = document.getElementById("player-o-label");

  const scoreCardX = document.getElementById("score-card-x");
  const scoreCardO = document.getElementById("score-card-o");
  const scoreNameX = document.getElementById("score-name-x");
  const scoreNameO = document.getElementById("score-name-o");
  const scoreValueX = document.getElementById("score-value-x");
  const scoreValueO = document.getElementById("score-value-o");
  const scoreValueDraws = document.getElementById("score-value-draws");

  const turnBanner = document.getElementById("turn-banner");
  const turnText = document.getElementById("turn-text");
  const gameBoard = document.getElementById("game-board");
  const cellButtons = Array.from(document.querySelectorAll(".cell"));

  const restartBtn = document.getElementById("restart-btn");
  const newGameBtn = document.getElementById("new-game-btn");
  const toastEl = document.getElementById("toast");

  // Modal Elements
  const resultModal = document.getElementById("result-modal");
  const modalCloseBtn = document.getElementById("modal-close-btn");
  const modalBadge = document.getElementById("modal-badge");
  const modalTitle = document.getElementById("modal-title");
  const modalMessage = document.getElementById("modal-message");
  const modalNameX = document.getElementById("modal-name-x");
  const modalNameO = document.getElementById("modal-name-o");
  const modalScoreX = document.getElementById("modal-score-x");
  const modalScoreO = document.getElementById("modal-score-o");
  const modalScoreDraws = document.getElementById("modal-score-draws");
  const modalRestartBtn = document.getElementById("modal-restart-btn");
  const modalNewGameBtn = document.getElementById("modal-new-game-btn");

  // Client-side UI tracking state
  let currentState = null;
  let renderedBoard = Array(9).fill("");
  let isBusy = false;
  let computerTimerId = null;
  let modalTimerId = null;
  let toastTimerId = null;
  let nameDebounceId = null;

  /**
   * Create an animated SVG element for 'X' or 'O'.
   */
  function createMarkSvg(mark) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("aria-hidden", "true");

    if (mark === "X") {
      svg.classList.add("mark-svg", "mark-svg-x");
      const line1 = document.createElementNS(SVG_NS, "line");
      line1.setAttribute("x1", "22");
      line1.setAttribute("y1", "22");
      line1.setAttribute("x2", "78");
      line1.setAttribute("y2", "78");

      const line2 = document.createElementNS(SVG_NS, "line");
      line2.setAttribute("x1", "78");
      line2.setAttribute("y1", "22");
      line2.setAttribute("x2", "22");
      line2.setAttribute("y2", "78");

      svg.appendChild(line1);
      svg.appendChild(line2);
    } else {
      svg.classList.add("mark-svg", "mark-svg-o");
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", "50");
      circle.setAttribute("cy", "50");
      circle.setAttribute("r", "30");
      svg.appendChild(circle);
    }

    return svg;
  }

  /**
   * Wrapper around fetch for JSON API calls with consistent error handling.
   */
  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Something went wrong. Please try again.");
    }
    return data;
  }

  /**
   * Show a brief error message to the user.
   */
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimerId);
    toastTimerId = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 3200);
  }

  /**
   * Cancel pending asynchronous timers (AI delay / modal delay).
   */
  function clearPendingTimers() {
    if (computerTimerId !== null) {
      clearTimeout(computerTimerId);
      computerTimerId = null;
    }
    if (modalTimerId !== null) {
      clearTimeout(modalTimerId);
      modalTimerId = null;
    }
  }

  /**
   * Hide the game result modal.
   */
  function hideModal() {
    resultModal.classList.add("hidden");
  }

  /**
   * Populate and show the game result modal.
   */
  function showResultModal(state) {
    modalBadge.className = "modal-badge";

    if (state.winner) {
      const winnerName = state.players[state.winner];
      modalBadge.textContent = state.winner;
      modalBadge.classList.add(
        state.winner === "X" ? "badge-win-x" : "badge-win-o"
      );

      if (state.mode === "pvc" && state.winner === "O") {
        modalTitle.textContent = "Computer Wins!";
        modalMessage.textContent = `Nice try, ${state.players.X}! The AI took this round.`;
      } else {
        modalTitle.textContent = "Congratulations!";
        modalMessage.textContent = `${winnerName} wins the round!`;
      }
    } else {
      modalBadge.textContent = "=";
      modalBadge.classList.add("badge-draw");
      modalTitle.textContent = "It's a Draw!";
      modalMessage.textContent =
        "All cells are filled with no winner. Ready for a rematch?";
    }

    modalNameX.textContent = state.players.X;
    modalNameO.textContent = state.players.O;
    modalScoreX.textContent = state.scores.X;
    modalScoreO.textContent = state.scores.O;
    modalScoreDraws.textContent = state.scores.draws;

    resultModal.classList.remove("hidden");
  }

  /**
   * Sync mode buttons and player name inputs with the backend state.
   */
  function renderControlsAndNames(state) {
    modeButtons.forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    if (document.activeElement !== playerXInput) {
      playerXInput.value = state.players.X === "Player X" ? "" : state.players.X;
    }

    if (state.mode === "pvc") {
      playerOLabel.textContent = "Computer (AI)";
      playerOInput.disabled = true;
      playerOInput.value = "Computer";
    } else {
      playerOLabel.textContent = "Player O";
      playerOInput.disabled = false;
      if (document.activeElement !== playerOInput) {
        playerOInput.value =
          state.custom_o_name === "Player O" ? "" : state.custom_o_name;
      }
    }
  }

  /**
   * Update scoreboard cards and turn status banner.
   */
  function renderStatusAndScoreboard(state, isComputerThinking = false) {
    scoreNameX.textContent = state.players.X;
    scoreNameO.textContent = state.players.O;
    scoreValueX.textContent = state.scores.X;
    scoreValueO.textContent = state.scores.O;
    scoreValueDraws.textContent = state.scores.draws;

    const xActive = !state.game_over && state.current_player === "X";
    const oActive = !state.game_over && state.current_player === "O";
    scoreCardX.classList.toggle("active-turn", xActive);
    scoreCardO.classList.toggle("active-turn", oActive);

    turnBanner.className = "turn-banner";
    if (state.winner) {
      turnBanner.classList.add(state.winner === "X" ? "turn-x" : "turn-o");
      turnText.textContent = `${state.players[state.winner]} Wins!`;
    } else if (state.is_draw) {
      turnBanner.classList.add("turn-draw");
      turnText.textContent = "Round Ended in a Draw";
    } else if (isComputerThinking) {
      turnBanner.classList.add("turn-o", "thinking");
      turnText.textContent = "Computer is thinking...";
    } else {
      turnBanner.classList.add(state.current_player === "X" ? "turn-x" : "turn-o");
      turnText.textContent = `${state.players[state.current_player]}'s Turn (${state.current_player})`;
    }
  }

  /**
   * Update the 3x3 grid cells without re-animating unchanged marks.
   */
  function renderBoard(state, lockBoard = false) {
    const shouldLock =
      lockBoard ||
      state.game_over ||
      (state.mode === "pvc" && state.current_player === "O");

    gameBoard.classList.toggle("board-locked", shouldLock);
    gameBoard.classList.toggle("next-x", !shouldLock && state.current_player === "X");
    gameBoard.classList.toggle("next-o", !shouldLock && state.current_player === "O");

    const winSet = new Set(state.winning_cells || []);

    cellButtons.forEach((cell, idx) => {
      const mark = state.board[idx];
      const prevMark = renderedBoard[idx];

      if (mark !== prevMark) {
        cell.innerHTML = "";
        cell.classList.remove("occupied", "mark-x", "mark-o");
        if (mark) {
          cell.classList.add("occupied", mark === "X" ? "mark-x" : "mark-o");
          cell.appendChild(createMarkSvg(mark));
        }
        renderedBoard[idx] = mark;
      }

      cell.classList.remove("win-cell-x", "win-cell-o");
      if (state.winner && winSet.has(idx)) {
        cell.classList.add(state.winner === "X" ? "win-cell-x" : "win-cell-o");
      }

      const row = Math.floor(idx / 3) + 1;
      const col = (idx % 3) + 1;
      const labelSuffix = mark ? `occupied by ${mark}` : "empty";
      cell.setAttribute("aria-label", `Row ${row} Column ${col}, ${labelSuffix}`);
      cell.disabled = Boolean(mark) || shouldLock;
    });
  }

  /**
   * Render the complete game state and schedule modal when a round finishes.
   */
  function renderGame(state, options = {}) {
    const { isComputerThinking = false, triggerModal = false } = options;
    currentState = state;

    renderControlsAndNames(state);
    renderStatusAndScoreboard(state, isComputerThinking);
    renderBoard(state, isComputerThinking);

    if (triggerModal && state.game_over) {
      clearTimeout(modalTimerId);
      modalTimerId = setTimeout(() => {
        showResultModal(state);
      }, 420);
    }
  }

  /**
   * Request the computer's Minimax move after a brief natural delay.
   */
  function triggerComputerTurn() {
    if (!currentState || currentState.game_over) return;
    if (currentState.mode !== "pvc" || currentState.current_player !== "O") return;

    isBusy = true;
    renderGame(currentState, { isComputerThinking: true });

    computerTimerId = setTimeout(async () => {
      computerTimerId = null;
      try {
        const nextState = await apiRequest("/api/computer-move", {
          method: "POST",
        });
        isBusy = false;
        renderGame(nextState, { triggerModal: nextState.game_over });
      } catch (err) {
        isBusy = false;
        showToast(err.message);
        renderGame(currentState);
      }
    }, 340);
  }

  /**
   * Handle a player clicking a cell on the board.
   */
  async function handleCellClick(index) {
    if (!currentState || isBusy || currentState.game_over) return;
    if (currentState.board[index] !== "") return;
    if (currentState.mode === "pvc" && currentState.current_player !== "X") return;

    isBusy = true;
    try {
      const nextState = await apiRequest("/api/move", {
        method: "POST",
        body: JSON.stringify({ index }),
      });
      isBusy = false;
      renderGame(nextState, { triggerModal: nextState.game_over });

      if (!nextState.game_over && nextState.mode === "pvc" && nextState.current_player === "O") {
        triggerComputerTurn();
      }
    } catch (err) {
      isBusy = false;
      showToast(err.message);
    }
  }

  /**
   * Restart the current round while preserving scores and player names.
   */
  async function handleRestart() {
    clearPendingTimers();
    hideModal();
    isBusy = true;
    try {
      const nextState = await apiRequest("/api/restart", { method: "POST" });
      isBusy = false;
      renderGame(nextState);
    } catch (err) {
      isBusy = false;
      showToast(err.message);
    }
  }

  /**
   * Start a brand-new game (resets scores and board).
   */
  async function handleNewGame(targetMode = null) {
    clearPendingTimers();
    hideModal();
    isBusy = true;

    const mode = targetMode || (currentState ? currentState.mode : "pvc");
    const playerX = playerXInput.value.trim() || "Player X";
    const playerO =
      mode === "pvp"
        ? playerOInput.value.trim() || "Player O"
        : currentState?.custom_o_name || "Player O";

    try {
      const nextState = await apiRequest("/api/new-game", {
        method: "POST",
        body: JSON.stringify({
          mode,
          player_x: playerX,
          player_o: playerO,
        }),
      });
      isBusy = false;
      renderGame(nextState);
    } catch (err) {
      isBusy = false;
      showToast(err.message);
    }
  }

  /**
   * Persist updated player names to the backend without resetting the round.
   */
  async function syncPlayerNames() {
    if (!currentState) return;
    const payload = {
      player_x: playerXInput.value.trim() || "Player X",
    };
    if (currentState.mode === "pvp") {
      payload.player_o = playerOInput.value.trim() || "Player O";
    }

    try {
      const nextState = await apiRequest("/api/update-names", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      currentState = nextState;
      renderStatusAndScoreboard(nextState, isBusy && nextState.mode === "pvc");
    } catch (err) {
      showToast(err.message);
    }
  }

  function scheduleNameSync() {
    clearTimeout(nameDebounceId);
    nameDebounceId = setTimeout(syncPlayerNames, 250);
  }

  // Event Listeners
  cellButtons.forEach((cell) => {
    cell.addEventListener("click", () => {
      const index = Number(cell.dataset.index);
      handleCellClick(index);
    });
  });

  modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const selectedMode = btn.dataset.mode;
      if (currentState && currentState.mode === selectedMode && !isBusy) {
        return;
      }
      handleNewGame(selectedMode);
    });
  });

  restartBtn.addEventListener("click", handleRestart);
  newGameBtn.addEventListener("click", () => handleNewGame());
  modalRestartBtn.addEventListener("click", handleRestart);
  modalNewGameBtn.addEventListener("click", () => handleNewGame());
  modalCloseBtn.addEventListener("click", hideModal);

  resultModal.addEventListener("click", (event) => {
    if (event.target === resultModal) {
      hideModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !resultModal.classList.contains("hidden")) {
      hideModal();
    }
  });

  playerXInput.addEventListener("input", scheduleNameSync);
  playerOInput.addEventListener("input", scheduleNameSync);
  playerXInput.addEventListener("blur", syncPlayerNames);
  playerOInput.addEventListener("blur", syncPlayerNames);

  // Initialize game state on page load
  async function init() {
    try {
      const state = await apiRequest("/api/state");
      renderGame(state);
      if (!state.game_over && state.mode === "pvc" && state.current_player === "O") {
        triggerComputerTurn();
      }
    } catch (err) {
      showToast(err.message);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
