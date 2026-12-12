@echo off
rem ============================================================
rem  STORY No.37 - 可选清理：修复仓库目录的完整性标签
rem
rem  背景：DSH 的 workspace-write 沙箱模式会给项目目录打上
rem  Windows「Low 强制完整性标签」。Chromium/Electron 拒绝从
rem  该标签下的可执行文件启动（表现为双击无反应、无报错）。
rem
rem  正常情况下不需要运行本脚本：构建产物已经输出到仓库外
rem  （..\STORY-No.37-App\），不继承该标签。
rem  只有当你需要在仓库目录内直接运行 exe 时才需要清理。
rem
rem  用法：右键本文件 -> 以管理员身份运行
rem ============================================================

chcp 65001 >nul
net session >nul 2>&1
if %errorLevel% neq 0 (
  echo.
  echo 需要管理员权限。
  echo 请右键本文件，选择「以管理员身份运行」。
  echo.
  pause
  exit /b
)

echo.
echo 正在重置完整性标签（遍历整个仓库，需要一两分钟）...
icacls "%~dp0." /setintegritylevel medium /t /c /q
echo.
echo 完成。
pause
