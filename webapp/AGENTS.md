# Repository Guidelines

## Structure and development

This folder of the firmware repository contains the Preact NAC app and its ES5 WebSocket bootloader. The firmware embeds the built app from `../data/app.js` and `../data/bootloader.js`; `python scripts/update_webapp.py` (from the repository root) builds the app and updates both, and `--check` fails when they are out of date. Commit them together with the app sources.

- `bootloader.js`: loads one app bundle and owns app replacement and reload recovery.
- `app/src/`: JSX pages (`pages/`), the shared UI kit (`components/ui.jsx`, `components/Scroller.jsx`), text helpers (`format.js`), embedded CSS and report transport.
- `app/dist/app.js`: ES5 build served through `app-bundle` (build output, not tracked; the firmware's copy is `../data/app.js`).
- `carstate.html`: local testing entry that loads the bundle directly and renders only Car status, without mocks.
- `index.html`: local full-app PC preview with no server requirement or native mocks.
- `http-sys-websocket-app-server.ps1`: Windows HTTP.sys listener and report saving.
- `README.md` and `PORT80_HEX_APP.md`: development and device setup.
- `NAC_DEVELOPMENT_NOTES.md`: self-contained system reference and device experiment guidance.
- `SETUP_PAGE.md`: responsive Setup layout, controls, save flow and the bridge command contract (firmware GET/POST paths).
- `DASHBOARD_PAGE.md`: Dashboard behavior, ES5 bitfield decoding and its bridge reads/delete.
- `TELECODING_PAGE.md`: definition/byte editor, built-in definitions (`build_telecoding_builtin.bat`), JSON picker and the bridge diagnostic WebSocket (read, unlock, write).
- `MULTIMEDIA_PAGE.md`: now-playing page over the native Media and Radio getters, read and Live rules.
- `data/api/`: mock firmware API replies for the PC test server. The firmware's former pages that Setup, Dashboard and Telecoding were ported from (`data/index.html`, `data/dashboard.html`, `data/telecoding.html`) were removed in firmware commit 6280e8f; read them with `git show 6280e8f^:data/<page>`.
- WebPortal v1 native API documentation: [_webportal-nac-reference](https://github.com/Stellantis/stellantis.github.io/tree/master/_webportal-nac-reference); start with its `README.md` domain index.

Read `app/AGENTS.md` before editing the app. Install dependencies with `npm.cmd ci`; run `npm.cmd run build` after JSX edits. `npm.cmd run watch` rebuilds without a development server. Keep `../data/app.js` in sync with source through `scripts/update_webapp.py`; the firmware build itself needs no Node or package installation.

Setup is a responsive settings editor that talks to a bridge object (`request(method, path, data, done) -> cancel`) using the firmware's own GET/POST paths. On the NAC (app loaded through the bootloader) it uses `app/src/setup/socketBridge.js`: one short-lived WebSocket per command at `<app endpoint>?api=1`, request `{method, path, data}`, reply `{ok, data}` or `{ok: false, error}`. Dashboard uses the same bridge for `GET carstate.json` and `GET/DELETE fuel_tracker.json`; Setup's **NAC app** section uses `POST nacUrl` (start a firmware job that telecodes the NAC start-up URL) and `GET nacUrl` (job status). The ESP32 firmware answers it on `/` (`AppWebSocketEndpoint`, command table `API_COMMANDS`; `/a/` is only the PC test server's prefix); the PC server answers only the reads (`config.json`, `carstate.json` and `fuel_tracker.json` from `-ApiDirectory`, default `data/api/`, and `time` from the PC clock) and refuses everything else. The no-server `index.html` preview uses the in-memory demo bridge in `app/src/setup/bridge.js`; keep the **Demo bridge** status label visible while that bridge is used. Do not add polling, proxy IIS requests or automatic retries of side-effecting commands (reboot, VIN read, `POST nacUrl`). The one Setup polling exception is `GET nacUrl` once per second while a NAC app job runs, stopped on done/failed and on unmount (see `SETUP_PAGE.md`). The schema/sample is adapted under `app/src/setup/`, not fetched from `data/` at runtime. Preserve draft types, hidden/unknown values and protocol visibility rules; keep passwords out of logs and stored browser state.

Run the server from this directory in an elevated PowerShell window (or `run_webapp.bat` from the repository root, which builds first):

```powershell
.\http-sys-websocket-app-server.ps1
```

The default prefix `http://+:80/a/` listens on every address of the PC; at startup the server prints each IPv4 address with the NAC calibration URL for it, and the PC page `http://localhost/a/`. No address is fixed: telecode the URL of the address the NAC can reach. A `-Prefix` with a hexadecimal host (`http://0x<8 hex digits>:80/a/`) serves only that address and also registers its dotted alias for PC browsers. `-Action Reserve` and `-Action RemoveReservation` operate on the explicit prefix and require elevation; reserving `http://+:80/a/` once allows non-elevated serving. Reports default to `browser-evidence/live-reports/` inside this repository.

## Compatibility and transport

Target `Qt5WebKit.so.5.5.0`. Use strict-mode ES5, `var`, semicolons, single quotes and four-space indentation in the bootloader. App source may use JSX and modern syntax because it is compiled; emitted code and dependencies must parse as ES5. Modern capability probes must stay inside strings and be parsed without execution.

Read `NAC_DEVELOPMENT_NOTES.md` when changing layout, text input or device-facing behavior. Check the documented app viewports (800 × 363, 1280 × 582, 1280 × 620), account for virtual keyboard event interruptions and firmware-dependent input behavior, and distinguish documentation-based expectations from device observations.

XHR does not work on NAC. Every browser network request must use WebSocket. The one exception is the firmware update in Setup (`app/src/setup/firmwareUpdate.js`): from a phone or computer that opened the bridge's page it posts the image to `POST /api/update` with XMLHttpRequest, since the firmware takes it only as a raw HTTP body. It is disabled on the NAC (`window.Device` present), which can neither pick files nor use XHR. `app/check-bundle.cjs` allows only that module's two `XMLHttpRequest` uses. Do not add other fetch/XHR, CDNs, external scripts/styles/fonts/images, dynamic imports, HTTP code splitting or HMR. Embed CSS/assets in the bundle. Development-PC package installation is separate from device traffic.

The user-authorized local testing exception is `carstate.html`, which uses a relative script tag for the adjacent bundle and calls `NacApplication.mountCarStatus(container)`. It needs no server or WebSocket and does not change the NAC calibration loading path.

The root `index.html` is also a local testing entry: it calls `NacApplication.mountPreview(container)` to render the full app without a server. Its transport adapter displays an explicit error instead of uploading reports, and reload refreshes the HTML page. Do not fake save acknowledgements or native readings. These script-tag exceptions do not apply to NAC calibration.

Preserve the exact calibration URL in `PORT80_HEX_APP.md`. Startup receives executable `bootloader.js`; the loader retrieves a JSON `app-bundle` envelope through a short-lived socket. The app exposes `NacApplication.mount(container, boot)` returning cleanup. Render synchronously into the detached container before replacing the app. Pages are Preact components; use component state for these Home/back flows and keep the bootloader focused on bundle loading and replacement.

Derive the endpoint from the startup WebSocket's `url`; do not hardcode a fallback host in the loader. Direct eval in the regular startup message handler preserves the socket receiver as `this`. Keep that invocation contract and test custom hosts, ports, paths and secure WebSocket URLs. The documented calibration URL remains the default setup.

The server serves only the fixed `app/dist/app.js` build output for `?resource=app-bundle`; no resource manifest is needed. Keep the exact resource identifier check, link rejection and payload limits. Requests must never select filesystem paths.

Use block/inline-block CSS, simple scoped selectors, wrapping text and touch-friendly buttons. Avoid flexbox, grid, CSS variables and modern selectors. PC tests do not prove NAC compatibility.

The target touchscreen supports taps but not swipe scrolling. Design for SD first and keep one layout for all sizes. Every page uses the shared `Frame` from `app/src/components/ui.jsx` (top bar with back, title, status and actions; content in a `Scroller`). Pages with sections (Setup, Dashboard, Telecoding) use list → detail below 900 px and a sidebar above, rows with label/help left and control right, switches, segmented buttons for short option sets, a full-view picker for long ones and steppers for numbers. Dashboard reuses that frame with big-number tiles, meters, state chips and rows. The `Scroller` scrolls natively and shows a tall up/down tap rail whenever content overflows. Do not add gesture-only scrolling, draggable scrollbars or hidden unreachable controls. Verify all content is reachable with taps at 800 × 363, including final items, and check phone and desktop widths for every page. Every HTML page that hosts the app for ordinary browsers (`index.html`, `carstate.html`, the PC server's smoke page and the firmware's `wsloader.html`) needs `<meta name="viewport" content="width=device-width, initial-scale=1">`; without it phones lay the app out at about 980 px and get the sidebar layout with tiny text. The NAC calibration page is unaffected.

## Validation

Run `npm.cmd test` for build, ES5/artifact checks and simulated DOM/WebSocket tests. Run `powershell -NoProfile -ExecutionPolicy Bypass -File check-server.ps1` for actual local HTTP.sys transfers and synthetic report saving. This changes no URL reservations; its local prefix may require elevation. Parse changed PowerShell scripts and run `git diff --check`.

Manually verify startup, navigation, report ACKs, reload success, failures, timeouts, retry and cleanup on NAC. Successful reload returns to Home; ordinary transfer/evaluation/mount failures preserve the current app. Do not claim rollback of arbitrary script side effects. Verify **Saved on PC**, server `REPORT SAVED` and `latest.txt`.

## Safety and conventions

The loader executes JavaScript over unencrypted WebSocket; use a trusted local network. Preserve resource/export allowlists, report limits, timeouts and cleanup. The listener is serial, so sockets must close after each transfer. PowerShell uses PascalCase parameters and Verb-Noun functions.

Native diagnostics may enumerate bridges and inspect wrapper sources. Diagnostics invokes only `GetCarBrand`, `GetHardwareRelease`, `GetSoftwareRelease`. The user-authorized Car status example additionally invokes `Car.GetFuelLevel`, `Car.GetBatteryLevel`, `Car.GetFuelAutonomy`, `Car.GetBatteryAutonomy`, `Car.GetMileage`, `Car.GetVINCode` and `Device.GetDistanceUnit`, only on manual refresh; these readings stay on the device. The user-authorized Multimedia page invokes only the read-only getters `Media.GetMediaState`, `Media.GetTypeName`, `Media.GetTrackName`, `Media.GetArtistName`, `Media.GetAlbumName`, `Media.GetFolderName`, `Media.GetCurrentTrack`, `Media.GetTotalTracks`, `Radio.GetBand`, `Radio.GetFrequency`, `Radio.GetPreset`, `Radio.PSName`, `Radio.Text`, `Radio.RDS`, `Radio.TA` and `Radio.PTY`: when the page opens, on Refresh, and every 3 s while Live is on (on by default, the user can switch it off). It never calls `Media.Audio.configure` or subscribes to events, and its readings stay on the device. The user-authorized ambience theming (`app/src/theme.js`) invokes only the read-only getters `Device.GetCarBrand` and `Device.GetHMITheme` while mounting and on `HMI.Settings` `themeSet`, the only event it listens to (removed on cleanup); the theme only recolours the app and is never uploaded. The user-authorized NAC loader install (`app/src/setup/nacSettings.js`, used by Setup's **NAC app** section) invokes only `System.Settings.SetValue`, `System.Settings.Value`, `System.Settings.Save` and `System.Settings.Remove`, on the `System.Settings` bridge, only for the key `L` (the loader in `app/src/setup/loader.js`). It runs only on the NAC and stores nothing elsewhere; the loader text and its version are never uploaded. The writes (SetValue/Save/Remove) happen only on an explicit tap in the With-loader flow — Install/Update (write, settle, read back to verify) and Remove — and during the hands-off wizard resume. The reads (Value) also run without a tap: the section's automatic read on opening, the wizard resume, and a one-time read at app start-up (`app/src/App.jsx`) that, when the stored loader is an older version of ours, rewrites it to the current one (never a missing or foreign value). That start-up auto-update is the only unprompted write. Do not add further native calls without explicit scope and documentation. Export JS saves accessible wrappers without factory-file XHR attempts. Display report text as text, not HTML. Review reports/exported sources before committing; reports are ignored by Git.

Before implementing a native feature, read its entry in the [WebPortal API reference](https://github.com/Stellantis/stellantis.github.io/tree/master/_webportal-nac-reference) for signatures, supported generations, firmware versions, privacy requirements and side effects. Check actual bridge availability and handle exceptions; reference examples may contain errors and are not production code. `GetHardwareRelease` has no entry in the supplied reference. Preserve the native-call restrictions above until a task explicitly expands the scope.

Use concise imperative commit subjects. PRs should describe behavior, setup assumptions and validation, with screenshots for UI changes. Separate PC results from device-verified facts.
