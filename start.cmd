@echo off
setlocal
cd /d "%~dp0"
if "%PORT%"=="" set PORT=8810
echo Starting AuvFun web at http://127.0.0.1:%PORT%
node server\index.js
