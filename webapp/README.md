# NAC Preact app

**Setup** on Home opens the bridge settings editor: one responsive layout for the NAC, phones and desktop browsers (list → detail on narrow screens, sidebar on wide ones). It sends the firmware's GET/POST commands over WebSocket to wherever the app was loaded from: the ESP32 bridge answers all of them, the PC server answers only the reads (`GET config.json` from `data/api/config.json`, `GET time` from the PC clock) for testing, and the no-server `index.html` preview uses a clearly labelled in-memory demo bridge. See [Setup layout, controls and bridge commands](SETUP_PAGE.md).

**Dashboard** adapts the firmware dashboard with metrics, trips, doors/parking, lights, alerts and fuel history. It reads the bridge's live car state and fuel history over the same WebSocket API as Setup (Live every 2 s by default, or Refresh), and can delete the fuel history after a confirmation. The PC server answers the reads from `data/api/`; the no-server preview shows labelled synthetic sample data. See [Dashboard implementation and requests](DASHBOARD_PAGE.md).

**Telecoding** loads an ECU definition through a local PC JSON file picker, reads zones from the ECU through the bridge's diagnostic WebSocket (`/ws` on the host the app was opened from by default), edits them field by field and writes edited zones back after confirmation. The definition catalogue is deferred. Try [demo-ecu.json](app/fixtures/demo-ecu.json); see [Telecoding behavior and file format](TELECODING_PAGE.md).

Home, Telecoding, Dashboard, Setup, Multimedia, Car status, Reload app and Diagnostics are Preact components written in JSX with familiar React imports. The calibration page receives an ES5 bootloader over WebSocket, then downloads one bundled app over WebSocket. All device traffic uses WebSocket, including reports; no XHR or external HTTP assets are needed.

Read [NAC development notes](NAC_DEVELOPMENT_NOTES.md) for browser generations, app viewport sizes, virtual keyboard behavior, firmware differences and vehicle themes before starting device experiments.

