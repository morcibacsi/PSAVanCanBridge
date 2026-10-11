# NAC modular framework: first implementation

Plain ES5 JavaScript and optional HTML templates, served directly from disk. No build step or runtime dependency is required. This implementation uses conservative browser APIs and block/inline-block layouts; actual NAC compatibility still needs device validation.

An additional [Preact proof of concept](preact-poc/README.md) is available through Home's **Preact POC** button. Its included bundle runs immediately; only editing its React-style JSX requires a build. The bootloader and original pages remain plain ES5. All new browser network traffic must use WebSocket because XHR is unavailable on the NAC.

## Start the application

The PC must use `192.168.100.3`. Start the listener from an elevated Windows PowerShell window:

```powershell
.\http-sys-websocket-app-server.ps1 -Prefix http://0xc0a86403:80/a/
```

Open `http://0xc0a86403/a/` or `http://192.168.100.3/a/` for the PC smoke page. PC browsers normalize the hexadecimal host to its dotted form in the HTTP Host header. When serving a hexadecimal prefix, the listener registers the corresponding dotted prefix as well, including the same port and path. The console prints `PC ALIAS`. This preserves the NAC's hexadecimal Host header while accepting PC requests. Other prefixes are used as supplied.

Reservation actions still affect only the explicitly supplied `-Prefix`. To serve without elevation, reserve both address forms for the same account from an elevated session: run `-Action Reserve -Prefix http://0xc0a86403:80/a/` and `-Action Reserve -Prefix http://192.168.100.3:80/a/`. Removing a reservation likewise requires an explicit command for each form. See [device setup](PORT80_HEX_APP.md).

Keep the existing exact 100-byte ASCII calibration URL:

```text
data:text/html,<body onload=new(WebSocket)('ws://0xc0a86403/a').onmessage=function(e){eval(e.data)}>
```

The original socket receives only `bootloader.js` as executable text and closes. The bootloader creates its shell, requests configuration, then loads and mounts the initial page over new sockets. Configuration and page requests are JSON envelopes handled as data. The bootloader does not use HTTP requests or the `data:` page's origin to find modules.

If the legacy diagnostics app is already loaded, its existing **Reload app** button can fetch the framework. The first installation still requires the existing calibration/fresh-page procedure. The original standalone application is preserved and can be served explicitly:

```powershell
.\http-sys-websocket-app-server.ps1 -AppScript .\websocket-app.js -Prefix http://0xc0a86403:80/a/
```

Stop and restart the listener only when changing server code or startup parameters. Normal bootloader, configuration, module, and template edits need no restart: use **Reload app** to clear the client cache.

## Files and resource mapping

| File | Role |
| --- | --- |
| `bootloader.js` | Shell, loader, registration, navigation, cleanup, and staged reload |
| `app-config.json` | Initial page and page-to-resource mappings |
| `resources.json` | Server allowlist mapping resource IDs to files and types |
| `pages/home.js` | Home with Example and Diagnostics buttons |
| `pages/example.js`, `pages/example.html` | Parameters, HTML template, Back, and timer cleanup |
| `pages/diagnostics.js` | Existing diagnostics adapted to a page container and cleanup scope |
| `websocket-app.js` | Preserved original standalone diagnostics |

The server reads the resource allowlist on each request. Resource IDs are lowercase, start with a letter, and contain letters, digits, or hyphens, up to 64 characters. Paths must resolve inside the repository directory and may not traverse links. Only `js`, `html`, and `json` resource types are accepted.

## Page contract

Each script explicitly registers one page. It executes with the candidate framework's `NacApp` passed as a local binding, so staged reload does not overwrite the active global registry.

```javascript
NacApp.register({
    id: 'hello',
    title: 'Hello',
    mount: function (container, context) {
        'use strict';
        var heading = document.createElement('h1');
        var back = document.createElement('button');
        heading.textContent = 'Hello, ' + (context.params.name || 'visitor');
        back.textContent = 'Back';
        back.onclick = context.back;
        back.disabled = !context.canGoBack();
        container.appendChild(heading);
        container.appendChild(back);
        context.onCleanup(function () { back.onclick = null; });
    }
});
```

