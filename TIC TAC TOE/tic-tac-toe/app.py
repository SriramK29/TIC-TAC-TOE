"""Flask backend for the Tic-Tac-Toe web application."""

import os
import uuid
from typing import Any, Dict, List, Optional, Tuple

from flask import Flask, jsonify, render_template, request, session

app = Flask(__name__)
app.secret_key = os.environ.get(
    "FLASK_SECRET_KEY", "tic-tac-toe-local-secret-key-2026"
)

# All 8 winning index triplets on a 3x3 board (row-major 0..8)
WINNING_COMBINATIONS: Tuple[Tuple[int, int, int], ...] = (
    (0, 1, 2),  # Top row
    (3, 4, 5),  # Middle row
    (6, 7, 8),  # Bottom row
    (0, 3, 6),  # Left column
    (1, 4, 7),  # Middle column
    (2, 5, 8),  # Right column
    (0, 4, 8),  # Main diagonal
    (2, 4, 6),  # Anti-diagonal
)

VALID_MODES = {"pvp", "pvc"}
MAX_NAME_LENGTH = 20
MAX_SESSIONS = 1000

# In-memory game state store keyed by session game_id
GAME_STATES: Dict[str, Dict[str, Any]] = {}


def sanitize_name(raw_name: Any, default_name: str) -> str:
    """Clean and bound a player's display name."""
    if not isinstance(raw_name, str):
        return default_name
    cleaned = " ".join(raw_name.strip().split())
    if not cleaned:
        return default_name
    return cleaned[:MAX_NAME_LENGTH]


def create_initial_state(
    mode: str = "pvc",
    player_x: str = "Player X",
    player_o: str = "Player O",
) -> Dict[str, Any]:
    """Create a fresh game state dictionary."""
    clean_mode = mode if mode in VALID_MODES else "pvc"
    clean_x = sanitize_name(player_x, "Player X")
    clean_o_pvp = sanitize_name(player_o, "Player O")

    return {
        "board": [""] * 9,
        "mode": clean_mode,
        "current_player": "X",
        "players": {
            "X": clean_x,
            "O": "Computer" if clean_mode == "pvc" else clean_o_pvp,
        },
        "custom_o_name": clean_o_pvp,
        "scores": {"X": 0, "O": 0, "draws": 0},
        "winner": None,
        "winning_cells": [],
        "is_draw": False,
        "game_over": False,
        "last_move": None,
    }


def get_game_id() -> str:
    """Retrieve or initialize the caller's game session ID."""
    game_id = session.get("game_id")
    if not game_id or not isinstance(game_id, str):
        game_id = str(uuid.uuid4())
        session["game_id"] = game_id
    return game_id


def get_game_state() -> Dict[str, Any]:
    """Fetch the current game state for the active session, creating one if absent."""
    game_id = get_game_id()
    if game_id not in GAME_STATES:
        if len(GAME_STATES) >= MAX_SESSIONS:
            # Evict the oldest entry to keep memory bounded
            oldest_key = next(iter(GAME_STATES))
            del GAME_STATES[oldest_key]
        GAME_STATES[game_id] = create_initial_state()
    return GAME_STATES[game_id]


def serialize_state(state: Dict[str, Any]) -> Dict[str, Any]:
    """Return a JSON-safe public view of the game state."""
    return {
        "board": list(state["board"]),
        "mode": state["mode"],
        "current_player": state["current_player"],
        "players": dict(state["players"]),
        "custom_o_name": state["custom_o_name"],
        "scores": dict(state["scores"]),
        "winner": state["winner"],
        "winning_cells": list(state["winning_cells"]),
        "is_draw": state["is_draw"],
        "game_over": state["game_over"],
        "last_move": state["last_move"],
    }


def check_winner(board: List[str]) -> Tuple[Optional[str], List[int]]:
    """Return (winner_mark, winning_indices) if a player has won, else (None, [])."""
    for a, b, c in WINNING_COMBINATIONS:
        if board[a] and board[a] == board[b] == board[c]:
            return board[a], [a, b, c]
    return None, []


def is_board_full(board: List[str]) -> bool:
    """Return True when all 9 board cells are occupied."""
    return all(cell != "" for cell in board)


def minimax(
    board: List[str],
    depth: int,
    is_maximizing: bool,
    alpha: int,
    beta: int,
) -> int:
    """
    Minimax algorithm with alpha-beta pruning.
    Computer plays as 'O' (maximizer) and human plays as 'X' (minimizer).
    Depth weighting encourages faster wins and slower losses.
    """
    winner, _ = check_winner(board)
    if winner == "O":
        return 10 - depth
    if winner == "X":
        return depth - 10
    if is_board_full(board):
        return 0

    if is_maximizing:
        best_score = -1000
        for idx in range(9):
            if board[idx] == "":
                board[idx] = "O"
                score = minimax(board, depth + 1, False, alpha, beta)
                board[idx] = ""
                if score > best_score:
                    best_score = score
                if best_score > alpha:
                    alpha = best_score
                if beta <= alpha:
                    break
        return best_score

    best_score = 1000
    for idx in range(9):
        if board[idx] == "":
            board[idx] = "X"
            score = minimax(board, depth + 1, True, alpha, beta)
            board[idx] = ""
            if score < best_score:
                best_score = score
            if best_score < beta:
                beta = best_score
            if beta <= alpha:
                break
    return best_score


