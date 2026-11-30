# 启动（PowerShell）
# 用法： pwsh -File .\start.ps1            （默认 127.0.0.1:8810）
#        $env:PORT=9000; .\start.ps1       （换端口）
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
if (-not $env:PORT) { $env:PORT = "8810" }

# 前端没构建过就先构建一次（源码在 web/，产物落 public/）
if (-not (Test-Path "public\index.html")) {
  Write-Host "首次启动：安装依赖并构建前端…" -ForegroundColor Yellow
  npm install --no-audit --no-fund
  npm run build
}

Write-Host "AuvFun 网页版: http://127.0.0.1:$env:PORT" -ForegroundColor Cyan
node server\index.js
