@echo off
cd /d "%~dp0"
node scripts/start-local.mjs --extract --open
if errorlevel 1 pause
