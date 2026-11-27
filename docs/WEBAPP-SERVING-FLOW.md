# Webapp build and serving flow

These diagrams describe the NAC app as the bridge serves it: the bootloader is compiled into the firmware, the app itself lives on littlefs. The PC test server is covered separately below. See [WEBSOCKET-APP.md](WEBSOCKET-APP.md) for the endpoint contract and validation commands.

## Build time and deployment

```mermaid
flowchart TD
    subgraph prepare["1. Update web assets on the development PC - Node required<br/>(run by the PlatformIO build when webapp/ changed)"]
        sources["webapp/app/src + Preact + embedded styles/assets"]
        update["scripts/update_webapp.py<br/>or build_webapp.bat"]
        build["Webpack + Babel + Terser<br/>compile JSX, bundle, minify, emit ES5"]
        dist["webapp/app/dist/app.js<br/>single NacApplication bundle"]
        check["check-bundle.cjs<br/>ES5, size and asset checks"]
        boot["webapp/bootloader.js<br/>handwritten ES5"]
        data["data/app.js + data/bootloader.js<br/>committed build inputs"]
        sources --> build
        update --> build --> dist --> check
        check -->|copy app bundle| data
        boot -->|copy unchanged during update| data
    end
    subgraph firmware["2. Build firmware - Node not required (CI uses the committed data/)"]
        pio["PlatformIO firmware build"]
        pre["scripts/prebuild_script.py<br/>reads data directory"]
        raw["bootloader.js: raw executable text"]
        html["wsloader.html, update.html, update.js<br/>and other HTTP assets: gzip"]
        header["src/Helpers/WebServer/gzipped_webpage_data.h<br/>C++ byte arrays and sizes"]
        compile["C++ compile and link<br/>embed assets in firmware.bin"]
        pio --> pre
        pre --> raw & html
        raw & html --> header --> compile
    end
    subgraph release["3. Package a release - scripts/package_firmware.py"]
        envelope["app-bundle.json: data/app.js in the<br/>ASCII JSON envelope, uncompressed"]
        zip["release zip, entries stored:<br/>images + app-bundle.json + FLASHING.txt"]
        envelope --> zip
    end
    data --> pre
    data -->|app.js| envelope
    http["data/wsloader.html<br/>ordinary browser entry page"] --> pre
    compile --> zip
    zip --> install["4. Install: USB flash of the images, or OTA;<br/>the app through http://bridge/update<br/>to /littlefs/www/app-bundle.json"]
```

The app envelope is `{ok: true, id: "app-bundle", type: "js", content: appSource}`, stored uncompressed. ASCII escaping lets runtime chunks end at any byte without splitting a UTF-8 character.

Run the asset update after changing the webapp. A change to `bootloader.js` (or the other compiled-in pages) needs a firmware build; an app-only change needs only a new `app-bundle.json`, installed through `/update` (it reads the release zip, a `firmware.bin` or the app file). A firmware build uses the committed `data/` files; it does not rebuild JSX. `scripts/update_webapp.py --check` verifies that `data/` matches a fresh webapp build.

The update page uploads the app with `POST /api/webapp?sha256=<64 hex>` (raw envelope body; `WebAppStore` writes `app-bundle.new`, checks size, SHA-256 and envelope shape, then renames it over the app, with no restart) and the firmware last with `POST /api/update`, so one release zip causes one restart. `GET /api/version` reports the firmware version, chip, API version and the app's state.

## Runtime: entry, transfer, execution and API

```mermaid
sequenceDiagram
    autonumber
    participant N as NAC / browser
    participant E as ESP HTTP server
    participant F as Compiled-in assets / littlefs app

    alt Phone or PC opens the ESP page
        N->>E: HTTP GET /
        E->>F: Read wsloader_html
        E-->>N: Gzip HTML with Content-Encoding: gzip
        N->>N: Browser decodes HTML and runs its inline script
    else NAC Direct startup URL
        N->>N: Run calibrated data URL, wait for tap
    else NAC With-loader startup URL
        N->>N: Run calibrated data URL, evaluate System.Settings key L
        Note over N: Stored startup loader shows dots and retries connection<br/>(10 s per attempt) until the ESP bootloader runs
    end

    N->>E: Startup WebSocket at ws://bridge/
    E->>F: Read bootloader_js_raw
    E-->>N: Executable bootloader.js text, close startup socket (1000)
    N->>N: Direct eval in onmessage, this is the startup socket
    Note over N: Downloaded bootloader derives endpoint from this.url<br/>and owns progress, Retry and app replacement

    N->>E: New WebSocket: /?resource=app-bundle&transfer=chunks-v1
    alt No app on littlefs
        E-->>N: {ok: false, id: app-bundle, error: app-missing}
        N->>N: Show "not installed, open http://bridge/update" (a link off the NAC), no automatic retry
    end
    E->>F: Read /littlefs/www/app-bundle.json size and ID
    E-->>N: Metadata: totalBytes, offset, bundleId and transfer type
    loop Until complete or a transfer failure
        E->>F: Read the next 8 KiB of the file
        E-->>N: Complete ASCII text message, at most 8192 bytes
        N->>N: Validate chunk, append, update percentage and bytes
        N->>N: Reset 15-second inactivity timeout
        E->>E: Queue next chunk, yielding to HTTP work
    end
    Note over E: HTTP task only, no bus/protocol task work<br/>Send override completes short writes and retries EINTR

    opt Connection failure or 15 seconds without data
        N->>N: Keep complete chunks, show reconnect countdown
        N->>E: New bundle WebSocket with offset and bundleId
        E->>E: Check fingerprint against the installed app
        alt Same bundle and valid offset
            E-->>N: Metadata confirms offset, bundleId and totalBytes
            E->>F: Seek to the offset
            E-->>N: Send only remaining chunks
            N->>N: Append to retained chunks, continue progress
        else Bundle changed or offset outside envelope
            E-->>N: Metadata with offset 0 and current bundleId
            N->>N: Discard old chunks and receive current app from zero
        end
        Note over N,E: Repeated interruptions resume from the latest received byte<br/>Five reconnects without new progress enable manual Retry
    end

    alt Complete and valid transfer
        N->>N: Join chunks, JSON.parse, validate app envelope
        N->>N: Evaluate content with new Function, obtain NacApplication
        N->>N: mount(detachedContainer, boot) returns cleanup
        N->>N: Dispose previous app, attach replacement, open Home
        E-->>N: Normal close (1000) after final chunk
        Note over N,E: Client also closes its transfer socket after successful mount
    else Connection, inactivity, validation or startup failure
        N->>N: Close transfer, show stage, bytes and available close details
        N->>N: Keep existing app on reload, enable Retry
        Note over N,E: After exhausted reconnects, Retry keeps the received prefix<br/>Invalid data or script failures discard it<br/>ESP logs socket/read/queue failures with offsets<br/>An app replaced during the transfer ends it (1011)
    end

    opt Running app requests firmware data
        N->>E: New WebSocket: /?api=1
        N->>E: JSON command: method, path, data
        E->>E: AppApiWebSocket dispatches to registered API handler
        E-->>N: JSON reply: ok and data, or ok and error, close
    end
```

