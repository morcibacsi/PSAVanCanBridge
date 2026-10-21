# Handoff: NAC app section with a start-up loader mode

Status: planned and approved by the user, not implemented. Nothing in the working tree belongs to this task yet.

## Goal

Add a second start-up mode to Setup → **NAC app**, keeping the current one:

- **Direct** (default, unchanged): the bridge writes the tap-to-load start-up URL (`URL_PSA`). One write, one NAC restart.
- **With loader** (new): the NAC shows its own "Loading…" screen at start-up and retries until the bridge's page arrives, so there is no white screen and no tap. The loader is stored in the NAC's `System.Settings` store; `URL_PSA` holds a short bootstrap that starts it with the bridge address.

Device findings, the proof of concept and the constraints (100-byte `URL_PSA` limit, ES5 only/no backticks, save durability caveats) are in the user's research:

- `C:\GIT\NAC_RE_codex_prompt\analysis\LAUNCHER-INSTALL-AND-ROADMAP.md`
- `C:\GIT\NAC_RE_codex_prompt\investigation\experiments\EXP-0091.md`
- `C:\GIT\NAC_RE_codex_prompt\analysis\standalone-app\nac-loader.js` (proof of concept)

Only the webapp and the firmware may do this; no external tools.

## Agreed user flow (With loader)

A guided three-step list; only the next step's button is enabled, and each step says when a NAC restart is needed (**Restart NAC** stays in the section).

1. **Connect**: the bridge writes the Direct URL (existing `set` job), then restart the NAC, so the app opens on the NAC.
2. **Install loader** (only when the page runs on the NAC, i.e. the native bridges are present; disabled elsewhere with a reason): the app stores the loader, waits for the save to settle and verifies it by reading it back. The stored text carries a version marker so the app can show *Installed*, *Outdated* (offer **Update loader**) or *Missing*, plus **Remove**.
3. **Activate**: the bridge writes the loader bootstrap to `URL_PSA`, then restart the NAC. Afterwards the section shows *Loader active*; when the app runs on the NAC after that restart it reads the stored loader again and shows "verified after restart" or offers to reinstall (save durability caveat in the research).

**Restore factory page** stays available in both modes.

## Planned UI

```
┌─ NAC app ───────────────────────────────────────────────────────────┐
│ Current start-up URL   Loader · this bridge (192.168.100.1)  [Read] │
│ Start-up mode   [ Direct ] [ With loader ]                          │
│ Address         [ Bridge Wi-Fi ] [ Home network ] [ Custom ]        │
│ ── Setup with loader ──────────────────────────────────────────────│
│ ✓ 1  Connect the NAC to the bridge          done                    │
│ ● 2  Install the loader on the NAC          [Install loader]        │
│      Open this page on the NAC to continue.                         │
│ ○ 3  Activate the loader                    [Activate]  (after 2)   │
│ [Restore factory page]                         [Restart NAC]        │
└─────────────────────────────────────────────────────────────────────┘
```

Direct mode keeps today's layout (address, URL preview, **Write to NAC**). Progress bar and red error text as today.

## Changes by area

### Firmware (`src/Helpers/NacUrl/`, `src/Platform/Esp/Helpers/WebServer/Endpoints/NacUrlEndpoints.cpp`)

- `NacUrl.cpp/.hpp`: a builder for the loader bootstrap URL next to `BuildBridgeUrl` (static_assert/check that it fits the 100-byte field), and `Classify` returning a new `Kind::Loader` (with the decoded IP) next to `Bridge`/`Factory`/`Other`; `KindName` → `"loader"`.
- `NacUrlJob`: the `set` action takes a mode; the loader mode writes the bootstrap instead of the Direct URL. Keep `ActionName` = `"set"` for both, because the app's poll checks that `status.action` equals the posted action.
- `NacUrlEndpoints::CommandStart`: parse `data.mode` (`"direct"` default, `"loader"`), reject anything else with a clear error.

### API contract (contract change: update everything in the same change, see root `AGENTS.md`)

- `POST nacUrl {action: 'set', ip, mode?: 'direct'|'loader'}` (mode omitted = direct).
- `GET nacUrl` → `result.kind` may be `'loader'` (with `ip`).
- Update the webapp bridge use, the demo bridge simulation (`app/src/setup/bridge.js`), mock replies in `webapp/data/api/` if any are affected, `webapp/SETUP_PAGE.md` (command table and NAC app section) and `docs/WEBSOCKET-APP.md`.

### Webapp (`webapp/app/src/setup/`)

- `nacUrl.js`: the bootstrap builder mirroring the firmware byte for byte (the preview shows exactly this text) and its byte count.
- New loader module: the ES5 loader text adapted from the proof of concept, with a version marker. It must keep the bootloader contract: evaluate the bridge's startup message with a direct `eval` inside a regular `function (e)` WebSocket handler (the bootloader derives its endpoint from that socket, see `webapp/PORT80_HEX_APP.md`), and stop reconnecting after the first message.
- New small store module for the NAC settings calls (install, read back/verify, version check, remove), with an injectable settings object for tests.
- `NacApp.jsx`: the mode segments, the step list and its state (from the read result, the stored-loader check on the NAC and the job results); confirmations through the Setup page's confirm view like the existing actions.
- `webapp/AGENTS.md` restricts native calls: document the new `System.Settings` calls (which methods, which key, when they run) there and in `webapp/NAC_DEVELOPMENT_NOTES.md`, as the user authorized this scope.

## Tests and checks

- Firmware host tests: `test/nac_url/run_tests.py` (builder length/hex, classification of the bootstrap, `set` with mode over the fake channel).
- App: `npm.cmd test` in `webapp/` (unit tests for the bootstrap builder and loader version check; UI tests with a fake settings object for each step, NAC vs phone behaviour, demo bridge flow).
- After app changes: `build_webapp.bat` (or `python scripts/update_webapp.py`), commit `data/` with the sources; `--check` verifies.
- Firmware build: `C:/.platformio/penv/Scripts/pio.exe run -e esp32c6_v16` (add `esp32_v15_can` only for chip/board-sensitive changes). Then `node test/websocket_app/browser_smoke.cjs` and `test/websocket_app/run_tests.py`.

## Project rules to follow

- `RULES.md`: CRLF line endings, braces on every control statement, small focused changes, match the surrounding style.
- `GIT-RULES.md`: never commit; stage only this task's files; suggest a short one-line commit message.
- Untouched developer changes in the tree: `.gitignore`, `.vscode/extensions.json`, `src/Helpers/CarState.hpp` (do not stage).
- Nothing is verified on hardware until the user tries it on the NAC.
