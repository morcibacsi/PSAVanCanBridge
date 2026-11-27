# WebSocket application endpoint

See [Webapp build and serving flow](WEBAPP-SERVING-FLOW.md) for developer diagrams covering asset compilation, firmware embedding, NAC startup and runtime transfer.

The existing web server exposes the application at `192.168.100.1` in AP mode:

- HTTP `GET /` returns `data/wsloader.html` as gzip-compressed HTML. Keep its `viewport` meta tag, or phone browsers render the app at desktop width.
- The HTML opens a WebSocket at the same path and executes the received
  `data/bootloader.js` text message.
- The bootloader connects to `ws://192.168.100.1/?resource=app-bundle&transfer=chunks-v1`.
  This receives transfer metadata followed by chunks of a JSON envelope with
  `ok: true`, `id: "app-bundle"`, `type: "js"`, and `content` containing `data/app.js`.
  The bridge reads it from `/littlefs/www/app-bundle.json`. Without an installed
  app it answers `{"ok":false,"id":"app-bundle","error":"app-missing"}` instead,
  and the bootloader shows the address of the update page, `/update`.

The bootloader requests `?resource=app-bundle&transfer=chunks-v1`. The server
first sends a text metadata message with `ok: true`, `id: "app-bundle"`,
`type: "js"`, `transfer: "chunks-v1"`, `totalBytes` (the uncompressed JSON
envelope size), `offset` and `bundleId`. It then sends the remaining envelope as complete text messages of at most
8,192 bytes. The build script escapes non-ASCII characters in the JSON envelope,
so every chunk boundary is valid text, including boundaries inside escaped
characters. The loader joins the chunks before parsing JSON or executing code.
It shows percentage, received/total bytes and a progress bar, also during reload.
The 15-second inactivity timeout resets on connection, metadata and each valid
nonempty chunk; a transfer can take longer than 15 seconds while progressing.
Failures show the stage, byte count and WebSocket close code/reason if available.

On a connection failure or 15 seconds without data, the loader closes that socket,
keeps complete received chunks in browser RAM, and reconnects with
`&offset=<received bytes>&bundleId=<fingerprint>`. Only complete messages count
toward the offset; an interrupted message is requested again. The server accepts
the offset only for the same bundle. The ID is the first 32 lowercase hex digits
of SHA-256 of the exact ASCII JSON envelope, calculated by the bridge when it
loads the app file.
For a different ID or an offset outside the envelope, it returns `offset: 0` and
the current ID; the loader discards its old chunks and starts the new app cleanly.
Malformed resume query parameters are refused. The browser checks the returned
offset, ID and total before appending any resumed bytes.

Reconnect delays are 1, 2, 4, 8 and 8 seconds. Five automatic reconnects without
new byte progress end with Retry enabled; exceeding the previous received-byte
count resets this budget. Progress stays visible during reconnects. Manual Retry
retains the partial transfer after that budget is exhausted. Validation, script
and mount errors, or an explicit server close with code 1011, stop without automatic
retry. Closing the page or disposing the bootloader drops the in-memory progress.
No app code is executed until the complete envelope is received and validated.

The ESP seeks to the requested offset in the app file and sends only the
suffix, reading 8 KiB per queued HTTP work item. It needs no retained server
session, full-app RAM buffer or bus-task work. If the app is replaced during a
transfer, the transfer ends with 1011 ("App read failed or replaced.").

Requests without `transfer=chunks-v1` retain the original single-message format,
fragmented into frames of at most 65,536 bytes (8,192 bytes for the app bundle).
The browser reassembles continuation frames before `onmessage`, so old loaders
continue to work. The new loader also accepts a legacy single-message reply,
although intermediate progress is unavailable with an old server.
Older `chunks-v1` servers without `bundleId` are also accepted; reconnects to
those servers restart at zero because their bundle identity cannot be verified.
After sending the app, the server sends a normal close (1000).
Transfer sockets install a send override that completes partial writes and
retries interrupted writes before sending another header or payload. Socket
errors stop the transfer; serial logs include the stage and byte offsets.

`scripts/prebuild_script.py` embeds the bootloader uncompressed; the app is not
embedded. `scripts/package_firmware.py` wraps `data/app.js` in the ASCII JSON
envelope as `app-bundle.json` in the release zip, and the bridge's `/update` page
installs it (`POST /api/webapp?sha256=`, checked and swapped in by rename, no
restart). The bridge stores and sends the envelope uncompressed. Each transfer
allocates an 8 KiB read buffer (the frame payload) only while it runs. Open
`http://192.168.100.1/` in a browser to start the loader, and
`http://192.168.100.1/update` to install the app.