The stored NAC startup loader (`System.Settings` key `L`) and the downloaded ESP bootloader (`data/bootloader.js`) are separate scripts. The stored loader establishes the initial connection; the downloaded bootloader fetches and mounts the application. NAC startup uses its calibrated data URL and does not need the HTTP HTML entry page.

The server completes the transfer independently of client-side evaluation and mounting: its normal close means it sent the envelope, not that the application mounted successfully. The browser waits for the declared byte count before parsing or executing the app. The inactivity timer resets on connection, valid metadata and each valid nonempty chunk; there is no fixed 15-second limit on a progressing transfer. Reload repeats the bundle transfer and replacement steps; it does not fetch the bootloader again. Reopen the startup page to pick up a changed bootloader.

The fingerprint is the first 32 lowercase hexadecimal digits of SHA-256 of the ASCII JSON envelope, computed by the bridge when it loads the app file. Reconnects send this `bundleId` and the number of complete received bytes as `offset`. Retained progress lives only in browser RAM. The ESP seeks to the offset in the file and sends only the suffix. Reconnect delays are 1, 2, 4, 8 and 8 seconds, with the budget reset only by new byte progress. A changed bundle restarts cleanly at zero. Explicit server failures (1011), invalid data and execution failures stop without automatic retries.

## Compatibility and development paths

- **Legacy transfer:** without `transfer=chunks-v1`, the ESP sends one JSON text message using continuation frames. The browser hides those fragments until the message is complete. Old bootloaders still work; the new bootloader also accepts this reply, with no intermediate byte progress.
- **PC test server:** `webapp/http-sys-websocket-app-server.ps1` serves `webapp/bootloader.js` and the fixed `webapp/app/dist/app.js` output from disk on each request. It uses `/a/` by default and supports the same chunk protocol. It does not yet know the `app-missing` answer, `/update` or `POST /api/webapp`. The bootloader derives this host and path from its startup socket too.
- **Local preview:** `webapp/index.html` loads the adjacent bundle directly and mounts the preview. It bypasses the startup socket and bootloader, so it does not test firmware serving.
- **Traffic separation:** app transfer and app API sockets are separate from diagnostics at `/ws`. The NAC app uses WebSocket for every network request. Firmware and app uploads happen only on the bridge's `/update` page (phone or PC), over HTTP: `POST /api/webapp` and `POST /api/update`.

## Implementation entry points

| Responsibility | Source |
|---|---|
| Compile app and synchronize firmware inputs | [update_webapp.py](../scripts/update_webapp.py), [webpack.config.js](../webapp/app/webpack.config.js) |
| Compress and embed the compiled-in assets | [prebuild_script.py](../scripts/prebuild_script.py) |
| Release zip with `app-bundle.json` | [package_firmware.py](../scripts/package_firmware.py) |
| The app on littlefs: load, read, upload | [WebAppStore.cpp](../src/Helpers/WebApp/WebAppStore.cpp) |
| `POST /api/webapp`, `GET /api/version` | [WebAppEndpoints.cpp](../src/Platform/Esp/Helpers/WebServer/Endpoints/WebAppEndpoints.cpp) |
| Update page | [update.html](../data/update.html), [update.js](../data/update.js) |
| HTTP entry and WebSocket routing | [AppWebSocketEndpoint.cpp](../src/Platform/Esp/Helpers/WebServer/Endpoints/AppWebSocketEndpoint.cpp) |
| Read, chunk, complete writes and close | [WebSocketAppTransfer.hpp](../src/Helpers/WebServer/WebSocketAppTransfer.hpp) |
| Progress, timeout, validation and replacement | [bootloader.js](../webapp/bootloader.js) |
| Mount Preact and return cleanup | [index.jsx](../webapp/app/src/index.jsx) |
| Stored NAC startup loader | [loader.js](../webapp/app/src/setup/loader.js) |
