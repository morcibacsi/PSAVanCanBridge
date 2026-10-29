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
| Manual gear ratios | One stepper row per gear with a **Learn** button |
| VIN, Wi-Fi | Text fields (VIN upper-cased, password masked) |

Changed rows get a blue edge. Invalid values show their message in red in place of the help text.

## Sections and actions

| Section | Settings | Actions |
|---|---|---|
| Protocol | Source/destination protocol, radio type, parking aid type | |
| Vehicle | VIN, fuel tank capacity, fuel refill tracking | Read VIN from radio |
| Bridge behavior | Comfort-bus options (shown per protocol rules) | |
| Manual gearbox | Show the calculated gear, speed per 1000 rpm (0.1 km/h) for gears 1–6 (ratios shown while the display is on) | Learn per gear |
| Parking distances | Rear corner and rear thresholds (PSA VAN + AEE2001 only) | |
| AEE2010 display | Units, language, ambience, speed sign options (AEE2010 destination only) | |
| Clock | RTC available, send time (AEE2010 destination or AEE2004 source) | Live bridge clock, sync from this device, set manually |
| Wi-Fi | Station SSID and password | |
| NAC app | Current NAC start-up URL, start-up mode (Direct / With loader), address, URL preview (saved radio type NAC only) | Read, write to NAC, install/activate/remove the loader, restore factory page, restart NAC |
| Other settings | Any setting the firmware reports that has no section yet | |
| Device | Firmware version | About (project URL and author; a link on phones and computers, plain text on the NAC), reload, restart, firmware update (phones and computers, not the NAC), backup & restore |

Visibility follows `updateConditionalSections()` in the firmware page. Hidden settings keep their values and are still saved. `SUPPORTED_*_PROTOCOLS`, `MILEAGE_AT_CMB_TRIP_RESET` and `DATETIME` are kept but never edited.

## Saving

- **Save** posts the whole configuration. With validation problems it opens **Review changes** instead.
- **Review changes** lists the problems (tap one to jump to its section) and every change as `old → new`, with Save and Discard (Discard asks first).
- Leaving Setup with unsaved changes asks: Save and leave / Discard and leave / Keep editing.
- **Read VIN** saves pending changes first, then asks the radio and reloads the settings, in the same order as the firmware page. **Restart** and **Read VIN** ask for confirmation.
- **Learn** (Manual gearbox) reads `GET carstate.json` once and copies its `ManualGearRatio` into that gear. The bridge reports it only after the speed per 1000 rpm has been steady for 0.8 s (0 otherwise), so the page asks to drive steadily in that gear and tap again. The learned value stays a draft until saved; non-zero ratios must increase from 1st gear upwards.
- **Backup & restore** shows the settings as JSON (number arrays on one line) for copy and paste. Applying a backup validates types, keeps the firmware's supported-protocol lists and preserves unknown settings. The result stays a draft until saved.

## Bridge commands

The page talks to a *bridge* object: `request(method, path, data, done) → cancel`. `done(error, data)` is called at most once and never after `cancel()`. The page cancels all pending requests when it closes. The method/path pairs are the firmware's own HTTP endpoints, so a WebSocket transport can forward them to the same handlers:

| Operation | Method & path | Data | Reply |
|---|---|---|---|
| Read configuration | `GET config.json` | – | configuration object |
| Save configuration | `POST config` | full configuration | – |
| Read clock/version | `GET time` | – | `year, month, day, hour, minute, second, firmware_version, chip` (e.g. `ESP32-C6`) |
| Set clock | `POST time` | `year, month, day, hour, minute, second` | – |
| Restart | `GET reboot` | – | – |
| Read VIN from radio | `GET getVin` | `{radioType}` (query parameter in HTTP) | – |
| Learn a gear | `GET carstate.json` | – | car state; `ManualGearRatio` is the steady km/h per 1000 rpm ×10, 0 when not steady |
| Firmware update | `POST /api/update` over HTTP (XHR), not WebSocket | raw `.bin` body | text; the bridge restarts after 200 |
| Start NAC app job | `POST nacUrl` | `{action: 'read'\|'set'\|'restore'\|'restart'\|'wizardClear', ip?, mode?, wizard?}` (`mode` for `set`: `'direct'` default or `'loader'`; `wizard: true` on a step-1 `set` records the loader wizard; `wizardClear` forgets it, no job) | – (starts the job and answers at once) |
| NAC app job status | `GET nacUrl` | – | `{state, action, step, steps, error?, result?, apIp, staIp?, wizard?}` (`result.kind` may be `'loader'`; `wizard: {ip}` when a loader setup is in progress) |

