#!/usr/bin/env bash
# macOS / Linux:  ./start.sh        -> shop on http://localhost:5000 (prebuilt website)
#                 ./start.sh dev    -> back end + Vite dev server on http://localhost:5173 (needs Node.js)
set -e
cd "$(dirname "$0")/backend"

command -v python3 >/dev/null 2>&1 || { echo "Python 3.10+ is required (https://www.python.org/downloads/)"; exit 1; }

if [ ! -x venv/bin/python ]; then
  echo "Creating the Python environment..."
  python3 -m venv venv
fi
if ! venv/bin/python -c "import flask, flask_sqlalchemy, flask_jwt_extended, flask_cors, dotenv, pymysql" >/dev/null 2>&1; then
  echo "Installing packages (needs internet)..."
  venv/bin/python -m pip install --upgrade pip >/dev/null 2>&1 || true
  venv/bin/python -m pip install -r requirements.txt
fi
[ -f .env ] || cp .env.example .env

echo
echo "  Admin:    admin@etechstar.com / admin123"
echo "  Customer: demo@etechstar.com / Demo@12345"
echo

if [ "$1" = "dev" ]; then
  command -v npm >/dev/null 2>&1 || { echo "Node.js is required for dev mode (https://nodejs.org)"; exit 1; }
  venv/bin/python run.py &
  BACKEND_PID=$!
  trap 'kill $BACKEND_PID 2>/dev/null' EXIT
  cd ../frontend
  npm install
  echo "Open http://localhost:5173"
  npm run dev
else
  [ -f ../frontend/dist/index.html ] || echo "NOTE: frontend/dist not found - run 'npm install && npm run build' in frontend/ or use './start.sh dev'."
  echo "Starting the shop on http://localhost:5000  (Ctrl+C to stop)"
  exec venv/bin/python run.py
fi
