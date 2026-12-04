@echo off
setlocal EnableExtensions
title EtechStar Shop
cd /d "%~dp0backend"

REM  Usage:  START-WINDOWS.bat        -> shop on http://localhost:5000  (prebuilt website, Python only)
REM          START-WINDOWS.bat dev    -> back end + Vite dev server on http://localhost:5173 (needs Node.js)

set "PY=python"
where python >nul 2>nul
if errorlevel 1 (
  where py >nul 2>nul
  if errorlevel 1 (
    echo.
    echo Python was not found.
    echo Install Python 3.10 or newer from https://www.python.org/downloads/
    echo and tick "Add python.exe to PATH" in the installer, then run this file again.
    echo.
    pause
    exit /b 1
  )
  set "PY=py"
)

if not exist venv\Scripts\python.exe (
  echo Creating the Python environment...
  %PY% -m venv venv
  if errorlevel 1 (
    echo Could not create the virtual environment.
    pause
    exit /b 1
  )
)

venv\Scripts\python.exe -c "import flask, flask_sqlalchemy, flask_jwt_extended, flask_cors, dotenv, pymysql" >nul 2>nul
if errorlevel 1 (
  echo Installing packages - needs internet...
  venv\Scripts\python.exe -m pip install --upgrade pip >nul 2>nul
  venv\Scripts\python.exe -m pip install -r requirements.txt
  if errorlevel 1 (
    echo.
    echo Package installation failed. Read the message above, fix it, and run this file again.
    pause
    exit /b 1
  )
)

if not exist .env copy .env.example .env >nul

set "OPEN_URL=http://localhost:5000"
if /i "%~1"=="dev" (
  set "OPEN_URL=http://localhost:5173"
  where npm >nul 2>nul
  if errorlevel 1 (
    echo.
    echo Node.js was not found. Install the LTS version from https://nodejs.org and run this file again.
    echo.
    pause
    exit /b 1
  )
  echo Starting the back end in a second window...
  start "EtechStar API" /d "%~dp0backend" cmd /k "venv\Scripts\python.exe run.py"
  echo Starting the front end...
  start "EtechStar front end" /d "%~dp0frontend" cmd /k "npm install && npm run dev"
  timeout /t 7 /nobreak >nul
  start "" %OPEN_URL%
  echo.
  echo Development servers are running in separate windows.
  echo Front end: http://localhost:5173
  echo Back end:  http://localhost:5000
  echo Close the API and front-end windows to stop the shop.
  echo.
  pause
  exit /b 0
) else (
  if not exist ..\frontend\dist\index.html (
    echo.
    echo NOTE: the website build was not found in frontend\dist.
    echo Run npm install and npm run build inside the frontend folder, or start this file with the word dev.
    echo.
  )
)

echo.
echo Starting the shop on %OPEN_URL%   ^(close this window or press Ctrl+C to stop the back end^)
echo   Admin:    admin@etechstar.com / admin123
echo   Customer: demo@etechstar.com / Demo@12345
echo.
start "" /b cmd /c "timeout /t 7 /nobreak >nul && start %OPEN_URL%"
venv\Scripts\python.exe run.py
echo.
echo The server stopped. Scroll up to see why.
pause
