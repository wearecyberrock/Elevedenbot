#!/usr/bin/env bash
# ==============================================================================
# Assimilis Local Workstation Launcher (Linux / macOS / WSL)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEBUI_DIR="${SCRIPT_DIR}/webui"

echo "========================================================"
echo "          ASSIMILIS LOCAL WORKSTATION LAUNCHER          "
echo "========================================================"

# 1. Check Python
PYTHON_CMD=""
if command -v python3 >/dev/null 2>&1; then
    PYTHON_CMD="python3"
elif command -v python >/dev/null 2>&1; then
    PYTHON_CMD="python"
else
    echo "[!] Error: Python 3.10+ is required but not found on your PATH."
    echo "    Please install Python from https://www.python.org/ or via your package manager."
    exit 1
fi

echo "[*] Using Python: $($PYTHON_CMD --version)"

# 2. Local Environment Configuration
export HERMES_WEBUI_HOST="${HERMES_WEBUI_HOST:-127.0.0.1}"
export HERMES_WEBUI_PORT="${HERMES_WEBUI_PORT:-8790}"
export HERMES_WEBUI_STATE_DIR="${HERMES_WEBUI_STATE_DIR:-${SCRIPT_DIR}/data/state}"
export HERMES_WEBUI_BOT_NAME="${HERMES_WEBUI_BOT_NAME:-Assimilis}"
export HERMES_WEBUI_COOKIE_NAME="${HERMES_WEBUI_COOKIE_NAME:-assimilis_session}"
export HERMES_WEBUI_MAX_UPLOAD_MB="${HERMES_WEBUI_MAX_UPLOAD_MB:-50}"

mkdir -p "${HERMES_WEBUI_STATE_DIR}"

# 3. Check for .env in webui
if [[ ! -f "${WEBUI_DIR}/.env" && -f "${WEBUI_DIR}/.env.example" ]]; then
    echo "[*] Creating default local .env file from .env.example..."
    cp "${WEBUI_DIR}/.env.example" "${WEBUI_DIR}/.env"
fi

# 4. Optional virtual environment check
if [[ -d "${WEBUI_DIR}/.venv" ]]; then
    echo "[*] Activating local virtual environment (${WEBUI_DIR}/.venv)..."
    # shellcheck disable=SC1091
    source "${WEBUI_DIR}/.venv/bin/activate"
fi

echo ""
echo "--------------------------------------------------------"
echo "  Starting Assimilis WebUI & Object World..."
echo "  URL: http://${HERMES_WEBUI_HOST}:${HERMES_WEBUI_PORT}/"
echo "  Object World: http://${HERMES_WEBUI_HOST}:${HERMES_WEBUI_PORT}/static/notes.html"
echo "--------------------------------------------------------"
echo "Press Ctrl+C to stop."
echo ""

cd "${WEBUI_DIR}"
exec "$PYTHON_CMD" server.py