The page never retries automatically: reboot, VIN reads and NAC jobs have side effects.

### WebSocket transport

**Firmware update** is the exception: the firmware accepts the image only as a raw HTTP body, so `app/src/setup/firmwareUpdate.js` posts the chosen `.bin` with XMLHttpRequest to `http(s)://<bridge host>/api/update`, the host of the app's WebSocket endpoint. Before uploading it checks the image header: the magic byte (0xE9) and the chip the image was built for (bytes 12-13) against the `chip` the bridge reports in `GET time`, so a wrong file is refused at once with, for example, "This firmware is for ESP32, but this bridge is ESP32-C6." It shows upload progress and reports the bridge's own refusal text. It is disabled with a reason on the NAC (`window.Device` present), in the demo preview and in browsers without XHR or FileReader. The bridge checks the header too; it reads the rest of a refused upload before answering 400, so the browser receives the message instead of a reset connection.

The NAC has no working XHR, so the commands travel over WebSocket. `app/src/setup/socketBridge.js` (`createSocketBridge(endpoint)`, supplied as `platform.bridge`) opens one short-lived socket per command at the app's own endpoint plus `?api=1` (for example `ws://<bridge>/a?api=1`), sends one text message and waits for one reply (15 s timeout), after which the server closes the socket:

```json
{"method": "GET", "path": "getVin", "data": {"radioType": 1}}
{"ok": true, "data": null}
{"ok": false, "error": "Unknown command."}
```