## NAC app source

The app's source lives in `webapp/` (see `webapp/AGENTS.md`). The firmware embeds
the committed `data/bootloader.js`, and the release zip carries `data/app.js`. A
local PlatformIO build runs the step below itself when `webapp/` changed (and only
warns without Node); CI builds use the committed files. To run it on its own:

```powershell
python scripts/update_webapp.py
```

which builds it (`npm ci` on first use, then `npm run build`) and copies
`webapp/bootloader.js` and `webapp/app/dist/app.js` into `data/`; commit them with the
app change. `python scripts/update_webapp.py --check` fails when `data/` does not
match a fresh build. The prebuild
script picks them up through its normal `data` directory scan, along with
`data/wsloader.html`. It does not look outside `data` or impose file-size limits.
It skips `app.js`. The build fails if `bootloader.js`, `wsloader.html`,
`update.html` or `update.js` is missing.

`data/` holds exactly the assets the firmware serves:

| File | Served as |
|---|---|
| `wsloader.html` | `GET /`, gzip; opens the app WebSocket |
| `bootloader.js` | over the `/` WebSocket (see above) |
| `app.js` | not compiled in: the release zip's `app-bundle.json`, installed on littlefs and sent over the `/` WebSocket |
| `update.html`, `update.js` | `GET /update` and `/update.js`, gzip: installs the app and the firmware |
| `carstate.html`, `monitor.html`, `styles.css` | plain HTTP pages (`StaticPageEndpoints`), gzip |

Every other `.html`, `.css` or `.js` file in `data/` is also embedded gzip-compressed
(variable named after the file, for example `carstate_html` with `carstate_html_size`),
but is only served once a route uses it. `/index.html` redirects to `/`.

The bootloader is embedded unchanged and detects its endpoint from the startup
WebSocket's URL. The app is wrapped in the JSON envelope expected by that
bootloader. The NAC browser receives both WebSocket payloads uncompressed; HTTP assets use
the original gzip generation. Only the exact `app-bundle` identifier is
accepted; unknown resources receive an `ok: false` JSON response.

The ESP32 serves the bootloader from its firmware and the app from littlefs.
Unlike the PC server, it cannot read current PC files on each request. Install a
new `app-bundle.json` through `/update` to deploy an app change (a firmware
build only for bootloader changes); Reload app then retrieves it.

Application sockets use their own handshake callback and transfer state. They
never become diagnostics clients, change `DiagConnected`, or feed `PsaDiagLib`.
The existing `/ws` endpoint continues to handle diagnostics and the bus monitor.
The monitor page connects with `/ws?monitor=1`: it only receives frame lines
(several per message, `# dropped <count>` when the bridge had to drop some) and
does not set `DiagConnected`. Any other `/ws` client is a diagnostic client, and
the client that last sent a command receives the replies. Each socket's
disconnect ends only its own part; without a monitor page the frame lines go to
the diagnostic client, as before. Each fragment is
sent from queued HTTP work, allowing other HTTP sessions to run between frames;
no transfer work runs in the protocol tasks or allocates a 64 KiB RAM buffer.

## App API (`/?api=1`)

The Setup and Dashboard pages send device commands over WebSocket because the NAC
browser cannot use XHR (firmware and app uploads run only on the bridge's
`/update` page, from a phone or computer, over HTTP). Each command opens its own socket at `/?api=1`, sends one
JSON text message `{"method", "path", "data"}` (up to 16 KiB) and receives one
reply, `{"ok": true, "data": ...}` or `{"ok": false, "error": "..."}`, followed
by a normal close. `AppApiWebSocket` looks the command up in the `ApiCommandGroup`s
registered by `WebServer`; each feature group serves its HTTP routes and its
commands side by side:

| Command | Group and handler |
|---|---|
| `GET config.json`, `POST config` | `DeviceApiEndpoints` → `DeviceApi::GetConfig`, `SaveConfig` |
| `GET time`, `POST time` | `DeviceApiEndpoints` → `DeviceApi::GetTime`, `SetTime` |
| `GET getVin` (`data.radioType` 0-9) | `DeviceApiEndpoints` → `DeviceApi::RequestVinRead` → `HeadUnitVinJob`; see below |
| `GET reboot` | `DeviceApiEndpoints`; restart after the reply |
| `GET carstate.json` | `CarStateEndpoints` → `CarStateJson::Create` (values above 2^53 as strings) |
| `GET fuel_tracker.json` | `FuelTrackerEndpoints`; stored history, or `data: null` when none exists |
| `DELETE fuel_tracker.json` | `FuelTrackerEndpoints`; `data.deleted` false when there was nothing to delete |
| `POST nacUrl`, `GET nacUrl` | `NacUrlEndpoints` → `NacUrlJob`; see below |

