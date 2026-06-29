#!/usr/bin/env bash
# ════════════════════════════════════════════════════════════════════
#  Enterprise RAG System — Linux/macOS Setup Script
#  Run from the enterprise-rag-system/ root directory:
#    chmod +x setup.sh && ./setup.sh
#  Requires: Python 3.10+, Node.js 18+, npm
# ════════════════════════════════════════════════════════════════════

set -e  # Exit on any error

print_banner() {
  echo ""
  echo "╔══════════════════════════════════════════════════════════╗"
  echo "║      Enterprise RAG System — Linux/macOS Setup          ║"
  echo "╚══════════════════════════════════════════════════════════╝"
  echo ""
}

check_dependency() {
  if ! command -v "$1" &>/dev/null; then
    echo "[ERROR] '$1' not found. Please install it and try again."
    exit 1
  fi
  echo "[OK] $1 found."
}

print_banner

# ── Check dependencies ────────────────────────────────────────────────
check_dependency python3
check_dependency node
check_dependency npm

# ════════════════════════════════════════════════════════════════════
#  BACKEND SETUP
# ════════════════════════════════════════════════════════════════════
echo ""
echo "[1/4] Setting up Python virtual environment..."
cd backend
python3 -m venv venv
echo "[OK] Virtual environment created at backend/venv/"

echo ""
echo "[2/4] Installing Python dependencies (this may take a few minutes)..."
source venv/bin/activate
pip install --upgrade pip --quiet
pip install -r requirements.txt
echo "[OK] Python dependencies installed."

echo ""
echo "[3/4] Creating .env file from template..."
if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "[OK] .env created. Edit backend/.env and add your API keys."
else
  echo "[SKIP] .env already exists."
fi

deactivate
cd ..

# ════════════════════════════════════════════════════════════════════
#  FRONTEND SETUP
# ════════════════════════════════════════════════════════════════════
echo ""
echo "[4/4] Installing Node.js frontend dependencies..."
cd frontend
npm install
echo "[OK] Frontend dependencies installed."
cd ..

# ════════════════════════════════════════════════════════════════════
echo ""
echo "╔══════════════════════════════════════════════════════════╗"
echo "║                  SETUP COMPLETE!                        ║"
echo "╚══════════════════════════════════════════════════════════╝"
echo ""
echo "NEXT STEPS:"
echo ""
echo "  1. Edit backend/.env and add your API keys:"
echo "       GROQ_API_KEY   = from https://console.groq.com/keys"
echo "       GOOGLE_API_KEY = from https://aistudio.google.com/app/apikey"
echo "       JWT_SECRET_KEY = run: python3 -c \"import secrets; print(secrets.token_hex(32))\""
echo ""
echo "  2. Start the backend (terminal 1):"
echo "       cd backend && source venv/bin/activate"
echo "       uvicorn app.main:app --reload --port 8000"
echo ""
echo "  3. Start the frontend (terminal 2):"
echo "       cd frontend && npm run dev"
echo ""
echo "  4. Open http://localhost:3000"
echo "       Default login: admin@demo.com / Admin@1234"
echo ""
echo "  API docs: http://localhost:8000/docs"
echo ""
