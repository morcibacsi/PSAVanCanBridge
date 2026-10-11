# Repository Guidelines

## Project Structure & Module Organization

This repository contains a small NAC browser diagnostics application:

- `websocket-app.js`: ES5 browser UI, native bridge inspection, reload handling, and report uploads.
- `http-sys-websocket-app-server.ps1`: Windows HTTP.sys listener that serves JavaScript and saves reports.
- `PORT80_HEX_APP.md`: device setup, calibration URL, and operational instructions.

Generated reports go to `../browser-evidence/live-reports/` relative to the server script by default. The modular framework now lives alongside the original sample:

- `bootloader.js`: framework runtime and default initial WebSocket payload.
- `app-config.json`: page IDs and initial page.
- `resources.json`: server resource allowlist.
- `pages/`: ES5 page modules and optional HTML templates.
- `FRAMEWORK.md`: page contract, protocol, setup, and validation guide.
- `check-framework.js` and `check-server.ps1`: dependency-free PC checks.

The original `websocket-app.js` remains available as a legacy standalone application.

## Build, Test, and Development Commands

The original ES5 pages need no compilation. The Preact POC includes a ready-built bundle; editing its JSX requires `npm.cmd ci` once and `npm.cmd run build` or `npm.cmd run watch`. From the repository root, run the server in an elevated Windows PowerShell window:

```powershell
.\http-sys-websocket-app-server.ps1 -Prefix http://0xc0a86403:80/a/
```

This starts the listener matching the browser application's hardcoded WebSocket address. The PC must use `192.168.100.3`. Open `http://0xc0a86403/a/` in a PC browser for a smoke check; follow the setup notes for NAC calibration.

Serving the hexadecimal prefix also registers its dotted-address alias for PC browsers. For non-elevated serving, reserve both prefixes explicitly for the current account. Use the same command with `-Action Reserve -Prefix <prefix>` to reserve each prefix, or `-Action RemoveReservation -Prefix <prefix>` to remove that individual reservation; both require elevation. Stop the server with Ctrl+C. After editing JavaScript, tap **Reload app** to fetch current code without restarting the server.

## Coding Style & Naming Conventions

Use four-space indentation. JavaScript uses strict mode, semicolons, single-quoted strings, `var`, and camelCase names. Preserve ES5 compatibility and inline-block layout for the older NAC browser; modern syntax in capability probes must remain inside strings.

PowerShell uses PascalCase parameters and Verb-Noun function names, such as `Receive-NacReport`. Preserve explicit resource cleanup and input validation. No formatter or linter is configured.

## Testing Guidelines

No external test framework or coverage threshold is configured. Run `node check-framework.js` for simulated DOM/WebSocket behavior and `powershell -NoProfile -ExecutionPolicy Bypass -File check-server.ps1` for actual local HTTP.sys transfers and synthetic report saving. The latter may need an elevated session; it changes no URL reservations. Execution policy is changed only for that process. Parse changed PowerShell scripts and check JavaScript syntax as appropriate.

Manually verify initial loading, reload success, connection failure, timeout, and recovery after a failed update. Confirm report uploads show **Saved on PC**, log `REPORT SAVED`, and produce `latest.txt`. Validate browser compatibility and layout on the NAC device. PC checks do not establish NAC compatibility. Document checks and results in the pull request.

## Framework Rules

Read `FRAMEWORK.md` before changing the runtime or adding pages. Preserve the exact calibration URL and initial executable bootloader transfer. Subsequent resources are JSON data envelopes fetched through framework-owned, short-lived WebSockets. Do not use HTTP fetches, relative network URLs, browser history, or native navigation calls. The listener is serial: persistent resource sockets can block later requests.

Register each page with `NacApp.register({id, title, mount, unmount})`; `unmount` is optional. This notation describes the contract, not ES6 property shorthand. Use explicit ES5 properties in actual code. Mount synchronously into the supplied detached container. Use `this` for fresh instance state and `context.params`, `context.template`, `context.navigate`, `context.replace`, `context.back`, `context.canGoBack`, and `context.reload` for framework behavior. Do not mutate the document body or another page's DOM.

Register cleanup immediately through `context.onCleanup(function () { ... });` for timers, event handlers, and requests. Use `context.services.openSocket` for page sockets; the framework closes these when the page leaves. Optional `unmount` runs with the same instance as `mount`, including after partial mount failures. Keep cleanup safe after partial initialization.

Add every page to `app-config.json` and every resource to `resources.json`. Modules and templates must stay inside the repository directory; links and arbitrary paths are not served. Keep templates free of scripts and inline event handlers. Render parameters and report text through `textContent` rather than injecting them into HTML.

Use only ES5 in the loader and original pages: no modules, arrow functions, classes, template literals, destructuring, spread, `let`, `const`, promises, or async/await. Use callbacks and feature checks for uncertain browser APIs. The user-authorized `preact-poc/` subtree is the exception for modern JSX source and build dependencies; read its `AGENTS.md`, and keep its emitted bundle ES5. Do not add further dependencies or build systems without a task-specific reason. Use block/inline-block layout, simple scoped selectors, explicit spacing, wrapping, and touch-friendly buttons. Do not rely on flexbox, grid, CSS variables, or modern selectors. Preserve existing string-contained capability probes.

XHR does not work on the NAC. All new browser network traffic must use WebSocket: code, templates, data, styles, and other assets. Do not use fetch/XHR, HTTP-based code splitting, CDNs, external fonts/images/styles, or development-server HMR. The existing legacy factory-source export is an unsupported XHR attempt, not a pattern for new code. Embed assets or serve them through the WebSocket protocol. Development-PC package installation is separate from browser traffic.

The Preact POC lives in `preact-poc/src/`, with its included built output in `preact-poc/dist/`. It is reached using Home's Preact POC button. Run `npm.cmd test` for its build, ES5/artifact checks, existing framework checks, and built-app DOM/WebSocket behavior checks. See `preact-poc/README.md` for device checks.

Navigation uses a private stack of JSON parameter snapshots. Back on the initial page does nothing; revisits mount fresh instances and reset local page state. Loaded resources are cached until reload or a relevant failure. Ignore overlapping navigation requests. Validate and mount the destination before removing the current page; failure must not alter history. Reload stages a new runtime, resets to the initial page on success, and keeps the current runtime after ordinary load/evaluation/mount failures. Do not claim rollback of arbitrary executed script side effects.

Preserve native bridge restrictions, report acknowledgements, report size limits, export filename allowlists, timeouts, and explicit cleanup. Separate device-verified facts from assumptions and simulated PC results in documentation.

## Commit & Pull Request Guidelines

There is no commit history establishing a convention. Use concise, imperative subjects, such as `Fix reload timeout recovery`. Keep changes focused. Pull requests should describe behavior changes, relevant setup assumptions, and validation; link issues when applicable and include screenshots for UI changes.

## Security & Configuration

The loader executes received JavaScript over unencrypted WebSocket connections. Use a trusted local network. Preserve report size limits and export filename allowlists. Review generated device reports and exported sources before committing them, and avoid adding native bridge calls beyond the existing inspection and device-info behavior without documenting their effects.
