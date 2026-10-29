# Webapp build and serving flow

These diagrams describe the firmware-hosted NAC app. The PC test server is covered separately below. See [WEBSOCKET-APP.md](WEBSOCKET-APP.md) for the endpoint contract and validation commands.

## Build time and deployment

```mermaid
flowchart TD
    subgraph prepare["1. Update web assets on the development PC - Node required"]
        sources["webapp/app/src + Preact + embedded styles/assets"]
        update["scripts/update_webapp.py<br/>or build_webapp.bat"]
        build["Webpack + Babel + Terser<br/>compile JSX, bundle, minify, emit ES5"]
        dist["webapp/app/dist/app.js<br/>single NacApplication bundle"]
        check["check-bundle.cjs<br/>ES5, size and asset checks"]
        boot["webapp/bootloader.js<br/>handwritten ES5"]
        data["data/app.js + data/bootloader.js<br/>committed firmware inputs"]
        sources --> build
        update --> build --> dist --> check
        check -->|copy app bundle| data
        boot -->|copy unchanged during update| data
    end
    subgraph firmware["2. Build firmware - Node not required"]
        pio["PlatformIO firmware build"]
        pre["scripts/prebuild_script.py<br/>reads data directory"]
        app["app.js: ASCII JSON envelope<br/>SHA-256 fingerprint, gzip with 8 KiB window"]
        raw["bootloader.js: raw executable text"]
        html["wsloader.html and other HTTP assets: gzip"]
        header["src/Helpers/WebServer/gzipped_webpage_data.h<br/>C++ byte arrays and sizes"]
        compile["C++ compile and link<br/>embed assets in firmware.bin"]
        pio --> pre
        pre --> app & raw & html
        app & raw & html --> header --> compile
    end
    data --> pre
    http["data/wsloader.html<br/>ordinary browser entry page"] --> pre
    compile --> flash["3. Flash firmware to ESP32<br/>assets live in firmware flash"]
```

The app envelope is `{ok: true, id: "app-bundle", type: "js", content: appSource}`. Compression applies to this entire envelope. ASCII escaping lets runtime chunks end at any byte without splitting a UTF-8 character.

Run the asset update after changing the webapp, then rebuild and flash the firmware. A firmware build uses the committed `data/` files; it does not rebuild JSX or read PC files while serving. These assets need no LittleFS upload. `scripts/update_webapp.py --check` verifies that `data/` matches a fresh webapp build.

## Runtime: entry, transfer, execution and API

```mermaid
sequenceDiagram
    autonumber
    participant N as NAC / browser
    participant E as ESP HTTP server
    participant F as Embedded assets in flash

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
    E->>F: Read gzip envelope and uncompressed size
    E-->>N: Metadata: totalBytes, offset, bundleId and transfer type
    loop Until complete or a transfer failure
        E->>E: Inflate into reusable 8 KiB window
        E-->>N: Complete ASCII text message, at most 8192 bytes
        N->>N: Validate chunk, append, update percentage and bytes
        N->>N: Reset 15-second inactivity timeout
        E->>E: Queue next chunk, yielding to HTTP work
    end
    Note over E: HTTP task only, no bus/protocol task work<br/>Send override completes short writes and retries EINTR

    opt Connection failure or 15 seconds without data
        N->>N: Keep complete chunks, show reconnect countdown
        N->>E: New bundle WebSocket with offset and bundleId
        E->>E: Check fingerprint against embedded bundle
        alt Same bundle and valid offset
            E-->>N: Metadata confirms offset, bundleId and totalBytes
            E->>E: Inflate and discard prefix, yielding per 8 KiB window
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
        Note over N,E: After exhausted reconnects, Retry keeps the received prefix<br/>Invalid data or script failures discard it<br/>ESP logs socket/inflate/queue failures with offsets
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

The build embeds a fingerprint consisting of the first 32 lowercase hexadecimal digits of SHA-256 of the ASCII JSON envelope. Reconnects send this `bundleId` and the number of complete received bytes as `offset`. Retained progress lives only in browser RAM. The ESP inflates and discards the prefix to rebuild the compression window, yielding after each window, then sends only the suffix. Reconnect delays are 1, 2, 4, 8 and 8 seconds, with the budget reset only by new byte progress. A changed bundle restarts cleanly at zero. Explicit server failures (1011), invalid data and execution failures stop without automatic retries.

## Compatibility and development paths

- **Legacy transfer:** without `transfer=chunks-v1`, the ESP sends one JSON text message using continuation frames. The browser hides those fragments until the message is complete. Old bootloaders still work; the new bootloader also accepts this reply, with no intermediate byte progress.
- **PC test server:** `webapp/http-sys-websocket-app-server.ps1` serves `webapp/bootloader.js` and the fixed `webapp/app/dist/app.js` output from disk on each request. It uses `/a/` by default, supports the same chunk protocol, and does not perform the ESP flash/gzip-inflate steps. The bootloader derives this host and path from its startup socket too.
- **Local preview:** `webapp/index.html` loads the adjacent bundle directly and mounts the preview. It bypasses the startup socket and bootloader, so it does not test firmware serving.
- **Traffic separation:** app transfer and app API sockets are separate from diagnostics at `/ws`. The NAC app uses WebSocket for browser network requests. Firmware upload is the phone/PC-only HTTP exception at `POST /api/update`.

## Implementation entry points

| Responsibility | Source |
|---|---|
| Compile app and synchronize firmware inputs | [update_webapp.py](../scripts/update_webapp.py), [webpack.config.js](../webapp/app/webpack.config.js) |
| Wrap, compress and embed assets | [prebuild_script.py](../scripts/prebuild_script.py) |
| HTTP entry and WebSocket routing | [AppWebSocketEndpoint.cpp](../src/Platform/Esp/Helpers/WebServer/Endpoints/AppWebSocketEndpoint.cpp) |
| Inflate, chunk, complete writes and close | [WebSocketAppTransfer.hpp](../src/Helpers/WebServer/WebSocketAppTransfer.hpp) |
| Progress, timeout, validation and replacement | [bootloader.js](../webapp/bootloader.js) |
| Mount Preact and return cleanup | [index.jsx](../webapp/app/src/index.jsx) |
| Stored NAC startup loader | [loader.js](../webapp/app/src/setup/loader.js) |