`id`, string `title`, and function `mount` are required. An optional function `unmount()` is called when leaving the page, including after a partially failed mount. Both run with the same fresh `this` instance, which can hold instance state. Put mutable page state inside `mount` or on `this`; module-level mutable state persists with the cached definition.

Mount is synchronous and runs in a detached container. Use it to construct the UI, not to measure final screen geometry. It must not clear the body or write outside its container. Mount-time navigation is ignored while a transition is in progress. Register cleanup immediately after creating a resource so partial mount failures can release it.

| Context member | Meaning |
| --- | --- |
| `params` | Fresh JSON copy of the destination's parameter snapshot |
| `template` | Optional template text, or an empty string |
| `navigate(id, params)` | Push a destination onto the stack |
| `replace(id, params)` | Replace the current entry; create an entry if empty |
| `back()` | Return to the previous entry |
| `canGoBack()` | Whether the destination/current page has an earlier entry |
| `reload()` | Fetch a new bootloader and restart at the configured initial page |
| `onCleanup(fn)` | Register cleanup; callbacks run in reverse order |
| `services.openSocket(query)` | Open a socket on the framework endpoint and close/detach its handlers on page cleanup |

Page code sets its socket's handlers and any timeout it needs. The shared socket service manages lifetime, not an arbitrary application protocol. Native report upload logic stays in the diagnostics page. Register timer cancellation and DOM handler removal using `onCleanup`. Do not introduce XHR or fetch; the legacy factory-source export's XHR attempts are unsupported on the NAC. Cleanup callbacks still run if optional `unmount` throws; the shell reports cleanup warnings during normal navigation.

Templates are trusted application markup. Assign `context.template` to the supplied container's `innerHTML`, then find elements with simple scoped selectors and attach behavior in JavaScript. Templates must contain no scripts or inline event handlers. They are not sanitized by the runtime. Use `textContent` for parameters, report content, and other dynamic text. Avoid global element IDs and document-wide selectors.

## Add a page

1. Create `pages/hello.js` using the registration example above.
2. Add `"page-hello": {"file": "pages/hello.js", "type": "js"}` to `resources.json`.
3. Add `"hello": {"script": "page-hello"}` under `pages` in `app-config.json`.
4. For a template, create `pages/hello.html`, allowlist it as `template-hello` with type `html`, and add `"template": "template-hello"` to the page configuration.
5. Add a button calling `context.navigate('hello', {name: 'NAC'})` to an existing page.
6. Tap **Reload app**, navigate to the new page, and verify Back and cleanup.

There is no automatic discovery or dependency graph. Use simple standalone modules; place genuinely shared behavior in the runtime/context rather than duplicating it across pages. Read the repository's [Codex guidance](AGENTS.md) before changing the contract.

## Navigation and recovery

The framework owns its history; browser history and native `Navigation` are unused. Back at the initial entry is a no-op and the shell button is disabled. Home pushes the initial page like any other navigation action. Repeated/overlapping navigation and reload requests are ignored while work is in progress.

Parameters must be JSON serializable. History keeps a separate snapshot so mutation of `context.params` does not change the stored entry. Back restores the parameters, but mounts a fresh instance: local controls and counters reset. Loaded source, definitions, and templates remain cached until reload. Registry entries are committed only after successful evaluation and required registration. An evaluation failure removes the source cache; a mount failure also invalidates that page's definition, script, and template so Retry can fetch corrected files.

The destination is loaded and mounted before the current page is removed. Unknown pages, missing resources, malformed responses, timeout, close, evaluation, registration, and mount failures leave the current page and history in place. The shell offers Retry. Initial startup failures also offer Retry.

