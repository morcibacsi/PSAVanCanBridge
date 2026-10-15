# Bridge dashboard

Open **Dashboard** on Home. This Preact adaptation of `data/dashboard.html` is a **sample preview**, following the same deferred device-command scope as Setup. It does not contact the firmware, poll, invoke native APIs or upload readings. The SAMPLE / No device connection header remains visible. The snapshot and fuel history are invented values, not copied vehicle telemetry.

## Layout and navigation

Dashboard uses the same frame as Setup (`SETUP_PAGE.md`): a top bar with back, title and status, a section list, and a `Scroller` with an up/down tap rail whenever content overflows. It owns the whole screen, without the app header. `components/useWide.js` measures the page width for both pages.

- **Under 900 px** (NAC SD, phones): the section list comes first. It is a two-column grid from 600 px, so all seven sections fit on 800 × 363. Each entry shows a one-line summary and a badge for warnings (amber) or critical states (red), so the list doubles as an at-a-glance view. Back returns from a section to the list, then to Home.
- **900 px and wider** (NAC HD/WHD, desktop): the list becomes a sidebar and Overview opens by default. Back returns to Home.

The status line keeps a **SAMPLE** tag and "No device connection" visible. **Clear sample** in the bar shows the unavailable-data state, and **Show sample** restores the static preview. Neither makes a request. Returning to Home resets the page.

## Views

- **Overview:** ignition, direction, display and cruise pills; speed, engine speed (meter) and gearbox as large tiles; fuel level (meter and remaining range), outside temperature and odometer.
- **Engine:** coolant and oil temperature tiles with a coloured meter and the source temperature band, oil level, and service distance (negative is shown as overdue). Engine temperatures are unavailable with ignition off.
- **Trips & cruise:** both trip computers as tiles (distance, average speed, consumption), then range/consumption rows and cruise function, status and set speed.
- **Doors & parking:** a top-view car drawn with CSS blocks, where open doors, bonnet, boot, rear window and fuel flap turn amber and move outwards, plus proximity bars per parking zone. Labelled chips beside it give the exact text, so the drawing is decorative (`aria-hidden`). Inactive parking is distinct from missing data.
- **Lights:** a summary of lamps that are on, then chips for the exterior and warning lamps showing On, On (flashing), Off or Unavailable. Color supplements the text. This static snapshot does not animate flashing lights.
- **Alerts:** mapped alerts from all three history fields as rows with a severity edge, including warnings above bit 53. Missing or invalid history is explicitly Unavailable rather than No active alerts.
- **Fuel tracker:** the last refill as a before/after tank bar with added percentage, odometer and time, then the latest checkpoint. Delete tracker data remains disabled.

Values keep the model's text: units, `Unavailable` and states come from `model.js` unchanged, and every value element has `data-testid="dashboard-<key>"`. Styles live in `app/src/dashboard/styles.js` (`db-` classes on top of the Setup `st-` frame) and use block, inline-block and table layout only. Dashboard is separate from **Car status**, which retains its existing manual native-API reads.

## Data conversion

`app/src/dashboard/metadata.json` contains bitfield definitions and display labels adapted once from the firmware page. The build does not execute the source HTML or extract it again. `model.js` formats the supplied raw snapshot and `sample.js` contains synthetic examples. `DashboardPage.jsx` owns navigation and rendering. `ALERT_DISPLAY` entries are compact `[label, severity]` pairs to keep the bundle under the 128 KiB limit. All assets/styles are embedded in the ES5 bundle.

Conversions preserve the source scales: speed and cruise set speed ×0.01, RPM ×0.125, odometer ×0.1, outside temperature ×0.5 −40, engine temperatures −40, consumption ×0.1, maintenance distance ×20 and CMB consumption ×80. Source sentinels are unavailable, as are missing, invalid and negative numeric readings; zero remains valid where appropriate. Engine temperatures are unavailable with ignition off. Temperature band labels retain the source thresholds, with simple colors instead of gradients. Unknown gearbox encodings do not concatenate undefined text.

The 64-bit decoder uses decimal long division, without BigInt or conversion of a whole decimal string to Number. Future firmware responses must encode wide integers as unsigned decimal **strings**. Numeric integers above 2^53−1 are rejected because their original low bits cannot be recovered after JSON number parsing. Malformed, overflowing and missing bitfields are unavailable. Parking decoding retains the source's explicit byte-aligned offsets and sparse zone-to-bar mappings.

## Deferred transport

| Source request | Purpose | Current behavior |
|---|---|---|
| GET `api/carstate.json` | Vehicle snapshot, originally polled about once per second | Not connected |
| GET `api/fuel_tracker.json` | Persisted checkpoint/refill history; original 404 means no history | Not connected |
| DELETE `api/fuel_tracker.json` | Delete persisted fuel history | Disabled |

No WebSocket protocol or new server route is introduced. Agree on allowlisted operations, responses, wide-integer encoding, timeouts and cancellation before connecting these reads. Fuel-history deletion additionally needs an explicit in-app confirmation and must not automatically retry uncertain delivery. Do not copy the source fetch, AbortController, timer polling, BigInt, SVG sprite references, browser dialogs or modern CSS into the NAC app.

## Validation

`npm.cmd test` checks list/detail and sidebar navigation, summaries and badges, sample/unavailable states, absence of network/native activity, unit conversions, sentinels and high-bit accuracy. The build checks the complete artifact as ES5 and enforces the existing 128 KiB limit. Check all three documented viewports on PC and verify tap targets, tap-rail access to the last item of every section and rendering on the actual NAC separately.
