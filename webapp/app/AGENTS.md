# Preact app guidelines

Use React-style functional components and hooks; `react` and `react-dom` imports are aliased to `preact/compat`. Keep pages in `src/pages/`. Home selects Car status, Reload app or Diagnostics; each returns to Home using component state.

Source can use JSX, `const`, `let`, imports and arrows. Webpack/Babel transpiles source and dependencies into one ES5 bundle. Avoid APIs requiring Promise, Map, Set, Symbol or other modern runtime support. Use callbacks for WebSocket operations. Preserve the ES5 target, no split chunks, embedded styles and `NacApplication` entry point. Do not add HMR or external browser assets.

`src/index.jsx` exports `mount(container, boot)`, rendering into the detached container and returning synchronous cleanup. The boot object exposes `endpoint` and `reload(callback)`. `src/platform.js` owns report connections, timers and cancellation. Cancel page requests on unmount, ignore late callbacks and dispose app resources on replacement. Do not replace the document body from components.

The local testing file `carstate.html` loads the same bundle directly and calls `mountCarStatus(container)`, rendering only the Car status page without app navigation, bootloader, platform transport or mocks. Keep this direct script load confined to the local testing HTML; the NAC calibration transport remains WebSocket-only.

Keep diagnostics collection in `src/diagnostics.js` and UI in `src/pages/DiagnosticsPage.jsx`. Preserve the three allowed device-info getters and report kinds. Retry the captured report payload rather than recollecting native data. Export accessible wrapper text through the server filename allowlist.

Keep the Car status read-only API list in `src/carStatus.js` and UI in `src/pages/CarStatusPage.jsx`. The seven approved getters are listed in the root instructions. Read only on explicit Refresh status, preserve the bridge receiver and isolate each failed read. Do not upload these readings, poll in the background or invoke native calls while mounting the detached app. Missing/invalid readings must not appear as zero. Mileage and both range APIs return km regardless of `Device.GetDistanceUnit`.

Use four-space indentation, semicolons and single quotes for JavaScript. Embed CSS scoped to `.nac-app`; use block/inline-block layout and simple selectors. Keep report text in JSX text children. Build with `npm.cmd run build`, validate with `npm.cmd test`, and include updated `dist/app.js`. Test NAC separately.
