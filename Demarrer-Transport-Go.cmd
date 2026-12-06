@echo off
setlocal
cd /d "%~dp0"
".tools\node-v22.23.3-win-x64\node.exe" scripts\serve-local.cjs
pause