Reload stages a separate shell/runtime and fetches a fresh configuration and initial page. Successful reload disposes the old page and runtime, clears old caches/history, and opens the configured initial page. Ordinary update failures retain the previous runtime and re-enable retry. The old page's timers remain active while a replacement is prepared.

This is not transactional JavaScript isolation. A module or bootloader that changes global objects, accesses native bridges, or causes other external side effects cannot be fully rolled back. Keep page code within its container/context contract. Errors in later asynchronous page callbacks are the page's responsibility; report them locally and clean up appropriately.

## WebSocket protocol and limits

Each request uses a separate socket. A resource request places the ID in the handshake URL: `ws://0xc0a86403/a?resource=page-home`. No request-body message is needed. The serial HTTP.sys listener sends one complete text message, closes normally, and handles the next connection. WebSocket frames may be fragmented; the browser delivers a complete message event.

Success response:

```json
{"ok":true,"id":"page-home","type":"js","content":"NacApp.register(...);"}
```

Error response:

```json
{"ok":false,"id":"missing","error":"Resource unavailable. Check the PC server log and resource mapping."}
```

The client checks ID, type, and content before parsing configuration or evaluating a module. Detailed server-side file errors go to the PC log rather than exposing filesystem paths in resource replies.

- Initial bootloader: at most 64 KiB encoded bytes.
- Resource mapping: at most 64 KiB on disk.
- Individual resource: at most 128 KiB UTF-8 bytes.
- Encoded resource reply: at most 512 KiB UTF-8 bytes. Client replies are also bounded to 512K characters.
- Framework transfer timeout: 15 seconds. Server transfer/close timeout: 5 seconds.
- Reports retain the existing 128 KiB ordinary-report limit, 4 MiB export-transfer limit, and export filename allowlist.

Report uploads continue through `?report=1` using the existing client JSON message and acknowledgement. Diagnostics still show **Saved on PC**, the listener logs `REPORT SAVED`, and `../browser-evidence/live-reports/latest.txt` relative to the server script is updated by default. No new native bridge methods were introduced.

Use this unencrypted loader only on the existing trusted local network. The resource allowlist restricts files, not who can connect; this first version adds no authentication.

## Verification

Run the dependency-free PC checks:

```powershell
node .\check-framework.js
powershell -NoProfile -ExecutionPolicy Bypass -File .\check-server.ps1
```

The server check uses `localhost:18765` by default, changes no reservations, and deletes its synthetic reports from a unique temporary directory. Run it elevated if HTTP.sys denies the local prefix. To verify the hexadecimal/dotted alias on a PC configured as `192.168.100.3`, run it with `-HostName 0xc0a86403`; this uses port 18765 and does not interrupt the port-80 application. Its HTTP page is inspected as markup, not executed by a browser.

Checks performed for the first implementation:

- JavaScript syntax and PowerShell parsing passed.
- Mock DOM/WebSocket checks passed startup, navigation, Back, replace, parameter restoration, fresh instances, source caching, timer/socket cleanup, report acknowledgement UI, ignored overlapping navigation, missing pages, malformed responses, connection error/early close/timeout, failed evaluation, missing/duplicate registration, partial mount cleanup, template failure, Retry, and successful/failed reload.
- Real Windows HTTP.sys WebSocket checks passed the PC smoke-page response, bootloader contents, every mapped resource, invalid/unknown IDs, report acknowledgement, `latest.txt`, and `REPORT SAVED` logging.

The mock DOM is intentionally limited; it does not check browser layout or prove ES5 parser compatibility. No NAC device checks or visual browser checks were performed.

Still validate on the NAC: first startup; touch layout and wrapping; both navigation buttons; parameters and timer reset; diagnostics and capability inventory; successful report saving; server disconnect/timeout/recovery; corrected modules after failure; successful and failed reload; factory-source export cleanup when leaving the page. Confirm uncertain APIs against actual capability reports before expanding the framework.
