@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 海克斯档案
set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
if not exist "node_modules\electron\dist\electron.exe" (
  echo 第一次启动需要准备运行环境，可能要几分钟，请不要关闭这个窗口...
  call npm install
)
if not exist "node_modules\electron\dist\electron.exe" (
  pushd "node_modules\electron" 2>nul && (node install.js & popd)
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo 准备运行环境失败，请检查网络后重新双击本文件。
  pause
  exit /b 1
)
rem 本项目文件夹的权限设置会让 Electron 自带的安全沙箱启动失败，
rem 所以把 Electron 运行文件复制到本机用户目录下，再从那里启动本程序。沙箱保持开启。
set "VER=unknown"
for /f "usebackq delims=" %%v in ("node_modules\electron\dist\version") do set "VER=%%v"
set "RUNTIME=%LOCALAPPDATA%\hextech-aram-assistant\electron-%VER%"
if not exist "%RUNTIME%\electron.exe" (
  echo 正在准备运行文件...
  if exist "%RUNTIME%" rd /s /q "%RUNTIME%"
  mkdir "%RUNTIME%"
  xcopy "node_modules\electron\dist\*" "%RUNTIME%\" /e /i /q /y >nul
)
if not exist "%RUNTIME%\electron.exe" (
  echo.
  echo 准备运行文件失败。
  pause
  exit /b 1
)
start "" "%RUNTIME%\electron.exe" "%~dp0."