- **ESP32 firmware** (`PSAVanCanBridgeNext`, `src/Platform/Esp/Helpers/WebServer/Endpoints/AppWebSocketEndpoint.cpp`): `/?api=1` marks the session as an API socket; `HandleApiFrame` accepts one JSON text frame up to 16 KiB, looks the command up in `API_COMMANDS` and runs the same code as the HTTP API (`DeviceApi` for configuration, time, VIN and restart after the reply; Dashboard's car state and fuel tracker, see `DASHBOARD_PAGE.md`), replies and closes. Frames on other `/` sockets are still rejected and never reach the diagnostic library. The HTTP `/api/*` endpoints are unchanged.
- **PC test server** (`http-sys-websocket-app-server.ps1`): answers `GET config.json` with `config.json` from `-ApiDirectory` (default `data/api/`) and `GET time` with the PC clock (firmware version "PC test server"). Every other command (including `POST`/`GET nacUrl`) is refused with an explicit read-only error, so Save, clock changes, VIN reads, restart and NAC app jobs fail visibly and the draft stays. Open `http://192.168.100.3/a/` in a PC browser, or load the app on the NAC from the PC, to test Setup reads. `check-server.ps1` covers both reads and the refusals.
- **No-server preview** (`index.html`): `createDemoBridge()` in `app/src/setup/bridge.js` answers every command in memory after a short delay. The status line says **Demo bridge · not connected to a device** while it is in use. Saved values persist only until the app is reloaded.

## NAC app

To make the NAC open this app at start-up, the bridge firmware telecodes the NAC start-up URL (`URL_PSA`, zone 0110) as a scripted diagnostic job and verifies it by reading it back; the page only starts jobs and shows their progress. Files: `app/src/setup/NacApp.jsx` (hook and section view), `app/src/setup/nacUrl.js` (URL builders and IPv4 checks), `app/src/setup/loader.js` (the stored loader text and its version marker), `app/src/setup/nacSettings.js` (the native `System.Settings` store), `nacApp()` in `app/src/setup/model.js` (visibility).

- **Visibility:** shown before Device when the **saved** radio type is NAC. With a saved destination protocol other than AEE2010 the section still shows, with its actions disabled and a line saying why. Unsaved drafts do not count; save (and restart the bridge) first.
- **Read:** opening the section reads once (`POST nacUrl {action: 'read'}`); **Read** reads again. **Current URL** shows *This bridge (ip)*, *Loader · this bridge (ip)*, *Factory page* or *Other* with the URL text, *Unavailable* after a failed read, or *Not read yet*.
- **Start-up mode:** segments **Direct** (default) and **With loader**. Direct writes the tap-to-load start-up URL; With loader stores a loader in the NAC's own settings and writes a short bootstrap to `URL_PSA` so the NAC shows its own loading screen (three pulsing dots on a dark background, CSS-animated) at start-up and retries until the bridge's app arrives (no white screen, no tap). Each attempt is retried 2 s after it fails: the socket fails or closes, the bootloader throws, or no message arrives within 10 s. The NAC browser has no timeout of its own, and a socket left half-open (the bridge reset or the Wi-Fi dropped after connecting) never closes; loader v2 had no timeout and could keep the dots up until the NAC restarted. The row names the **currently installed** mode (from the last read) and, after the first read, the segment defaults to it — so opening the section tells you what is active. The mode is switchable whenever the section is allowed; writing in the other mode changes it, and **Restore factory page** is always available, so the user can change the working mode at any time.
- **Address:** segments **Bridge Wi-Fi** (`apIp` from the status, default 192.168.100.1), **Home network** (`staIp`, only when the bridge reports one; give the bridge a fixed address in the router) and **Custom** (text field with inline IPv4 validation). Both modes write a page for this address. On the NAC, the address is preselected (as **Custom**) to the host the app was loaded from (`boot.endpoint`), which is necessarily an address the NAC reaches the bridge at — the same one step 1 wrote.
- **Preview:** the exact URL the firmware writes for the chosen mode, in monospace, with its size (the hex host always has eight digits). Direct is 99/100 bytes:
  `data:text/html,<body onclick=new(WebSocket)('ws://0x<hex IPv4>').onmessage=function(e){eval(e.data)}>`. The loader bootstrap is 76/100 bytes:
  `data:text/html,<body onload=H='0x<hex IPv4>';eval(System.Settings.Value('L'))>`. The factory value is `file:///usr/share/brw/local/index.html`.
- **Tap to load (Direct):** the page connects on every tap, not on load. Connected Apps first shows an empty page; a tap loads the app, and a tap while the NAC's Wi-Fi is not up yet only fails quietly, so the next tap tries again (no restart needed). Retrying on its own does not fit in the 100-byte zone. The bootloader clears `document.body.onclick` on its first run, so taps in the app never reconnect. The firmware's builder must produce this text byte for byte (no trailing `/`; the client still requests `/`).
- **With loader — three guided steps** (only the next step's button is enabled; **Restart NAC** stays in the section and each step says when a restart is needed):
  1. **Connect** writes the Direct URL (`POST nacUrl {action: 'set', ip, wizard: true}`) so the app opens on the NAC after a restart. The `wizard: true` makes the bridge remember the setup (and its address) so the NAC resumes it (see *Resume* below). The step says to restart the NAC, open Connected Apps and tap the blank screen once; it shows *done* once the page runs on the NAC (the native bridges are present).
  2. **Install loader** stores the loader in the native `System.Settings` key `L`, waits for the save to settle and reads it back to verify. It is enabled only when the page runs on the NAC (disabled elsewhere with *Open this page on the NAC to continue*). The stored text carries a version marker (`/* NACL v<n> */`), so the step shows *Installed (v n)*, *Outdated* (with **Update loader**) or offers **Install loader**; when installed it also offers **Remove**.
  3. **Activate** writes the loader bootstrap (`POST nacUrl {action: 'set', ip, mode: 'loader'}`, which also clears the wizard hint); after a restart the section shows *Loader active*. When the app runs on the NAC after that restart it reads the stored loader again and shows *Verified after restart*, or (save durability caveat) notes that the stored loader is missing and offers to install it again.
- **Resume on the NAC (hands-off):** the bridge keeps the wizard hint `{ip}` in RAM, so it survives the step-1 NAC restart (the bridge keeps running). On start-up the app queries `GET nacUrl` once on the NAC; if a hint is set it opens this section in *With loader* mode with that address and **completes the setup by itself**: it installs the loader into `System.Settings`, verifies it by reading it back, then activates it (`POST nacUrl {action: 'set', ip, mode: 'loader'}`), one step at a time with progress shown. It never activates unless the install verified. When done it shows a completion panel — *The loader is installed and active* — with **Restart NAC** (runs the restart job) and **Later** (returns to Home). Activating already cleared the wizard hint, so neither choice re-resumes on the next boot. If a step fails it stops and falls back to the manual step list (the user can retry Install/Activate), and **Not now** (`POST nacUrl {action: 'wizardClear'}`) abandons the resume at any point. Both the install and the activate are reversible (**Remove**, **Restore factory page**). The hint clears when the loader is activated, on a plain Direct write or Restore, or on dismiss. If the **bridge** is rebooted mid-setup the RAM hint is lost and the app simply opens Home — nothing is lost, since the real state (app on the NAC, loader installed, current URL) is always read live; the user reopens the section and continues (step 1 shows *done*, the address is still preselected). The PC/phone does not auto-refresh when the NAC finishes (no idle polling); **Read** re-reads the live mode on demand.
- **Start-up auto-update:** so the user never has to hunt for **Update loader**, the app checks the stored loader once at start-up on the NAC (a cheap native `System.Settings` read in `app/src/App.jsx`, no telecode). If it is an older version of ours it rewrites it to the current one in place and shows a dismissible notice (*NAC loader updated to v n — takes effect after the next restart*). It never touches a missing (not set up) or foreign value, and it skips this when a wizard resume is in progress (which installs the current loader itself), so the two never write `L` at once. The new loader applies on the next NAC restart; `URL_PSA` is unchanged (the bootstrap just re-`eval`s `L`).
- **The blank tap (Direct):** the Direct start-up page is 99 of its 100 bytes, so it cannot carry an auto-retry or a visible label — the NAC shows a blank page until the first tap. The wizard turns this into a single tap: it happens once (after step 1's restart) and never again once the loader is active. The step-1 note and the Restart confirmation spell this out, and the Direct mode caption notes it too.
- **Write to NAC** (Direct, `POST nacUrl {action: 'set', ip}`) and **Restore factory page** (`{action: 'restore'}`, in both modes) confirm in the page first, naming the address (or the factory URL) and asking to keep the ignition on. Install, Update, Activate and Remove confirm the same way.
- **Native `System.Settings` calls:** installing, verifying and removing the loader are the only native calls here. They run only on the NAC and only on an explicit tap (Install/Update, its read-back verification, and Remove). See `webapp/AGENTS.md` and `NAC_DEVELOPMENT_NOTES.md`.
- **Progress:** while a job runs the section shows *Step N of M* with a bar, the status line and the section summary show the step, and back is disabled. Failure shows the firmware's error (for example *Another NAC job is running.*, *The destination protocol must be AEE2010.*, *A diagnostic client is connected.*).
- **Restart NAC** is always shown next to Write and Restore (disabled only while a job runs or the section is not allowed). It confirms first: the NAC screen turns off and restarts in about a minute; if this page runs on the NAC it closes (`{action: 'restart'}`, result `{restartRequested: true}`).
- **After set/restore:** *Written and verified. The NAC uses the new page after a restart: tap Restart NAC.*

**Polling exception:** this is the only polling in Setup. After a `POST nacUrl` is accepted the page sends `GET nacUrl` once per second (each after the previous reply) while `state` is `running`, and stops on `done`/`failed`, after three failed status reads in a row, and on unmount. `POST nacUrl` is never retried. The demo bridge simulates the jobs (one step per status read; needs a saved NAC radio and AEE2010 destination). The PC test server refuses both `nacUrl` commands as read-only.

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

`npm.cmd test` covers loading and saving through the WebSocket bridge against a fake firmware (one `?api=1` socket per command), the bridge's error, timeout and cancel handling, visibility rules, list/sidebar switching on resize, switches/segments/picker/steppers, inline validation, review/discard, the leave guard, backup round-trips, clock/VIN/restart actions, the NAC app section (visibility from saved settings, automatic read, address choice and preview, confirmations, polling and its end, success/failure/restart paths, no polling after the app closes), the URL builder and the tap-to-load start-up page (no socket before a tap, a failed tap followed by a working one, no reconnect from taps in the app), the scroller rail and the model rules. On the NAC, check that a tap on the empty start-up page loads the app (also after tapping before Wi-Fi was up), tap-only use at all three sizes, keyboard dismissal after editing the VIN, Wi-Fi and manual time fields, and that the rail reaches the last row of every section.
