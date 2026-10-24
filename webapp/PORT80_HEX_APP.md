# Port-80 loader with hexadecimal host

The hexadecimal host (confirmed with `0xc0a86403`, that is `192.168.100.3`) and calibration loader work on NAC. Verify the Home, Car status, Reload app and Diagnostics pages on the device after changes.

## Start the listener

Connect the PC to a network the NAC can reach. From this directory, run in an administrator PowerShell window (or `run_webapp.bat` from the repository root):

```powershell
.\http-sys-websocket-app-server.ps1
```

The default prefix `http://+:80/a/` answers on every address of the PC. The console prints `PC ADDRESS` with the calibration URL for each IPv4 address, and `PC PAGE http://localhost/a/` for a PC smoke check. To serve one address only, pass its hexadecimal host, for example `-Prefix http://0xc0a86403:80/a/`; the listener then also registers the dotted `http://192.168.100.3:80/a/` because PC browsers normalize the hexadecimal address, and prints `PC ALIAS`. Setup and Dashboard in that app read `config.json`, `carstate.json` and `fuel_tracker.json` from `data/api/` (change with `-ApiDirectory`) and the PC clock; the PC server refuses saving, fuel-history deletion and other device commands. `/a` also reaches the `/a/` listener.

For non-elevated serving, an administrator can reserve the prefix once with `-Action Reserve -Prefix http://+:80/a/` (or separately for a hexadecimal prefix and its dotted alias). `-Action RemoveReservation` removes only its explicit prefix. Stop the listener with Ctrl+C.

## Calibration URL

Telecode the value the server prints for the PC address the NAC reaches, without padding or percent-encoding. It is always 100 ASCII bytes on port 80 with `/a`; for `192.168.100.3`:

```text
data:text/html,<body onload=new(WebSocket)('ws://0xc0a86403/a').onmessage=function(e){eval(e.data)}>
```

This PC value loads on page start, so a NAC that opens Connected Apps before its Wi-Fi is up stays on a white page until restarted. The bridge firmware's URL (see [SETUP_PAGE.md](SETUP_PAGE.md#nac-app)) connects on every tap instead; that form needs the root path and would be 101 bytes with `/a`. The bootloader clears the tap handler, so it works with both.

The initial socket receives `bootloader.js` and closes. The bootloader fetches one Preact ES5 bundle through another short-lived WebSocket. The app uses no XHR or external browser assets.

The bootloader takes its endpoint from the startup WebSocket's `url`, so its code contains no fixed host, port or path. The direct `eval(e.data)` inside the regular `function(e)` handler preserves that socket as `this`; keep this handler structure. Bundle reloads and report uploads reuse the same endpoint. The calibration URL above remains unchanged for the documented PC address. For another server, change the startup WebSocket address and matching listener prefix together; respect the device's calibration URL length limit.

Returning to Connected Apps retains the current page. Bootloader edits require a fresh browser-page start, which can be achieved by restarting the unit. **Reload app → Load latest app** downloads the rebuilt app bundle without recalibration or server restart.

Reload renders the replacement before removing the current app, returning to Home on success. The loader requests `?resource=app-bundle&transfer=chunks-v1`: a metadata message gives the total size, followed by complete ASCII text chunks of at most 8 KiB. A progress bar and received/total byte count show the transfer; the 15-second inactivity timeout resets on each valid chunk. After reconnects without progress are exhausted, or on validation/script/mount failures, the current app is preserved with **Retry reload**. Failure details include the stage, received bytes and close code/reason when available. Keep the PC at the configured address with the server running; firmware-hosted apps use the same protocol from the ESP. Legacy single-message responses are also accepted, without intermediate progress.

Resumable app transfer: metadata includes `bundleId` (a fingerprint of the exact envelope) and `offset`. After a connection failure or 15 seconds without data, the loader keeps complete chunks and automatically reconnects with the received-byte offset and bundle ID. The server confirms the same version and sends the remaining bytes, or returns offset zero for a changed app. Five reconnects without new progress enable Retry, which retains the partial download. Reconnect delays are 1, 2, 4, 8 and 8 seconds. Closing the page drops progress. Explicit server failures (1011), invalid data and script/mount failures stop without automatic retries. See [the serving contract](../docs/WEBSOCKET-APP.md) for details.

## Diagnostics

For a read-only API example, open **Reload app → Car status** and tap **Refresh status**. It displays fuel/battery level and range, mileage, VIN and display distance unit when their APIs are exposed. These readings remain on the device and are not included in PC reports. Missing, failed or invalid readings are labelled explicitly. Range and mileage are always shown in km, as specified by their API contracts.

**Reload app → Diagnostics** opens Diagnostics. The back button returns to Reload app and cancels pending page reports. Actions:

- **Inspect** enumerates the selected bridge; selecting another bridge also inspects it.
- **Device info** reads only `GetCarBrand`, `GetHardwareRelease`, `GetSoftwareRelease`.
- **Send bridges** saves all member inventories, browser details and those getters.
- **Capabilities** saves API availability and syntax-parser checks without executing probes.
- **Export JS** saves accessible bridge/helper wrapper sources without execution. Factory files are unavailable and no XHR reads are attempted.

Each action sends a snapshot through `?report=1`. Look for **Saved on PC** and server `REPORT SAVED`. Read `browser-evidence\live-reports\latest.txt` inside this repository; timestamped TXT/JSON copies remain alongside it. Wrapper text appears in a timestamped `*-sources` directory as `navigation-wrappers.txt`.

**Retry report** resends the captured payload. A lost acknowledgement followed by retry can produce duplicates. Use a trusted local network and review device reports before sharing.

See [the app guide](README.md) for development and PC checks. Verify startup, navigation, layout, reports and reload recovery on NAC.
