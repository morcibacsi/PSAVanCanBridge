# Bridge dashboard

Open **Dashboard** on Home. This Preact adaptation of `data/dashboard.html` reads the bridge's live car state and fuel history through the same WebSocket API as Setup (see **Bridge requests**). It never invokes native APIs or uploads readings. In the no-server `index.html` preview the demo bridge answers with invented values (`app/src/dashboard/sample.js`, not vehicle telemetry), and the status keeps a **SAMPLE** tag.

## Layout and navigation

Dashboard uses the same frame as Setup (`SETUP_PAGE.md`): a top bar with back, title and status, a section list, and a `Scroller` with an up/down tap rail whenever content overflows. It owns the whole screen, without the app header. `components/useWide.js` measures the page width for both pages.

- **Under 900 px** (NAC SD, phones): the section list comes first. It is a two-column grid from 600 px, so all five sections fit on 800 × 363. Each entry shows a one-line summary and a badge for warnings (amber) or critical states (red), so the list doubles as an at-a-glance view. Back returns from a section to the list, then to Home.
- **900 px and wider** (NAC HD/WHD, desktop): the list becomes a sidebar and Drive opens by default. Back returns to Home. The views keep their SD layout; a `db-hd` class on the view enlarges type, rows, the car drawing (`zoom`) and lamp tiles to fill the taller content area.

The bar has the **Live** switch (the same `LiveSwitch` as Multimedia: a dot that is green while Live is on) and the icon **Refresh** (`RefreshButton`, also shared with Multimedia). Live is on by default; the user can switch it off, and reopening the page turns it on again. The status line shows the time of the last car-state read, `Live every 2 s` while Live is on, and read or delete errors. Before the first reply every value is Unavailable. Returning to Home resets the page, stops Live and cancels pending requests.

## Views

Drive and Car fit one 800 × 363 screen without the tap rail, so they have no description line.

- **Drive:** a hero row with speed and the gear in a box beside it, engine speed (meter) and instant consumption with the fuel used (`ConsumptionForCMB`, mm³) in small text under it. A manual gearbox moves **Manual** to the box label and shows only the engaged gear; longer gear texts (D5 S) use a smaller font. Then a cruise strip with the status, selected function (Off, Cruise control, Speed limiter, ACC) and set speed. The status decodes the 3-bit `ETAT_FONCT_LVV_RVV` (same in VAN 4FC, AEE2004 1A8 and AEE2010 228, per PSA-RE): 0 Standby, 1 Active, 2 Active, or Limiting with the speed limiter selected (the function is acting on the speed; on the car cruise control reports it while holding the set speed, which PSA-RE does not describe), 3 Over set speed, 4 Over set speed (pedal), 5 Reserved, 6 Not available (function cannot be activated) and 7 Fault. The strip's edge is green while active or limiting, amber over the set speed and red on a fault and two columns of rows: fuel, coolant, oil temperature and oil level with coloured meters (temperatures add the source band), and remaining range, outside temperature, odometer and service distance (negative is shown as **Service overdue**). Engine temperatures and the gear are unavailable with ignition off.
- **Trips:** remaining and total range rows, then both trip computers as tiles (distance, average speed, consumption).
- **Car:** a top-view car drawn with CSS blocks. Open doors, bonnet, boot, rear window and fuel flap turn amber and move outwards; headlamps light while daytime, low, high beam or position lights are on, the corner indicators follow the turn and hazard lights, and the tail lamps the position lights. Parking zones sit above and below the car; corner bars widen outwards like an arc, lit bars start next to the car, and inactive parking is distinct from missing data. A visually hidden list carries the openings and zones as text, so the drawing is `aria-hidden`. Beside it, the nine exterior lamps are tiles with a symbol and label, lit in the ambience colour (amber/red for amber/red lamps); only warning lamps that are on get a tile, otherwise the page says none is on (or that the data is unavailable). Lamp symbols (`dashboard/lamps.js`) are a few absolutely placed boxes, rings and border triangles coloured with `currentColor`, so no icon font or image is bundled; warning lamps without their own symbol share a warning triangle. The exact On, On (flashing), Off or Unavailable text is in a hidden span per tile. This static snapshot does not animate flashing lights.
- **Alerts:** mapped alerts from all three history fields as rows with a severity edge, including warnings above bit 53. Missing or invalid history is explicitly Unavailable rather than No active alerts.
- **Fuel tracker:** the last refill as a before/after tank bar with added percentage, odometer and time, then the latest checkpoint. **Delete** asks for confirmation in the page, then deletes the stored history once and reads it again. It is disabled while there is no history.

