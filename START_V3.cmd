@echo off
cd /d "%~dp0"
if exist .env goto install
echo Paste the full path of the OLD project folder containing package.json and .env.
set /p "OLD=Old folder: "
set "OLD=%OLD:"=%"
if not exist "%OLD%\.env" goto missing
copy /-Y "%OLD%\.env" ".env"
if errorlevel 1 goto failed
:install
call npm ci
if errorlevel 1 goto failed
echo Open http://localhost:3000 in your browser when the server starts.
call npm start
if errorlevel 1 goto failed
pause
exit /b 0
:missing
echo Old .env not found. No database changes made. Check the folder and try again.
pause
exit /b 1
:failed
echo Startup failed. Read the error above. Your old .env was not changed.
pause
exit /b 1
