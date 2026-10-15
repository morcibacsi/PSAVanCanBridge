# Bridge dashboard

Open **Dashboard** on Home. This Preact adaptation of `data/dashboard.html` is a **sample preview**, following the same deferred device-command scope as Setup. It does not contact the firmware, poll, invoke native APIs or upload readings. The SAMPLE / No device connection header remains visible. The snapshot and fuel history are invented values, not copied vehicle telemetry.

## Views

- **Overview:** speed, RPM, fuel, outside temperature, odometer, coolant/oil temperatures, oil level, gearbox and maintenance distance.
- **Trips & cruise:** instant consumption, ranges, CMB consumption, both trip computers and cruise function/set speed.
- **Doors & parking:** eight opening states and six parking directions. Text labels and proximity-bar counts replace the original car diagram; inactive parking is distinct from missing data.
- **Lights:** all signal and warning/indicator entries from the source. Text indicates On, Off, flashing or Unavailable; color supplements the labels. This static snapshot does not animate flashing lights.
- **Alerts:** mapped alerts from all three history fields, including warnings above bit 53. Missing/invalid history is explicitly Unavailable rather than No active alerts.
- **Fuel tracker:** latest valid checkpoint and refill, percentages, odometers and times. Delete tracker data remains disabled.

**Clear sample** displays the unavailable-data state. **Show sample** restores the same static preview; neither action makes a request. Returning to Home resets the page. Dashboard is separate from **Car status**, which retains its existing manual native-API reads.

The layout measures the available card area after attachment and on resize. It shows complete 84-pixel cards in up to four columns; alert descriptions use up to two wider columns. SD fits eight cards per page. Larger screens show more rows, reducing paging. Navigation uses six fixed section buttons and Previous page/Next page controls, with 36-pixel buttons and no gesture scrolling. Resizing preserves the selected section and sample state. Home uses three columns at the documented NAC widths to keep all five entries visible on SD.

## Data conversion

`app/src/dashboard/metadata.json` contains bitfield definitions and display labels adapted once from the firmware page. The build does not execute the source HTML or extract it again. `model.js` formats the supplied raw snapshot and `sample.js` contains synthetic examples. `DashboardPage.jsx` owns navigation and rendering. All assets/styles are embedded in the ES5 bundle.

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

`npm.cmd test` checks navigation, sample/unavailable states, absence of network/native activity, resize paging, unit conversions, sentinels and high-bit accuracy. The build checks the complete artifact as ES5 and enforces the existing 128 KiB limit. Check all three documented viewports on PC and verify tap targets, final-page access and rendering on the actual NAC separately.
