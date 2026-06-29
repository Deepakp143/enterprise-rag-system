@echo off
REM ════════════════════════════════════════════════════════════════════
REM  Enterprise RAG System — Windows Setup Script
REM  Run from the enterprise-rag-system\ root directory.
REM  Requires: Python 3.10+, Node.js 18+, npm
REM ════════════════════════════════════════════════════════════════════

echo.
echo ╔══════════════════════════════════════════════════════════╗
echo ║      Enterprise RAG System — Windows Setup              ║
echo ╚══════════════════════════════════════════════════════════╝
echo.

REM ── Check Python ─────────────────────────────────────────────────────
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python not found. Install Python 3.10+ from https://python.org
    pause
    exit /b 1
)
echo [OK] Python found.

REM ── Check Node.js ────────────────────────────────────────────────────
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not found. Install from https://nodejs.org
    pause
    exit /b 1
)
echo [OK] Node.js found.

REM ════════════════════════════════════════════════════════════════════
REM  BACKEND SETUP
REM ════════════════════════════════════════════════════════════════════
echo.
echo [1/4] Setting up Python virtual environment...
cd backend
python -m venv venv
if %errorlevel% neq 0 (
    echo [ERROR] Failed to create virtual environment.
    pause
    exit /b 1
)
echo [OK] Virtual environment created at backend\venv\

echo.
echo [2/4] Installing Python dependencies (this may take a few minutes)...
call venv\Scripts\activate.bat
pip install --upgrade pip --quiet
pip install -r requirements.txt
if %errorlevel% neq 0 (
    echo [ERROR] Failed to install Python dependencies.
    pause
    exit /b 1
)
echo [OK] Python dependencies installed.

echo.
echo [3/4] Creating .env file from template...
if not exist ".env" (
    copy .env.example .env
    echo [OK] .env created. Please edit backend\.env and add your API keys.
) else (
    echo [SKIP] .env already exists.
)

cd ..

REM ════════════════════════════════════════════════════════════════════
REM  FRONTEND SETUP
REM ════════════════════════════════════════════════════════════════════
echo.
echo [4/4] Installing Node.js frontend dependencies...
cd frontend
npm install
if %errorlevel% neq 0 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
)
echo [OK] Frontend dependencies installed.
cd ..

REM ════════════════════════════════════════════════════════════════════
echo.
echo ╔══════════════════════════════════════════════════════════╗
echo ║                  SETUP COMPLETE!                        ║
echo ╚══════════════════════════════════════════════════════════╝
echo.
echo NEXT STEPS:
echo.
echo  1. Edit backend\.env and add your API keys:
echo       GROQ_API_KEY   = your key from https://console.groq.com/keys
echo       GOOGLE_API_KEY = your key from https://aistudio.google.com/app/apikey
echo       JWT_SECRET_KEY = run: python -c "import secrets; print(secrets.token_hex(32))"
echo.
echo  2. Start the backend (in one terminal):
echo       cd backend
echo       venv\Scripts\activate
echo       python -m uvicorn app.main:app --reload --port 8000
echo.
echo  3. Start the frontend (in another terminal):
echo       cd frontend
echo       npm run dev
echo.
echo  4. Open http://localhost:3000 in your browser.
echo       Default login: admin@demo.com / Admin@1234
echo.
echo  API docs available at: http://localhost:8000/docs
echo.
pause
