# Handoff: Setup page redesign (2026-10-15)

Context for the next agent. Read `AGENTS.md`, `app/AGENTS.md` and `SETUP_PAGE.md` first. This file records what was done, why, and what is open.

## Goal from the user

The firmware ships three web pages in `data/`: `index.html` (setup), `dashboard.html` and `telecoding.html`, also served by IIS at `http://localhost/nacdata/`. The user wants the setup page to work in the NAC browser over WebSocket (Qt5WebKit 5.5: ES5, no XHR, tap-only, no swipe), on phones and on desktop browsers, with the same pages everywhere. A previous agent's Setup page (88 px cards, whole-card paging, Previous/Next buttons, separate Help/Message views) was rejected by the user as clunky in both UX and design. This session replaced it.

The firmware's AJAX calls are to become WebSocket commands. The user's idea is thin wrappers that carry a direction (GET/POST) plus data, with the server calling the same internal handlers as the HTTP routes. **The protocol is not agreed yet; the user said "we will discuss that later".**

## What was built

### UI (`app/src/pages/SetupPage.jsx`)
- One responsive layout:
  - Under 900 px wide (NAC SD, phones): section list → section detail. From 600 px the list is a 2-column grid, so all sections fit on 800 × 363.
  - At 900 px and wider (NAC HD 1280 × 582, WHD 1280 × 620, desktop): sidebar of sections next to the detail.
  - Width is measured from the root element, falling back to `window.innerWidth`, because the loader mounts into a detached container.
- **Top bar:** back (CSS chevron), title, status line (`data-testid="setup-status"`: demo/progress/result), and while there are edits a chip ("N unsaved" / "N to fix", opens Review) plus Save.
- **Rows:** label and help on the left, control on the right. Under 560 px, wide controls (`st-stack`) move below the label.
  - Booleans: switch (`role="switch"`); the whole row toggles.
  - At most 4 options with ≤ 40 characters of labels in total: segmented buttons (`aria-pressed`).
  - Longer option lists: a button that opens the `pick` overlay, a full-view grid of options.
  - Numbers: −/+ stepper with a text input; limits come from `schema.ranges`, default minimum 0 and no maximum.
  - Arrays (parking distances): a header row plus one stepper row per element, with paths like `AAS_REAR_DISTANCES.0`.
  - VIN is upper-cased and stored as a byte array. Paths containing `PASSWORD` use `type=password`.
- **Markers:** changed rows get `st-changed` (blue inset edge). Validation errors replace the help text in red.
- **Overlays** (they replace the main content, and the bar back button closes them):
  - `pick`: option picker.
  - `review`: issues (tap to jump to the section) and changes as `old → new`, with Discard (confirmed) and Save.
  - `leave`: Save and leave / Discard and leave / Keep editing.
  - `confirm`: generic confirmation, with an optional `back` overlay to return to.
  - `json`: backup and restore through a textarea; number arrays stay on one line.
- **Section actions:** fields starting with `@` in the schema render as action rows:
  - `@readVin`: confirm, then save first if dirty, then `GET getVin {radioType}`, then reload (same order as the firmware page).
  - `@rtc`: clock display, advanced locally once a second only while Clock is open. No polling.
  - `@syncTime`, `@manualTime`: `YYYY-MM-DD HH:MM[:SS]`, with the date validated.
  - `@firmware`, `@reload`, `@restart` (confirmed), `@backup`.
  - `@update` is disabled ("Not available over this connection yet").
- Rows are rendered with plain function calls (`row()`, `field()`, `action()`), not nested components, so inputs keep focus. `change()` uses a functional `setDraft`.
- All bridge requests are tracked and cancelled on unmount; late callbacks are ignored. Nothing is retried automatically.

### Supporting files
- `app/src/components/Scroller.jsx`: native `overflow-y:auto` scrolling with the native scrollbar hidden, plus a ▲/▼ rail (`.sc-rail`, CSS triangles) shown only on overflow. Paging keeps 56 px of overlap, and `resetKey` scrolls back to the top when the view changes. Setup only; the other pages still use `TapPanel`.
- `app/src/setup/model.js`:
  - `sections()` returns schema sections plus `additional` ("Other settings"), inserted before `device`; sections marked `always` show even with no data fields.
  - `visible()` copies the firmware's `updateConditionalSections()`. Clock *fields* (`HAS_RTC`, `SEND_TIME`) are now conditional, but the Clock *section* always shows.
  - `validate()` returns `[{path, message}]`, covering ranges, VIN, arrays and unsupported options.
  - `changes(saved, draft)`, `display()` (option labels, units, masked password), `range()`.
  - `options()` maps index-valued string lists to `{value, label}`.
  - `parseDraft()` is the backup import and keeps the firmware-owned `SUPPORTED_*` values.
- `app/src/setup/schema.json`:
  - Sections: protocol, vehicle, behavior, parking-distances, aee2010-display, clock (`always`), wifi, device (`always`).
  - `options` are index-valued label arrays.
  - `labels` are either `"Label"` or `["Label", "help"]`.
  - Also `ranges`, `units` and the `sample` configuration (synthetic VIN).