### NAC start page (`nacUrl`)

These commands telecode `URL_PSA` in NAC zone 0110 so the NAC opens the app at
boot, restore the factory page, read the current value, or restart the NAC. The
diagnostic work runs in the firmware as a UDS job on the destination CAN bus
(NAC request id 0x764, reply id 0x664); the command only starts it and replies
at once. Poll `GET nacUrl` until `state` is `done` or `failed`.

`POST nacUrl` with `data`:

```json
{"action": "read"}
{"action": "set", "ip": "192.168.100.1"}
{"action": "set", "ip": "192.168.100.1", "mode": "loader"}
{"action": "restore"}
{"action": "restart"}
```

For `set`, an optional `mode` chooses what is written: `"direct"` (the default when omitted) writes the tap-to-load Direct URL; `"loader"` writes the loader bootstrap that starts the loader stored in the NAC's `System.Settings` key `L`.

For the "With loader" wizard, a step-1 `set` may also carry `"wizard": true`: the firmware still writes the Direct URL but remembers the wizard and its address in RAM (not flash), so the NAC can resume the setup after the restart the user performs between steps. The hint is cleared by activating the loader (a `set` with `mode: "loader"`), a plain Direct `set`, a `restore`, or `{"action": "wizardClear"}` (which only forgets the hint and starts no job). Because it is RAM-only it survives a NAC restart but not a bridge reboot; losing it only costs the automatic resume, never any progress.

The reply is `{"ok": true}` when the job started, otherwise `{"ok": false, "error": ...}`
with one of:

| Error | Reason |
|---|---|
| `Unknown action.` | `action` is missing or not one of the four |
| `Invalid IP address.` | `set` without a dotted IPv4 `ip` (each part 0-255, no leading zeros) |
| `Unknown mode.` | `set` with a `mode` other than `direct` or `loader` |
| `The destination protocol must be AEE2010.` | the saved destination protocol is not AEE2010 |
| `A diagnostic client is connected.` | a `/ws` diagnostic client is connected |
| `Another NAC job is running.` | a job has not finished yet |

`GET nacUrl` returns the last job (no `data` is needed):

```json
{"ok": true, "data": {"state": "idle", "apIp": "192.168.100.1"}}
{"ok": true, "data": {"state": "running", "action": "set", "step": 3, "steps": 9, "apIp": "192.168.100.1", "staIp": "192.168.1.50"}}
{"ok": true, "data": {"state": "done", "action": "read", "result": {"kind": "bridge", "ip": "192.168.100.1", "url": "data:text/html,<body onclick=new(WebSocket)('ws://0xc0a86401').onmessage=function(e){eval(e.data)}>"}, "apIp": "192.168.100.1"}}
{"ok": true, "data": {"state": "done", "action": "set", "result": {"kind": "loader", "ip": "192.168.100.1", "url": "data:text/html,<body onload=H='0xc0a86401';eval(System.Settings.Value('L'))>"}, "apIp": "192.168.100.1"}}
{"ok": true, "data": {"state": "done", "action": "restore", "result": {"kind": "factory", "url": "file:///usr/share/brw/local/index.html"}, "apIp": "192.168.100.1"}}
{"ok": true, "data": {"state": "done", "action": "restart", "result": {"restartRequested": true}, "apIp": "192.168.100.1"}}
{"ok": true, "data": {"state": "failed", "action": "set", "error": "Write refused: 7F2E33", "apIp": "192.168.100.1"}}
```

- `state`: `idle` (no job since boot), `running`, `done` or `failed`.
- `action`: the last job's action; absent while `idle`.
- `step`, `steps`: only while `running`; the 1-based step of the script
  (read 4, set and restore 9, restart 3 steps).
- `error`: only when `failed`; a short reason with the failing reply in hex,
  for example `Write refused: 7F2E33`, `Session: no reply` or
  `Read: zone has 250 bytes, expected 300`.
- `result`: only when `done`. After `read`, `set` and `restore` it describes
  `URL_PSA` as read (after `set`/`restore`, as read back): `kind` is `bridge`
  (the Direct page, with the decoded `ip`), `loader` (the loader bootstrap
  written by `set` with `mode: 'loader'`, with the decoded `ip`), `factory` or
  `other`; `url` is the value without its trailing spaces, at most 100
  characters, non-printable bytes shown as `?`. After `restart` it is
  `{"restartRequested": true}`.
