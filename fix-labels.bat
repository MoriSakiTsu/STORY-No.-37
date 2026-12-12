@echo off
rem ============================================================
rem  STORY No.37 - 修复仓库目录的完整性标签（一次性）
rem
rem  背景：DSH 的 workspace-write 沙箱模式给本项目目录打上了
rem  Windows「Low 强制完整性标签」。所有子项都继承该标签，
rem  Chromium/Electron 拒绝从低完整性目录的 exe 启动，表现为
rem  双击无反应、无报错、无日志（崩在第一行代码之前）。
rem
rem  本脚本把整个仓库树的完整性标签重置为 Medium。
rem  修复后，release\win-unpacked\STORY No.37.exe 可以直接双击运行，
rem  之后重新打包的产物也会继承正常标签。
rem
rem  用法：右键本文件 -> 以管理员身份运行
rem ============================================================

chcp 65001 >nul
net session >nul 2>&1
if %errorLevel% neq 0 (
  echo.
  echo 需要管理员权限。请右键本文件，选择「以管理员身份运行」。
  echo.
  pause
  exit /b
)

echo.
echo 正在重置完整性标签（遍历整个仓库，需要一两分钟）...
icacls "%~dp0." /setintegritylevel medium /t /c /q
echo.
echo 完成。现在可以双击 release\win-unpacked\STORY No.37.exe 了。
pause
