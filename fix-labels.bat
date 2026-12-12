@echo off
rem ============================================================
rem  STORY No.37 - 修复仓库完整性标签（一次性脚本）
rem
rem  背景：DSH 沙箱最初以低完整性级别在本仓库写入文件，
rem  整个目录树被打上 Low 强制完整性标签。Chromium/Electron
rem  出于安全机制拒绝从 Low 标签的可执行文件启动，导致打包
rem  出的应用双击无反应/闪退。本脚本把仓库树重置为 Medium。
rem ============================================================

net session >nul 2>&1
if %errorLevel% neq 0 (
  echo 需要管理员权限，正在请求...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

echo.
echo 正在重置完整性标签（可能需要一两分钟）...
icacls "%~dp0." /setintegritylevel medium /t /c /q
echo.
echo 完成。现在可以正常运行 release\win-unpacked\STORY No.37.exe 了。
pause