Values keep the model's text: units, `Unavailable` and states come from `model.js` unchanged, and every value element has `data-testid="dashboard-<key>"`. Styles live in `app/src/dashboard/styles.js` (`db-` classes on top of the Setup `st-` frame) and use block, inline-block and table layout only. Dashboard is separate from **Car status**, which retains its existing manual native-API reads.

## Data conversion

`app/src/dashboard/metadata.json` contains bitfield definitions and display labels adapted once from the firmware page. The build does not execute the source HTML or extract it again. `model.js` formats the supplied raw snapshot and `sample.js` contains synthetic examples for the demo bridge and tests. `DashboardPage.jsx` owns navigation, rendering and the bridge requests. `ALERT_DISPLAY` entries are compact `[label, severity]` pairs to keep the bundle small. All assets/styles are embedded in the ES5 bundle.

Conversions preserve the source scales: speed and cruise set speed ×0.01, RPM ×0.125, odometer ×0.1, outside temperature ×0.5 −40, engine temperatures −40, consumption ×0.1, maintenance distance ×20 and CMB consumption ×80. Source sentinels are unavailable, as are missing, invalid and negative numeric readings; zero remains valid where appropriate. Engine temperatures are unavailable with ignition off. Temperature band labels retain the source thresholds, with simple colors instead of gradients. Unknown gearbox encodings do not concatenate undefined text. A manual gearbox shows **Manual**, followed by the engaged gear (R, 1–9) when the BSI reports one. Manual (sequential) mode shows gears as **M1**, **M2**… like the cluster, and P, R, N, D without the M. In D the engaged gear follows without a space (**D1**, **D2**…). The sport programme adds **S** and the snow programme **\***, because the NAC font has no snowflake (U+2744); the Drive gear box draws a snowflake from three CSS bars in its place, as on PSA clusters. A gear the bridge calculates for a manual gearbox (Setup → Manual gearbox) is reported as an automatic gearbox in manual mode, so it shows as M1–M6 (or **R**), and **-** while none is engaged (AEE2010 code 11).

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
- **NAC app service** (the app served from the NAC by nac-appserver, nac-uart-manager): calls are passed to the bridge. When it can't be reached, `GET carstate.json` is answered `bridge-offline`, and the platform bridge (`app/src/car/nacCarState.js`) then reads the NAC's own CAN frames (`GET canframes.json`) and decodes them with the AEE2010 table (`app/src/car/aee2010.js`, `canDecoder.js`, copied from nac-uart-manager's `can_table/`; change them there) into the same fields. Only fields a frame has given are in that reply. Unit-tested in `app/car.test.mjs`.
- **PC test server**: answers both reads from `carstate.json` and `fuel_tracker.json` in `-ApiDirectory` (default `data/api/`); a missing `fuel_tracker.json` is answered as no history. Delete is refused as read-only.
- **No-server preview**: the demo bridge answers from `sample.js`; Delete clears the in-memory sample until the app is reloaded.

Do not copy the source fetch, AbortController, BigInt, SVG sprite references, browser dialogs or modern CSS into the NAC app.

## Validation

`npm.cmd test` checks reads, Live, Delete with its confirmation, read errors and missing data against a fake firmware (one closed `?api=1` socket per command, no native calls), list/detail and sidebar navigation, summaries and badges, unit conversions, sentinels and high-bit accuracy. The build checks the complete artifact as ES5 and enforces the 256 KiB bundle limit. Check all three documented viewports on PC and verify tap targets, tap-rail access to the last item of every section and rendering on the actual NAC separately.
