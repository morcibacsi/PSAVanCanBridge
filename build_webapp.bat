@echo off
rem Builds the NAC web app in webapp\ and copies app.js and bootloader.js into
rem data\, which the firmware embeds. Commit data\ together with the app change.
rem   build_webapp.bat           build and copy
rem   build_webapp.bat --check   build and only check that data\ is up to date
setlocal
cd /d "%~dp0"

set "PYTHON=python"
where python >nul 2>nul || set "PYTHON=C:\.platformio\penv\Scripts\python.exe"

"%PYTHON%" scripts\update_webapp.py %*
exit /b %errorlevel%
