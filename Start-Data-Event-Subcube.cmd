@echo off
cd /d "%~dp0"
node scripts/start-local.mjs --data-events --open
if errorlevel 1 pause
