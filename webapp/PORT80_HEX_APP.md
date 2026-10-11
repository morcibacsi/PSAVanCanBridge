# Port-80 loader with hexadecimal host

The user confirmed this configuration successfully displays the custom application on NAC. It uses a hexadecimal host (`0xc0a86403`, also `192.168.100.3`), port 80 and an ES5 BODY load handler. The earlier decimal host connects on the NAC but Windows HTTP.sys rejected a PC WebSocket request carrying that HTTP Host.

## Start the matching listener

In the existing administrator PowerShell window, stop the old server with Ctrl+C. Run:

```powershell
http-sys-websocket-app-server.ps1 -Prefix http://0xc0a86403:80/a/
```

An administrator can start this listener directly. The listener also registers `http://192.168.100.3:80/a/` because PC browsers normalize the hexadecimal address in their Host header; the console prints `PC ALIAS`. To allow the same Windows account to start it without elevation later, run the helper's `-Action Reserve` from an elevated window for each explicit prefix: hexadecimal and dotted. These reservations remain separate; neither is automatically deleted.

## Calibration URL

Use the following exactly 100-byte ASCII value without padding or percent-encoding:

```text
data:text/html,<body onload=new(WebSocket)('ws://0xc0a86403/a').onmessage=function(e){eval(e.data)}>
```

The BODY handler starts the connection when the page finishes loading. The server now sends `bootloader.js`, then closes the connection normally. The bootloader loads configuration and page modules through subsequent short-lived sockets. See [the framework guide](FRAMEWORK.md) for navigation, adding pages, protocol details, and validation. The original `websocket-app.js` remains available through the server's explicit `-AppScript` parameter. A PC test established that `/a` reaches the listener registered at `/a/`.

The user reports that returning to Connected Apps retains the existing page, so reopening the menu alone does not reliably fetch updated code. **Reload app** creates a fresh WebSocket and fetches the currently selected startup script: `bootloader.js` by default, or the explicitly selected legacy app. Edit framework files and tap Reload app; calibration and server restarts are unnecessary. The first load of a version containing the button still requires a fresh browser-page start (the user's current method is restarting the unit).

Reload preserves the existing page while connecting. Connection failures and a 15-second timeout display a retry message; a JavaScript update failure restores the previous app controls. Local simulated-browser checks passed fresh-code loading, connection error, timeout, failed-update restoration and early disconnect. The PC must remain at `192.168.100.3` and the server must be running.

The framework home page opens **Diagnostics**, which preserves the existing controls. The HTML layout uses inline-block layout for the older browser. Labels are shortened: **Inspect**, **Device info**, **Send bridges**, **Export JS** and **Capabilities** correspond to the longer action names below. Framework reload clears page caches and returns to Home after successful startup. Tap **Reload app** to fetch edits; the server does not need restarting.

## Save native bridge reports on the PC

Tap **Send all bridges to PC** to save all listed objects' enumerable member names, browser details and the three device-info getters. Individual inspection and device-info actions also upload their results. No other native methods are called.

Look for **Saved on PC** on NAC and `REPORT SAVED` in PowerShell. Read `..\browser-evidence\live-reports\latest.txt`; timestamped TXT and JSON copies are retained alongside it. The server accepts reports through the same route using `?report=1`, so calibration does not change. A lost acknowledgement can be retried and may produce a duplicate snapshot. Uploads are snapshots rather than a continuous connection.

**Export factory JavaScript to PC** attempts to read the factory page and its bundled script and captures the live `Navigation` function sources. Successful text files appear in a timestamped `*-sources` directory inside `live-reports`; the console prints its path. If local-file access is blocked, `latest.txt` records the failure and available wrapper source is still exported. Exported scripts are saved for inspection without execution.

**Send browser capabilities to PC** collects API availability and four small syntax-parser checks through the existing reporting endpoint. It is a feature inventory, not a vulnerability test.

Stop the listener with Ctrl+C. Restore the factory startup URL through diagnostics when desired. Remove any intentionally created reservation with the same elevated account and explicit matching `-Prefix` using `-Action RemoveReservation`.
