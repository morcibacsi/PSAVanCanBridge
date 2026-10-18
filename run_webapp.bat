@echo off
rem Builds the NAC web app and serves it on the PC with the test server
rem (webapp\http-sys-websocket-app-server.ps1): the bootloader, the app bundle and
rem the app API answered from webapp\data\api. It listens on every address of the
rem PC and prints the NAC calibration URL for each one. Extra arguments go to the
rem server, e.g. run_webapp.bat -Prefix http://0xc0a80105:80/a/
rem
rem The server needs an elevated window, or a one-time URL reservation made from
rem an elevated PowerShell in webapp\:
rem   .\http-sys-websocket-app-server.ps1 -Action Reserve -Prefix http://+:80/a/
setlocal
cd /d "%~dp0webapp"

if not exist node_modules (
    call npm.cmd ci --no-audit --no-fund || exit /b 1
)
call npm.cmd run build || exit /b 1

net session >nul 2>nul || echo Not elevated: serving works only if the URL reservation above exists.

rem Open the PC page once the listener had time to start.
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://localhost/a/"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File http-sys-websocket-app-server.ps1 %*
exit /b %errorlevel%
