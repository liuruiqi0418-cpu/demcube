@echo off
cd /d "%~dp0"
node scripts/start-height-change.mjs --open
if errorlevel 1 pause
