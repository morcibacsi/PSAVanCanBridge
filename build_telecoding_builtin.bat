@echo off
rem Builds the built-in Telecoding definitions of the NAC web app from ECU definition
rem JSON files (zones and fields are listed in scripts\build_telecoding_builtin.py).
rem Run build_webapp.bat afterwards and commit the app sources with data\.
rem   build_telecoding_builtin.bat              use BASE_DIR from the script
rem   build_telecoding_builtin.bat <json dir>   use another definition directory
setlocal
cd /d "%~dp0"

set "PYTHON=python"
where python >nul 2>nul || set "PYTHON=C:\.platformio\penv\Scripts\python.exe"

"%PYTHON%" scripts\build_telecoding_builtin.py %*
exit /b %errorlevel%
