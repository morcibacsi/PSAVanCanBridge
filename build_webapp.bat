@echo off
rem Builds the NAC web app in webapp\ and copies app.js and bootloader.js into
rem data\ (the firmware embeds bootloader.js; app.js goes into the release zip).
rem A PlatformIO build does this itself when webapp\ changed (see
rem scripts\build_webapp_if_changed.py). Commit data\ together with the app change.
rem   build_webapp.bat           build and copy
rem   build_webapp.bat --check   build and only check that data\ is up to date
setlocal
cd /d "%~dp0"

set "PYTHON=python"
where python >nul 2>nul || set "PYTHON=C:\.platformio\penv\Scripts\python.exe"

"%PYTHON%" scripts\update_webapp.py %*
exit /b %errorlevel%
