# Bridge dashboard

Open **Dashboard** on Home. This Preact adaptation of `data/dashboard.html` reads the bridge's live car state and fuel history through the same WebSocket API as Setup (see **Bridge requests**). It never invokes native APIs or uploads readings. In the no-server `index.html` preview the demo bridge answers with invented values (`app/src/dashboard/sample.js`, not vehicle telemetry), and the status keeps a **SAMPLE** tag.

## Layout and navigation

Dashboard uses the same frame as Setup (`SETUP_PAGE.md`): a top bar with back, title and status, a section list, and a `Scroller` with an up/down tap rail whenever content overflows. It owns the whole screen, without the app header. `components/useWide.js` measures the page width for both pages.

- **Under 900 px** (NAC SD, phones): the section list comes first. It is a two-column grid from 600 px, so all seven sections fit on 800 × 363. Each entry shows a one-line summary and a badge for warnings (amber) or critical states (red), so the list doubles as an at-a-glance view. Back returns from a section to the list, then to Home.
- **900 px and wider** (NAC HD/WHD, desktop): the list becomes a sidebar and Overview opens by default. Back returns to Home.

The bar has **Live on/off** and **Refresh**. Live is on by default; the user can switch it off, and reopening the page turns it on again. The status line shows the time of the last car-state read, `Live every 2 s` while Live is on, and read or delete errors. Before the first reply every value is Unavailable. Returning to Home resets the page, stops Live and cancels pending requests.

## Views

- **Overview:** ignition, direction, display and cruise pills; speed, engine speed (meter) and gearbox as large tiles; fuel level (meter and remaining range), outside temperature and odometer.
- **Engine:** coolant and oil temperature tiles with a coloured meter and the source temperature band, oil level, and service distance (negative is shown as overdue). Engine temperatures are unavailable with ignition off.
- **Trips & cruise:** both trip computers as tiles (distance, average speed, consumption), then range/consumption rows and cruise function, status and set speed.
- **Doors & parking:** a top-view car drawn with CSS blocks, where open doors, bonnet, boot, rear window and fuel flap turn amber and move outwards, plus proximity bars per parking zone. Labelled chips beside it give the exact text, so the drawing is decorative (`aria-hidden`). Inactive parking is distinct from missing data.
- **Lights:** a summary of lamps that are on, then chips for the exterior and warning lamps showing On, On (flashing), Off or Unavailable. Color supplements the text. This static snapshot does not animate flashing lights.
- **Alerts:** mapped alerts from all three history fields as rows with a severity edge, including warnings above bit 53. Missing or invalid history is explicitly Unavailable rather than No active alerts.
- **Fuel tracker:** the last refill as a before/after tank bar with added percentage, odometer and time, then the latest checkpoint. **Delete** asks for confirmation in the page, then deletes the stored history once and reads it again. It is disabled while there is no history.

Values keep the model's text: units, `Unavailable` and states come from `model.js` unchanged, and every value element has `data-testid="dashboard-<key>"`. Styles live in `app/src/dashboard/styles.js` (`db-` classes on top of the Setup `st-` frame) and use block, inline-block and table layout only. Dashboard is separate from **Car status**, which retains its existing manual native-API reads.

## Data conversion

`app/src/dashboard/metadata.json` contains bitfield definitions and display labels adapted once from the firmware page. The build does not execute the source HTML or extract it again. `model.js` formats the supplied raw snapshot and `sample.js` contains synthetic examples for the demo bridge and tests. `DashboardPage.jsx` owns navigation, rendering and the bridge requests. `ALERT_DISPLAY` entries are compact `[label, severity]` pairs to keep the bundle small. All assets/styles are embedded in the ES5 bundle.

Conversions preserve the source scales: speed and cruise set speed ×0.01, RPM ×0.125, odometer ×0.1, outside temperature ×0.5 −40, engine temperatures −40, consumption ×0.1, maintenance distance ×20 and CMB consumption ×80. Source sentinels are unavailable, as are missing, invalid and negative numeric readings; zero remains valid where appropriate. Engine temperatures are unavailable with ignition off. Temperature band labels retain the source thresholds, with simple colors instead of gradients. Unknown gearbox encodings do not concatenate undefined text. A manual gearbox shows **Manual**, followed by the engaged gear (R, 1–9) when the BSI reports one. Manual (sequential) mode shows gears as **M1**, **M2**… like the cluster, and P, R, N, D without the M. In D the engaged gear follows without a space (**D1**, **D2**…). The sport programme adds **S** and the snow programme a snowflake **❄** (U+2744), as on PSA clusters. A gear the bridge calculates for a manual gearbox (Setup → Manual gearbox) is reported as an automatic gearbox in manual mode, so it shows as M1–M6 (or **R**), and **-** while none is engaged (AEE2010 code 11).

The 64-bit decoder uses decimal long division, without BigInt or conversion of a whole decimal string to Number. The firmware's `CarStateJson` writes values above 2^53 as unsigned decimal **strings**, as required. Numeric integers above 2^53−1 are rejected because their original low bits cannot be recovered after JSON number parsing. Malformed, overflowing and missing bitfields are unavailable. Parking decoding retains the source's explicit byte-aligned offsets and sparse zone-to-bar mappings.

## Bridge requests

The page sends commands through the app bridge (`app/src/setup/socketBridge.js`): one short-lived WebSocket per command at `<app endpoint>?api=1`, request `{method, path, data}`, reply `{ok, data}` or `{ok: false, error}`. See `SETUP_PAGE.md` for the transport.

| Command | Purpose | When | Reply data |
|---|---|---|---|
| `GET carstate.json` | Vehicle snapshot (same JSON as HTTP `/api/carstate.json`) | Page open, Refresh, every 2 s while Live is on | car state object |
| `GET fuel_tracker.json` | Persisted checkpoint/refill history | Page open, Refresh, after Delete | history object, or `null` when none is stored (HTTP 404) |
| `DELETE fuel_tracker.json` | Delete the persisted history | Delete, after the in-page confirmation | `{deleted: true}`, or `false` when there was nothing to delete |

Only one request of each kind runs at a time; a Live tick is skipped while the previous car-state read is still pending. Nothing is retried automatically. The original page polled every second over HTTP; this page polls every 2 s while Live is on (the default), because each read opens a socket.

- **ESP32 firmware**: `AppWebSocketEndpoint` (`src/Platform/Esp/Helpers/WebServer/Endpoints/AppWebSocketEndpoint.cpp`) answers the three commands from `CarStateJson::Create` and `FuelRefillTracker::GetPersistedData`/`DeletePersistedData`, alongside the Setup commands in `API_COMMANDS`.
- **PC test server**: answers both reads from `carstate.json` and `fuel_tracker.json` in `-ApiDirectory` (default `data/api/`); a missing `fuel_tracker.json` is answered as no history. Delete is refused as read-only.
- **No-server preview**: the demo bridge answers from `sample.js`; Delete clears the in-memory sample until the app is reloaded.

Do not copy the source fetch, AbortController, BigInt, SVG sprite references, browser dialogs or modern CSS into the NAC app.

## Validation

`npm.cmd test` checks reads, Live, Delete with its confirmation, read errors and missing data against a fake firmware (one closed `?api=1` socket per command, no native calls), list/detail and sidebar navigation, summaries and badges, unit conversions, sentinels and high-bit accuracy. The build checks the complete artifact as ES5 and enforces the 256 KiB bundle limit. Check all three documented viewports on PC and verify tap targets, tap-rail access to the last item of every section and rendering on the actual NAC separately.