The [WebPortal JavaScript API reference](https://github.com/Stellantis/stellantis.github.io/tree/master/_webportal-nac-reference) indexes native methods, events and WebPortal messages. Check each entry's signature, firmware support and remarks before implementing a device feature.

## Run

From the repository root, `run_webapp.bat` builds the app and starts the listener, then opens `http://localhost/a/`. Manually: run `npm.cmd ci` and `npm.cmd run build`, then start the listener in an elevated PowerShell window from this directory:

```powershell
.\http-sys-websocket-app-server.ps1
```

It listens on every address of the PC and prints the NAC calibration URL for each one. Open `http://localhost/a/` on the PC. Follow [device setup](PORT80_HEX_APP.md) for telecoding the calibration URL. **Reload app → Load latest app** fetches the current bundle and returns to Home. Bootloader edits require a fresh browser-page start.

The bootloader derives the bundle/report endpoint from the startup WebSocket, including its scheme, host, port and path; it contains no hardcoded server address. The PC test page uses its own address for that socket. For a different NAC server address, update the calibration URL and listener prefix together. Preserve the direct-eval message handler described in the device setup guide.

## Develop

Open the root [index.html](index.html) directly in a PC browser to validate the full app without the PowerShell server. It loads the checked-in bundle and starts at Home, with Dashboard, Multimedia, Setup and Telecoding tiles and **Reload app** in the top bar; Car status and Diagnostics open from the top of the **Reload app** page. The Home status line reads PC preview and the Car status and Diagnostics headers identify PC PREVIEW. Native APIs are not mocked: Car status shows Not exposed in ordinary PC browsers. Diagnostics displays collected output but reports are not uploaded or marked saved. Reload app refreshes the local HTML page after a rebuild. Use browser device emulation to check 800 × 363, 1280 × 582 and 1280 × 620. This preview checks UI behavior; it does not validate NAC native APIs or WebSocket transport.

Open `carstate.html` directly from disk to display only Car status from `app/dist/app.js`, with no bootloader, Home navigation or mock APIs. It needs no PowerShell server. Tap Refresh status to read native APIs when they are available in the browser context; an ordinary PC browser shows Not exposed. This local testing entry loads the adjacent bundle using a script tag; NAC calibration continues to load through WebSocket. Rebuild the bundle after source changes and reload the HTML page.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
```

`npm.cmd run watch` rebuilds on source edits. The build compiles JSX to Preact `h()` and uses Babel loose mode (never spread Sets, strings or NodeLists) and Preact core hooks instead of `preact/compat` (`app/src/react.js`) to stay below the size limit. After a successful build, use Reload app; the listener reads the bundle from disk without restarting. Keep `app/dist/app.js` committed alongside source. The build checks for one ES5 script below the 256 KiB resource limit, which the server enforces too (raised from 128 KiB when Multimedia was added; reports keep their 128 KiB limit).

The app is in `app/src/App.jsx`, with pages under `app/src/pages/`. Navigation is component state. Styles are embedded. `app/src/platform.js` handles reports; `app/src/diagnostics.js` collects diagnostics.

The app follows the NAC ambience like the factory start page: it reads the brand and ambience with `Device.GetCarBrand()` and `Device.GetHMITheme()` and recolours its accent (buttons, selections, switches, highlights) to match, switching live when the driver changes the ambience. Without a NAC it stays blue; open `index.html?ambience=ac-0` (brand `ap`, `ac`, `ds`, `op` or `vx` and an ambience id) to preview one on PC. Fonts are not themed.

The layout adapts to the NAC app viewports (800 × 363, 1280 × 582 and 1280 × 620) through percentage-width inline-block columns and wrapping controls. Every page is built from the shared UI kit in `app/src/components/ui.jsx` (`Frame`, `Nav`, `Row`, `Switch`, `Choice`, `Stepper`, ...), so pages share one look and little markup is duplicated. The target screen supports taps, not swipe scrolling: content scrolls natively with a tall up/down tap rail when it overflows, and long option lists open a full-view option picker. Rail steps overlap so controls remain reachable. Navigation stays visible; no draggable scrollbars or swipe gestures are required. Home uses the Setup frame: a top bar with **Reload app**, and the four tools as large tiles (icon, title and one-line summary) that fill the screen as a 2 × 2 grid, or one column on phones. Car status and Diagnostics are listed on the Reload app page instead of Home. Reload app uses the same frame: back (disabled while loading), the reload action and its status in the top bar, and the source and failure behavior listed below. Setup uses 44-pixel controls, a section sidebar on screens at least 900 px wide and a section list on narrower ones. Field definitions and state are shared, with no device-specific layout copies or flex/grid layouts. Verify every control and result using taps alone on NAC.

## Loading and reports

**Multimedia** shows what is playing from the native Media or Radio API: track, artist, album, folder, source, state and track position, or band, frequency, preset, station name, radio text and RDS/TA/PTY. It reads when opened, on **Refresh**, and every 3 s only while **Live** is on. See [Multimedia page](MULTIMEDIA_PAGE.md).

**Car status** is a read-only native API example. Tap **Refresh status** to read fuel/battery percentages, fuel/battery range, mileage, VIN and the preferred display distance unit. Readings remain on the device; there is no polling or report upload. Missing APIs show **Not exposed**, exceptions show **Read failed**, and values outside their expected contract show **Invalid response**. Zero is displayed only when returned as a valid reading. Range and mileage remain labelled km even when the preferred display unit is miles.

VIN uses `Car.GetVINCode()` and must be a 17-character string. Its reference lists the `Geoloc` privacy category; availability can depend on the device/privacy context. The VIN stays on the device with the other status readings.

The implementation is in `app/src/carStatus.js` and `app/src/pages/CarStatusPage.jsx`. Contracts come from the corresponding `Car.GetFuelLevel`, `Car.GetBatteryLevel`, `Car.GetFuelAutonomy`, `Car.GetBatteryAutonomy`, `Car.GetMileage`, `Car.GetVINCode` and `Device.GetDistanceUnit` entries in the local API reference. Battery APIs are documented for Wave 4; range APIs were introduced in `40.03.51.50`, fuel level in `30.04.48.50`, and mileage/VIN/distance unit in `5.14.11.30`. Availability and applicability must be checked on the actual vehicle; the page does not infer hardware capabilities from a zero reading.

The server serves the fixed `app/dist/app.js` build output without a resource manifest. Startup receives executable `bootloader.js`. A short-lived socket to `?resource=app-bundle&transfer=chunks-v1` receives `{ok, id, type, transfer: "chunks-v1", totalBytes, offset, bundleId}`, followed by complete ASCII text messages of at most 8 KiB containing the `{ok, id, type, content}` JSON envelope. Other resource identifiers are rejected. Without the transfer parameter the server retains its legacy single-message response, which the new loader also accepts. The loader shows percentage and received/total bytes, joins and validates the envelope, evaluates the bundle and calls `NacApplication.mount(container, boot)`, returning cleanup. It renders off-document before disposing the active app. Ordinary transfer/evaluation/mount failures preserve the app and offer retry; arbitrary script side effects cannot be rolled back. The 15-second inactivity timeout resets on each valid chunk; failures show the stage, byte count and close code/reason when available. Firmware and PC servers use the same chunk protocol.

Resumable app transfer: metadata includes `bundleId` (a fingerprint of the exact envelope) and `offset`. After a connection failure or 15 seconds without data, the loader keeps complete chunks and automatically reconnects with the received-byte offset and bundle ID. The server confirms the same version and sends the remaining bytes, or returns offset zero for a changed app. Five reconnects without new progress enable Retry, which retains the partial download. Reconnect delays are 1, 2, 4, 8 and 8 seconds. Closing the page drops progress. Explicit server failures (1011), invalid data and script/mount failures stop without automatic retries. See [the serving contract](../docs/WEBSOCKET-APP.md) for details.

Diagnostics includes Inspect, Device info, Send bridges, Capabilities and Export JS. Device info invokes only `GetCarBrand`, `GetHardwareRelease` and `GetSoftwareRelease`. Export JS collects accessible bridge/helper function source without executing it or reading factory files, saving `navigation-wrappers.txt` through the server allowlist.

Reports use `?report=1` with `{kind, text, files}`. **Saved on PC** appears only after a valid server ACK. **Retry report** resends the captured snapshot. Leaving Diagnostics cancels pending requests. A lost ACK followed by retry can create duplicates. Reports default to `browser-evidence/live-reports/`; check `latest.txt` and `REPORT SAVED` in the log.

## Checks

`npm.cmd test` checks navigation, native-call restrictions, report ACKs/retries, cleanup, reload failures/recovery and startup retry. Tests simulate missing Promise/Map/Set/Symbol/rAF support and forbid XHR/fetch, except the firmware update upload. `check-server.ps1` checks actual HTTP.sys/WebSocket transfers, resource rejection and synthetic report saving without changing URL reservations.

NAC checks remain necessary: startup, Home/back navigation, layout, diagnostics, saved reports, reload and failure/timeout recovery. ES5 parsing and PC tests cannot establish Qt5WebKit compatibility.
