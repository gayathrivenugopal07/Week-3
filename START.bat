@echo off
cd /d "%~dp0"
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>=24 || (a===22 && b>=12) ? 0 : 1)"
if errorlevel 1 (
 echo Install Node.js 24 LTS from https://nodejs.org/ and reopen START.bat
 pause
 exit /b 1
)
echo Starting temporary demo. First run needs internet and may take several minutes.
if not exist node_modules\.ready (
 call npm ci --include=dev
 if errorlevel 1 goto failed
 echo ready>node_modules\.ready
)
set PORT=3000
set DAYMARK_OPEN=1
call npm run demo
:failed
pause
