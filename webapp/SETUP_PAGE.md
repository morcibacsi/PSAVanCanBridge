# Bridge setup page

**Setup** on Home opens the bridge settings editor, rebuilt from the firmware's `data/index.html`. One responsive layout serves the NAC (800 × 363, 1280 × 582, 1280 × 620), phones and desktop browsers. There are no per-device copies of the UI.

## Layout

- **Narrow screens** (under 900 px wide: NAC SD, phones) use a list → detail pattern. The section list shows a one-line summary per section and a badge with the number of unsaved changes (or `!` when a value needs fixing). From 600 px it is a two-column grid, so all sections fit on the NAC SD screen without scrolling.
- **Wide screens** (NAC HD/WHD, tablets, desktop) show the section list as a sidebar next to the open section. From 1200 px (NAC HD/WHD at 1280 px) the shared frame in `setup/styles.js` uses a taller top bar, a 64 × 56 back button, 24 px titles and larger section entries (20 px titles, 15 px summaries) for every page; seven entries still fit the sidebar at 1280 × 582 without the tap rail.
- **Top bar:** back, title, and a status line (demo/connection state, progress, last result). When there are unsaved edits it shows **N unsaved** (or **N to fix**) and **Save**.
- **Scrolling:** content areas scroll natively (mouse wheel, touch, keyboard). When a view overflows, a tall ▲/▼ tap rail appears on the right for the NAC, which has no swipe scrolling. Paging keeps one row of overlap. Every view starts at the top.

## Controls

Each setting is a row: label and help text on the left, control on the right. On phones under 560 px, wide controls move below the label.

| Value | Control |
|---|---|
| On/off | Switch; tapping anywhere on the row toggles it |
| 2–4 short options | Segmented buttons |
| Longer option lists (radio type, language, ambience) | Button that opens a full-view picker with every option as a tap target |
| Numbers | − / + stepper with a small text field, so the NAC keyboard is rarely needed |
| Parking distance arrays | One stepper row per threshold |
| VIN, Wi-Fi | Text fields (VIN upper-cased, password masked) |

Changed rows get a blue edge. Invalid values show their message in red in place of the help text.

## Sections and actions

| Section | Settings | Actions |
|---|---|---|
| Protocol | Source/destination protocol, radio type, parking aid type | |
| Vehicle | VIN, fuel tank capacity, fuel refill tracking | Read VIN from radio |
| Bridge behavior | Comfort-bus options (shown per protocol rules) | |
| Parking distances | Rear corner and rear thresholds (PSA VAN + AEE2001 only) | |
| AEE2010 display | Units, language, ambience, speed sign options (AEE2010 destination only) | |
| Clock | RTC available, send time (AEE2010 destination or AEE2004 source) | Live bridge clock, sync from this device, set manually |
| Wi-Fi | Station SSID and password | |
| Other settings | Any setting the firmware reports that has no section yet | |
| Device | Firmware version | Reload, restart, firmware update (not yet available), backup & restore |

Visibility follows `updateConditionalSections()` in the firmware page. Hidden settings keep their values and are still saved. `SUPPORTED_*_PROTOCOLS`, `MILEAGE_AT_CMB_TRIP_RESET` and `DATETIME` are kept but never edited.

## Saving

- **Save** posts the whole configuration. With validation problems it opens **Review changes** instead.
- **Review changes** lists the problems (tap one to jump to its section) and every change as `old → new`, with Save and Discard (Discard asks first).
- Leaving Setup with unsaved changes asks: Save and leave / Discard and leave / Keep editing.
- **Read VIN** saves pending changes first, then asks the radio and reloads the settings, in the same order as the firmware page. **Restart** and **Read VIN** ask for confirmation.
- **Backup & restore** shows the settings as JSON (number arrays on one line) for copy and paste. Applying a backup validates types, keeps the firmware's supported-protocol lists and preserves unknown settings. The result stays a draft until saved.

## Bridge commands

The page talks to a *bridge* object: `request(method, path, data, done) → cancel`. `done(error, data)` is called at most once and never after `cancel()`. The page cancels all pending requests when it closes. The method/path pairs are the firmware's own HTTP endpoints, so a WebSocket transport can forward them to the same handlers:

