@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在从 ..\design-hex-archive 复制最新设计稿到程序里...
node scripts\sync-design.mjs
echo.
echo 复制完成后，重新打开程序即可看到新设计。
pause