def get_best_computer_move(board: List[str]) -> Optional[int]:
    """Compute the optimal move index for Computer ('O') using Minimax."""
    best_score = -1000
    best_move: Optional[int] = None

    # Evaluate center first so equally optimal branches naturally favor strategic control
    search_order = (4, 0, 2, 6, 8, 1, 3, 5, 7)
    for idx in search_order:
        if board[idx] == "":
            board[idx] = "O"
            score = minimax(board, 0, False, -1000, 1000)
            board[idx] = ""
            if score > best_score:
                best_score = score
                best_move = idx

    return best_move


def apply_move(state: Dict[str, Any], index: int, mark: str) -> None:
    """Place a mark on the board and evaluate win, draw, and turn progression."""
    state["board"][index] = mark
    state["last_move"] = index

    winner, winning_cells = check_winner(state["board"])
    if winner:
        state["winner"] = winner
        state["winning_cells"] = winning_cells
        state["game_over"] = True
        state["scores"][winner] += 1
        return

    if is_board_full(state["board"]):
        state["is_draw"] = True
        state["game_over"] = True
        state["scores"]["draws"] += 1
        return

    state["current_player"] = "O" if mark == "X" else "X"


@app.route("/")
def index():
    """Render the main Tic-Tac-Toe game page."""
    return render_template("index.html")


@app.route("/api/state", methods=["GET"])
def api_get_state():
    """Return the current game state as JSON."""
    state = get_game_state()
    return jsonify(serialize_state(state))


@app.route("/api/move", methods=["POST"])
def api_make_move():
    """Validate and apply a player's move on the 3x3 board."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or "index" not in payload:
        return jsonify({"error": "Request body must include a cell 'index'."}), 400

    index = payload["index"]
    if not isinstance(index, int) or isinstance(index, bool) or not (0 <= index <= 8):
        return jsonify({"error": "Cell index must be an integer between 0 and 8."}), 400

    state = get_game_state()

    if state["game_over"]:
        return jsonify({"error": "This round is already over. Please restart or start a new game."}), 400

    if state["mode"] == "pvc" and state["current_player"] != "X":
        return jsonify({"error": "Please wait for the computer to complete its turn."}), 400

    if state["board"][index] != "":
        return jsonify({"error": "That cell is already occupied."}), 400

    apply_move(state, index, state["current_player"])
    return jsonify(serialize_state(state))


@app.route("/api/computer-move", methods=["POST"])
def api_computer_move():
    """Execute the computer's Minimax move in single-player mode."""
    state = get_game_state()

    if state["mode"] != "pvc":
        return jsonify({"error": "Computer move is only available in single-player mode."}), 400

    if state["game_over"]:
        return jsonify({"error": "Game is already over."}), 400

    if state["current_player"] != "O":
        return jsonify({"error": "It is not the computer's turn."}), 400

    best_move = get_best_computer_move(list(state["board"]))
    if best_move is None:
        return jsonify({"error": "No valid moves remaining."}), 400

    apply_move(state, best_move, "O")
    return jsonify(serialize_state(state))


@app.route("/api/restart", methods=["POST"])
def api_restart_round():
    """Reset the board for a fresh round while preserving scores, mode, and player names."""
    state = get_game_state()
    state["board"] = [""] * 9
    state["current_player"] = "X"
    state["winner"] = None
    state["winning_cells"] = []
    state["is_draw"] = False
    state["game_over"] = False
    state["last_move"] = None
    return jsonify(serialize_state(state))


@app.route("/api/new-game", methods=["POST"])
def api_new_game():
    """Start a completely new game, resetting scores and applying chosen mode/names."""
    payload = request.get_json(silent=True) or {}
    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid JSON payload."}), 400

    current_state = get_game_state()
    mode = payload.get("mode", current_state["mode"])
    if mode not in VALID_MODES:
        return jsonify({"error": "Invalid game mode. Choose 'pvp' or 'pvc'."}), 400

    player_x = payload.get("player_x", current_state["players"]["X"])
    player_o = payload.get("player_o", current_state["custom_o_name"])

    game_id = get_game_id()
    GAME_STATES[game_id] = create_initial_state(
        mode=mode,
        player_x=player_x,
        player_o=player_o,
    )
    return jsonify(serialize_state(GAME_STATES[game_id]))


@app.route("/api/update-names", methods=["POST"])
def api_update_names():
    """Update player names without resetting the active board or scores."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid JSON payload."}), 400

    state = get_game_state()

    if "player_x" in payload:
        state["players"]["X"] = sanitize_name(payload["player_x"], "Player X")

    if "player_o" in payload:
        clean_o = sanitize_name(payload["player_o"], "Player O")
        state["custom_o_name"] = clean_o
        if state["mode"] == "pvp":
            state["players"]["O"] = clean_o

    return jsonify(serialize_state(state))


if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5000)