| Operation | Method & path | Data | Reply |
|---|---|---|---|
| Read configuration | `GET config.json` | – | configuration object |
| Save configuration | `POST config` | full configuration | – |
| Read clock/version | `GET time` | – | `year, month, day, hour, minute, second, firmware_version` |
| Set clock | `POST time` | `year, month, day, hour, minute, second` | – |
| Restart | `GET reboot` | – | – |
| Read VIN from radio | `GET getVin` | `{radioType}` (query parameter in HTTP) | – |
| Firmware update | `POST /api/update` | raw binary | not wired yet |

The page never retries automatically: reboot and VIN reads have side effects.

### WebSocket transport

The NAC has no working XHR, so the commands travel over WebSocket. `app/src/setup/socketBridge.js` (`createSocketBridge(endpoint)`, supplied as `platform.bridge`) opens one short-lived socket per command at the app's own endpoint plus `?api=1` (for example `ws://<bridge>/a?api=1`), sends one text message and waits for one reply (15 s timeout), after which the server closes the socket:

```json
{"method": "GET", "path": "getVin", "data": {"radioType": 1}}
{"ok": true, "data": null}
{"ok": false, "error": "Unknown command."}
```

- **ESP32 firmware** (`PSAVanCanBridgeNext`, `src/Platform/Esp/Helpers/WebServer/Endpoints/AppWebSocketEndpoint.cpp`): `/a?api=1` marks the session as an API socket; `HandleApiFrame` accepts one JSON text frame up to 16 KiB, looks the command up in `API_COMMANDS` and runs the same code as the HTTP API (`DeviceApi` for configuration, time, VIN and restart after the reply; Dashboard's car state and fuel tracker, see `DASHBOARD_PAGE.md`), replies and closes. Frames on other `/a` sockets are still rejected and never reach the diagnostic library. The HTTP `/api/*` endpoints are unchanged.
- **PC test server** (`http-sys-websocket-app-server.ps1`): answers `GET config.json` with `config.json` from `-ApiDirectory` (default `data/api/`) and `GET time` with the PC clock (firmware version "PC test server"). Every other command is refused with an explicit read-only error, so Save, clock changes, VIN reads and restart fail visibly and the draft stays. Open `http://192.168.100.3/a/` in a PC browser, or load the app on the NAC from the PC, to test Setup reads. `check-server.ps1` covers both reads and the refusals.
- **No-server preview** (`index.html`): `createDemoBridge()` in `app/src/setup/bridge.js` answers every command in memory after a short delay. The status line says **Demo bridge · not connected to a device** while it is in use. Saved values persist only until the app is reloaded.

The original page polls the clock every second. This page reads the clock when the settings load and after setting it, then advances the displayed time locally while Clock is open.

## Files

- `app/src/pages/SetupPage.jsx`: layout, rows, overlays (picker, review, confirm, leave, backup) and bridge calls.
- `app/src/setup/model.js`: sections and visibility, validation (per path), change tracking, display text and backup import.
- `app/src/setup/schema.json`: sections, index-valued option lists, labels (`"Label"` or `["Label", "help"]`), ranges, units and the sample configuration.
- `app/src/setup/bridge.js`: bridge contract and demo bridge.
- `app/src/setup/socketBridge.js`: WebSocket bridge (`<endpoint>?api=1`), unit-tested in `app/bridge.test.mjs`.
- `app/src/setup/styles.js`: the shared frame, row, control and Scroller CSS (block/inline-block/table layout only), used by every page.
- `app/src/components/ui.jsx`: the shared components (`Frame`, `Nav`, `Row`, `Switch`, `Choice`, `Options`, `Stepper`, `Buttons`, ...) that Setup and the other pages are built from.
- `app/src/components/Scroller.jsx`: native scrolling plus the tap rail.

## Checks

`npm.cmd test` covers loading and saving through the WebSocket bridge against a fake firmware (one `?api=1` socket per command), the bridge's error, timeout and cancel handling, visibility rules, list/sidebar switching on resize, switches/segments/picker/steppers, inline validation, review/discard, the leave guard, backup round-trips, clock/VIN/restart actions, the scroller rail and the model rules. On the NAC, check tap-only use at all three sizes, keyboard dismissal after editing the VIN, Wi-Fi and manual time fields, and that the rail reaches the last row of every section.
