# Preact proof of concept for NAC

A small React-style component app compiled with Preact 10.x, Babel and webpack. The existing NAC bootloader fetches the single built script over WebSocket. CSS and Preact are included; the browser makes no XHR, fetch, CDN, stylesheet, image, or JavaScript-module requests.

## Try it now

The built bundle is included in `dist/preact-poc.js`, so you can use the POC immediately without installing development tools.

1. Start the existing server from the repository root in elevated PowerShell:

   ```powershell
   .\http-sys-websocket-app-server.ps1 -Prefix http://0xc0a86403:80/a/
   ```

2. Open `http://192.168.100.3/a/` on the PC, or start the NAC with its existing calibration URL. If already loaded, tap **Reload app** to fetch the updated Home page and configuration. No server restart is required solely for adding this POC.
3. On Home, tap **Preact POC**.
4. Edit the name, tap **Add one**, then **Open details**. The name and count carry over; the seconds counter updates on the Details page.
5. Tap **Back to counter**. Your count stays; opening Details again starts its timer at zero.
6. Tap **Save POC report on PC** from Details. Success shows **Saved on PC**. The server logs `REPORT SAVED` and updates `latest.txt` in its configured report directory. The POC sends your typed name, counter, and user agent; it calls no native bridges. The unchanged server default is `../browser-evidence/live-reports` relative to the server script.
7. Use the outer **Back** button or **Exit POC** to leave the whole POC. Returning mounts a fresh app with the default name/count. **Reload app** clears runtime caches and returns to framework Home.

The existing calibration URL is unchanged:

```text
data:text/html,<body onload=new(WebSocket)('ws://0xc0a86403/a').onmessage=function(e){eval(e.data)}>
```

This POC is an additional module. The existing Example and Diagnostics pages still exist. The legacy factory-source export uses XHR and cannot be relied on with this browser restriction; the POC does not use it.

## Edit and build

From the repository root, with Node.js and npm on the development PC:

```powershell
npm.cmd ci
npm.cmd run build
```

For automatic local rebuilds:

```powershell
npm.cmd run watch
```

After a successful rebuild, tap **Reload app**, then open **Preact POC**. Watch mode writes files locally; it does not connect the NAC to an HTTP development server or enable HMR. Run `npm.cmd run build` or `npm.cmd test` to perform the additional generated-bundle checks before device testing.

| File | Purpose |
| --- | --- |
| `src/App.jsx` | JSX counter/details views, controlled input, hooks and local navigation |
| `src/platform.js` | Callback-based WebSocket report service with timeout and cancellation |
| `src/styles.js` | Scoped conservative CSS included as a string |
| `src/index.jsx` | Small adapter to the existing loader's mount/cleanup contract |
| `webpack.config.js` | React-to-Preact aliases, dependency transpilation, one ES5 bundle |
| `dist/preact-poc.js` | Generated file served as `page-preact-poc` |
| `poc.test.cjs` | Built-artifact behavior checks using the actual bootloader |

Developers write ordinary JSX, props, state, and hooks, importing from `react`. The build substitutes `preact/compat`; this is not the actual React runtime and not every React package is interchangeable. Keep dependencies pinned and review their runtime requirements before adding them. The source can use modern syntax, but emitted code must parse as ES5. No syntax target alone proves browser API compatibility.

The two views are deliberately local state navigation rather than a full routing dependency. A larger application can evaluate a compatible in-memory router after this POC passes on the NAC. Both views are already in the same WebSocket-delivered bundle, so changing views performs no network request.

## Checks and remaining NAC work

```powershell
npm.cmd test
powershell -NoProfile -ExecutionPolicy Bypass -File .\check-server.ps1
```

Checks performed:

- The generated bundle, including dependencies and webpack runtime, parses as ES5 and is about 25 KB, below the existing 128 KiB resource limit.
- The artifact check rejects XHR/fetch/importScripts identifiers, external source maps, and additional executable/style chunks.
- Built-artifact tests passed loading through the real bootloader, reactive input/counter updates, navigation, state persistence/reset, effect cleanup, report acknowledgement/error/early close/malformed reply/timeout/retry, cancellation on exit, and reload. The simulated browser disables fetch, XHR, Promise, requestAnimationFrame, Map, Set, and Symbol to check this POC's basic feature requirements and timer fallback scheduler.
- Windows HTTP.sys checks passed serving the compiled bundle through the real resource endpoint and existing report saving.
- A modern PC browser smoke check passed live WebSocket loading, name/counter updates, Details navigation, timer updates, and a real **Saved on PC** acknowledgement.

Still test on the NAC: startup and Preact rendering; controlled input and touch buttons; counter/details/Back state; timer cleanup; layout and wrapping; report success and disconnect/retry; Reload app recovery. No NAC validation has been performed. This POC introduces no new native methods or CSS layout requirements.