- `app/src/setup/bridge.js`: the bridge contract and `createDemoBridge(delay = 250)`, an in-memory implementation of `GET config.json`, `POST config`, `GET/POST time`, `GET reboot` and `GET getVin`. The demo VIN read sets `VF3DEMVNX00000042`.
- `app/src/setup/styles.js`: Setup and Scroller CSS, appended after the base styles in `app/src/styles.js`. Selectors are `.st…`/`.sc…` without the `.nac-app` prefix. Layout is block, inline-block and table only. The old `.setup-*` CSS was removed except `.setup-shell`, which Dashboard and Telecoding still use.
- `app/src/App.jsx`: Setup renders full-screen with no app header or TapPanel, via `<SetupPage bridge onExit>`. The bridge is `platform.bridge || createDemoBridge()`, created once per app run.

### Bridge contract (for the WebSocket work)
```
bridge.request(method, path, data, done) -> cancel
done(error, data)  // called at most once, never after cancel()
bridge.demo === true  // shows the "Demo bridge · not connected to a device" status
```

| Operation | Method/path | Data | Reply |
|---|---|---|---|
| Read config | `GET config.json` | – | config object |
| Save config | `POST config` | full config | – |
| Read clock | `GET time` | – | `year, month, day, hour, minute, second, firmware_version` |
| Set clock | `POST time` | the same date/time fields | – |
| Restart | `GET reboot` | – | – |
| Read VIN | `GET getVin` | `{radioType}` (a query parameter in HTTP) | – |
| OTA update | `POST /api/update` | raw binary | **not wired** |

To go live, implement `request()` over WebSocket in `app/src/platform.js` (short-lived sockets as with reports, or one per request: the PowerShell listener is serial). Expose it as `platform.bridge`, and add a server or firmware handler. Still to agree with the user: request IDs, ACK/error shape, timeouts, cancellation, payload limits, binary framing for OTA, and reconnect after reboot.

### Build changes (affect the whole app)
In `app/webpack.config.js`:
- `@babel/preset-react` uses `pragma: 'h', pragmaFrag: 'Fragment'`, with `webpack.ProvidePlugin({h, Fragment})` from `preact`. Source files do not import `h`.
- `@babel/preset-env` uses `loose: true`, which removes the Symbol.iterator destructuring helpers. **Never spread or destructure Sets, strings or NodeLists.** The current source has no spreads or for-of loops.
- Result: the bundle dropped from 129,730 to **118,731 bytes**. The limit is 131,072, enforced by `app/check-bundle.cjs` and by the guard in `http-sys-websocket-app-server.ps1`. That is a server guard, not a NAC limit.
- All tests for the other pages still pass with these settings.

### Tests (`app/app.test.cjs`)
- The old Setup tests and their `setupGroup`/`setupField` helpers were removed.
- Added an `until()` poll helper (the demo bridge replies after a delay) and a `setup(b, width)` helper that sets `window.innerWidth`.
- New tests:
  - Load and save through the bridge, including visibility rules.
  - List/sidebar switching on resize and the leave guard.
  - Validation, review and backup round-trip.
  - Clock, VIN and restart actions.
  - Unit tests for `model.js`, loaded through Babel and `vm` like the Telecoding test. Compare values with `plain()` because arrays from the VM context have a different prototype.
  - The Scroller rail.
- The `index.html` preview test now checks for "Demo bridge" and leaves Setup through `.st-back`.
- Status: 36 pass, 1 fail. **Pre-existing, unrelated failure:** "Telecoding validates definitions…" expects `/mask/` but the message is "Masks need 1 to 24 binary digits…". Fix the case in the regex or in the message.

### Docs updated
- `SETUP_PAGE.md`: fully rewritten (layout, controls, sections, save flow, bridge contract, files, checks).
- `AGENTS.md`, `app/AGENTS.md`, `README.md`: Setup and touch-layout paragraphs, plus the build notes.
- Markdown files and `app/app.test.cjs` use **CRLF** line endings; JS/JSX/JSON use LF. Keep it that way.

## Verification done
- PC Chromium screenshots (Playwright) at 800 × 363, 1280 × 582, 1280 × 620, 390 × 760 and 1440 × 860: list, detail, picker, review, leave, clock, device, backup and parking views, all with no console errors. An overview image was given to the user (`setup-redesign.png`, not in the repo).
- **Not verified on a real NAC.** Still to check there:
  - Tap-only reach to the last row of every section at 800 × 363.
  - Rendering of `display:table` rows, `box-shadow` and `-webkit-transform` chevrons in QtWebKit 5.5.
  - Keyboard open/close and value retention for the VIN, Wi-Fi and manual time inputs (older firmware clears prefilled inputs on focus).
  - Whether `overflow:auto` shows a scrollbar there.

## Environment notes (for cloud agents)
- No npm registry access in the cloud container. Dependencies were installed by staging tarballs from the user's `C:\GIT\Web\NACSocket\.npm-cache\_cacache\content-v2` (paths derived from the `package-lock.json` integrity hashes) and extracting them into `node_modules`. `npm ci` works normally on the user's PC.
- There was no shell on the user's PC, only file stage/commit. The user builds with `npm.cmd run build` and tests with `npm.cmd test`. `app/dist/app.js` is committed and was rebuilt.

## Suggested next steps
1. Agree the WebSocket command envelope with the user, then implement `platform.bridge` and the server/firmware side. Keep the page unchanged.
2. Apply the same design system (top bar, rows, Scroller, list/sidebar) to Dashboard (`data/dashboard.html`) and Telecoding (`data/telecoding.html`), which still use the older card/paging UI and `.setup-shell`.
3. Decide on OTA upload over WebSocket, or desktop-only HTTP.
4. Fix the pre-existing Telecoding test.
