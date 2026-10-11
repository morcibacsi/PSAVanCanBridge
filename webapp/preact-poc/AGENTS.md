# Preact POC development

This subtree is the user-authorized exception to the repository's no-build/ES5-source rule. Write conventional React-style JSX components in `src/`, with modern JavaScript, explicit imports, props, state, and hooks. The build aliases `react` and `react-dom` to Preact 10.x. Do not introduce APIs exclusive to newer React versions or upgrade to Preact 11 without device validation.

The browser output must remain ES5. Babel processes source and dependencies; webpack targets ES5 and Terser emits ES5. Run `npm test` from the repository root after changing the POC. Keep the lockfile and committed `dist/preact-poc.js` current, so the POC can run immediately without npm on the device. Never hand-edit generated output. `npm run watch` rebuilds locally; NAC refresh remains the framework's Reload app button.

All browser network traffic must use WebSocket. XHR does not work on the NAC. Do not use `fetch`, XMLHttpRequest, HTTP-loaded scripts/styles/images/fonts, CDNs, dynamic import, automatic code splitting, service workers, or development-server HMR. Node/npm registry requests on the development PC are separate from browser runtime traffic. Bundle Preact, markup, and CSS into one script and keep it under the existing 128 KiB resource limit.

The only bridge to the framework is `src/index.jsx`: it registers one `preact-poc` module, mounts the app in the supplied container, and unmounts it through `context.onCleanup`. Page components must not reference `NacApp`, create sockets directly, manipulate the body, or call native bridges. Put transport in `src/platform.js`, use the existing report protocol, and ensure unmount cancels pending callbacks, sockets, and timeouts. Use effect cleanup for page timers.

Keep CSS scoped under `.nac-poc`, with block/inline-block layout, wrapping and touch-friendly controls. Avoid flexbox, grid, CSS variables, and modern selectors. JSX escapes text; do not add HTML injection for parameters or reports.

The POC has two component views inside a single framework module, with in-memory navigation. Counter/name state persists while moving between these views, but resets when the entire POC module is remounted. The details timer resets on every visit and stops on exit. The outer framework Back button leaves the POC. This is deliberately a small experiment, not a replacement router or a migration of diagnostics.

PC tests must execute the built artifact through the actual bootloader with fetch/XHR disabled, and cover reactive input, counter state, Back, effect cleanup, report acknowledgement/failure/retry, pending-report cancellation, and reload. ES5 syntax checks and modern-PC browser checks do not establish compatibility with `Qt5WebKit.so.5.5.0`; report NAC validation separately.