- `apIp`: always; the bridge's access point address, 192.168.100.1.
- `staIp`: only when the bridge is connected to a network as a station.
- `wizard`: only while a "With loader" setup is in progress; `{ip}` is the
  address step 1 wrote, so the NAC can resume the wizard for it.

The scripts (`src/Helpers/NacUrl/NacUrl.cpp`) are step tables run by
`UdsScriptRunner` on `UdsChannel` (ISO-TP, one request in flight, 2 s per
request, `7F xx 78` extends the wait to 5 s, tester present every 2 s while a
session is open):

| Action | Steps |
|---|---|
| `read` | `10 03`, `22 0110` (300 bytes), `10 01` |
| `set`, `restore` | `10 03`, unlock level 03 (`27 03`, `27 04` + key for 0xD91C), `22 0110` (exactly 300 bytes), replace bytes 100-199, `2E 0110` + 300 bytes, read back and compare, `2E 2901 FD000000010101`, `10 01` |
| `restart` | `10 03`, `11 03`; no reply or a late reply counts as success, since the NAC may reboot first |

Zone 0110 holds `URL_ACCUEIL` (bytes 0-99), `URL_PSA` (100-199) and `URL_PROXI`
(200-299), ASCII padded with spaces; only `URL_PSA` changes. `set` with the
default Direct mode writes
`data:text/html,<body onclick=new(WebSocket)('ws://0x<8 lowercase hex digits of the IP>').onmessage=function(e){eval(e.data)}>`
(99 characters); `set` with `mode: 'loader'` writes the loader bootstrap
`data:text/html,<body onload=H='0x<8 lowercase hex digits of the IP>';eval(System.Settings.Value('L'))>`
(76 characters); `restore` writes `file:///usr/share/brw/local/index.html`.
A failing step stops the script without retries; once a session was requested,
`10 01` is still sent. The loader itself lives in the NAC's `System.Settings`
store and is installed by the app, not the firmware (see `webapp/SETUP_PAGE.md`).

Only one diagnostic job (a NAC URL job or the head unit VIN read below) runs
at a time; they share one `UdsChannel` and a `UdsJobLock`. While a job runs, the
frames of its reply id go only to the job, and `PsaDiagLib` answers `/ws`
commands with an error line and sends no keep-alives. A job does not start
while a `/ws` client is connected. The VIN read refuses a busy channel; a NAC
URL job then answers `Another NAC job is running.`

Run the host tests with:

```powershell
C:\.platformio\penv\Scripts\python.exe test/nac_url/run_tests.py
```

### Head unit VIN read (`getVin`)

`GET getVin` with `data.radioType` saves `RADIO_TYPE` and starts
`HeadUnitVinJob` on the same UDS channel (the destination CAN bus). The reply
does not wait for the result: on success the job copies the 17 VIN bytes into
`VIN_FOR_HEADUNIT`, sets `SAVE_CONFIG` and raises `VinReadComplete`, which
writes the configuration; the page then reloads the configuration. A refused or
failed read is only logged on the serial console.

| `radioType` | Head unit | Steps |
|---|---|---|
| 1 | RD4/RD43 | 0x760/0x660, KWP: `10 C0`, `21 CC` (17 VIN bytes), `10 81` |
| 2, 3 | RD45, RD45 (AEE2010) | 0x760/0x660, KWP: `10 C0`, `21 B0` (17 VIN bytes), `10 81` |
| 5 | NAC | 0x764/0x664, UDS: `10 03`, `22 F190` (17 VIN bytes), `10 01` |
| 0, 4 (RTx), others | | no VIN read |

The reply must repeat the identifier (`61 CC`, `61 B0`, `62 F190`) and carry
exactly 17 bytes. A failing step stops the read; the session is still closed.
Host tests:

```powershell
C:\.platformio\penv\Scripts\python.exe test/headunit_vin_read/run_tests.py
```

Frames on bootloader and bundle sockets are still rejected and never reach
`PsaDiagLib`. The HTTP `/api/*` routes are unchanged.

The application's `?report=1` facility is not implemented by this endpoint.
Unsupported resource queries are rejected rather than passed to diagnostics.

Run host-side transfer and asset generation checks with:

```powershell
C:\.platformio\penv\Scripts\python.exe test/websocket_app/run_tests.py
```

After a firmware build, check the generated HTML, bootloader, actual app
bundle, startup and reload in a simulated browser using the `jsdom` dependency
installed in `webapp/`:

```powershell
node test/websocket_app/browser_smoke.cjs
```

These are host-side checks; NAC/ESP32 hardware verification remains necessary.
