@echo off
setlocal
cd /d "%~dp0"
if "%PORT%"=="" set PORT=8810

rem 前端没构建过就先构建一次（源码在 web/，产物落 public/）
if not exist "public\index.html" (
  echo First run: installing deps and building frontend...
  call npm install --no-audit --no-fund || exit /b 1
  call npm run build || exit /b 1
)

echo Starting AuvFun web at http://127.0.0.1:%PORT%
node server\index.js
