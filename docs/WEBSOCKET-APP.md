# WebSocket application endpoint

The existing web server exposes the application at `192.168.100.1` in AP mode:

- HTTP `GET /` returns `data/wsloader.html` as gzip-compressed HTML. Keep its `viewport` meta tag, or phone browsers render the app at desktop width.
- The HTML opens a WebSocket at the same path and executes the received
  `data/bootloader.js` text message.
- The bootloader connects to `ws://192.168.100.1/?resource=app-bundle`.
  This receives a JSON text message with `ok: true`, `id: "app-bundle"`,
  `type: "js"`, and `content` containing `data/app.js`.

Each WebSocket response is one text message, fragmented into frames of at most
65,536 bytes (8,192 bytes for the app bundle). The browser reassembles continuation frames before `onmessage`,
so JavaScript tokens and UTF-8 characters may safely cross frame boundaries.
After sending the message, the server sends a normal close (1000).

`scripts/prebuild_script.py` embeds the bootloader uncompressed and the app bundle
as gzip compressed with an 8 KiB deflate window (`APP_BUNDLE_WINDOW_BITS`). The
firmware inflates the bundle with the ROM `tinfl_decompress` while streaming, so
the browser still receives plain JSON text. Each transfer allocates about 19 KiB
(the 11 KiB inflater plus the 8 KiB window, which is also the frame payload) only
while it runs. The window must not exceed `WebSocketAppTransfer::WINDOW_SIZE`.
JSON escaping is performed at build time. A normal PlatformIO firmware build
regenerates `gzipped_webpage_data.h`; no filesystem upload is needed for these
assets. Open `http://192.168.100.1/` in a browser to start the loader.

## NACSocket artifact source

Copy NACSocket's `bootloader.js` and built `app/dist/app.js` into
`data/bootloader.js` and `data/app.js` before building firmware. The prebuild
script picks them up through its normal `data` directory scan, along with
`data/wsloader.html`. It does not look outside `data` or impose file-size limits.
The build fails if `app.js`, `bootloader.js` or `wsloader.html` is missing.

`data/` holds exactly the assets the firmware serves:

| File | Served as |
|---|---|
| `wsloader.html` | `GET /`, gzip; opens the app WebSocket |
| `bootloader.js`, `app.js` | over the `/` WebSocket (see above) |
| `carstate.html`, `monitor.html`, `styles.css` | plain HTTP pages (`StaticPageEndpoints`), gzip |

Every other `.html`, `.css` or `.js` file in `data/` is also embedded gzip-compressed
(variable named after the file, for example `carstate_html` with `carstate_html_size`),
but is only served once a route uses it. `/index.html` redirects to `/`.

The bootloader is embedded unchanged and detects its endpoint from the startup
WebSocket's URL. The app is wrapped in the JSON envelope expected by that
bootloader. The NAC browser receives both WebSocket payloads uncompressed; HTTP assets use
the original gzip generation. Only the exact `app-bundle` identifier is
accepted; unknown resources receive an `ok: false` JSON response.

The ESP32 serves the artifacts embedded in its firmware. Unlike the PC server,
it cannot read current PC files on each request. Rebuild and flash firmware to
deploy updated artifacts; Reload app then retrieves that embedded version.

Application sockets use their own handshake callback and transfer state. They
never become diagnostics clients, change `DiagConnected`, or feed `PsaDiagLib`.
The existing `/ws` endpoint continues to handle diagnostics. Each fragment is
sent from queued HTTP work, allowing other HTTP sessions to run between frames;
no transfer work runs in the protocol tasks or allocates a 64 KiB RAM buffer.

## App API (`/?api=1`)

The Setup and Dashboard pages send device commands over WebSocket because the NAC
browser cannot use XHR. Each command opens its own socket at `/?api=1`, sends one
JSON text message `{"method", "path", "data"}` (up to 16 KiB) and receives one
reply, `{"ok": true, "data": ...}` or `{"ok": false, "error": "..."}`, followed
by a normal close. `AppApiWebSocket` looks the command up in the `ApiCommandGroup`s
registered by `WebServer`; each feature group serves its HTTP routes and its
commands side by side:

| Command | Group and handler |
|---|---|
| `GET config.json`, `POST config` | `DeviceApiEndpoints` → `DeviceApi::GetConfig`, `SaveConfig` |
| `GET time`, `POST time` | `DeviceApiEndpoints` → `DeviceApi::GetTime`, `SetTime` |
| `GET getVin` (`data.radioType` 0-9) | `DeviceApiEndpoints` → `DeviceApi::RequestVinRead` |
| `GET reboot` | `DeviceApiEndpoints`; restart after the reply |
| `GET carstate.json` | `CarStateEndpoints` → `CarStateJson::Create` (values above 2^53 as strings) |
| `GET fuel_tracker.json` | `FuelTrackerEndpoints`; stored history, or `data: null` when none exists |
| `DELETE fuel_tracker.json` | `FuelTrackerEndpoints`; `data.deleted` false when there was nothing to delete |

Frames on bootloader and bundle sockets are still rejected and never reach
`PsaDiagLib`. The HTTP `/api/*` routes are unchanged.

The application's `?report=1` facility is not implemented by this endpoint.
Unsupported resource queries are rejected rather than passed to diagnostics.

Run host-side transfer and asset generation checks with:

```powershell
C:\.platformio\penv\Scripts\python.exe test/websocket_app/run_tests.py
```

After a firmware build, check the generated HTML, bootloader, actual NACSocket
bundle, startup and reload in a simulated browser using NACSocket's installed
`jsdom` dependency:

```powershell
node test/websocket_app/browser_smoke.cjs
```

These are host-side checks; NAC/ESP32 hardware verification remains necessary.
