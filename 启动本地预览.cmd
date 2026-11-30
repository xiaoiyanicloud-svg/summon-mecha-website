@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

rem 双击本文件即可启动本地预览（默认 8788 端口）
rem 需要 Node 18+；若 node 不在 PATH 里，把下面这一行改成你的 node.exe 全路径

set PORT=8788
set "NODE_EXE=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
)

echo.
echo   SUMMON MECHA 本地预览
echo   地址：http://localhost:%PORT%/
echo   关闭本窗口即停止服务
echo.

"%NODE_EXE%" server\index.js

if errorlevel 1 (
  echo.
  echo   启动失败。请确认已安装 Node 18+，或本机 8788 端口被占用。
  pause
)
endlocal
