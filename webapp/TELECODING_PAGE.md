# Telecoding definition editor

Open **Telecoding** on Home, then load a **built-in definition** or choose an ECU JSON through the **file picker** (PC or phone). This adapts the definition-driven editor from the firmware's former `data/telecoding.html` (removed in 6280e8f; `git show 6280e8f^:data/telecoding.html`) into Preact. File loading is local: nothing is uploaded to the PowerShell server. Zones are read from and written to the ECU through the bridge's diagnostic WebSocket (see **ECU connection**). The server definition catalogue is deferred.

## Built-in definitions

The NAC cannot pick files, so the bundle carries a few trimmed definitions with selected settings (for example parking assistance and the VIN of the NAC). They are listed on the **ECU definition** page above the file picker, each with **Load**, and go through the same `parseDefinition` and replace confirmation as a picked file. Full definitions still need a PC or phone.

They are generated, not edited by hand: `scripts/build_telecoding_builtin.py` (run with `build_telecoding_builtin.bat` from the repository root, optionally with another definition directory as argument) reads PyPSADiag-format JSON files from `BASE_DIR` and writes `app/src/telecoding/builtinDefinitions.json`. Its `DEFINITIONS` list names the source file, an optional `label`, the default field `select` property (`name`, `extra_name`, `name_original` or `id`) and per zone either `"*"` (whole zone) or `{"select": ..., "fields": [...]}`. Each listed value must match exactly one field of the zone, or the script stops. Only the properties the parser reads are kept, nested `multi` groups are flattened, only referenced `enums` and used `tabs` remain, and the output is minified; `scripts/prebuild_script.py` compresses it with the bundle. Run `build_webapp.bat` afterwards. Writing a zone with only some of its fields is safe: the zone is read from the ECU first and edits change only the masked bits of the shown fields.

For a smoke test, select `app/fixtures/demo-ecu.json`. It is an invented UDS definition with three zones, not a definition for a real vehicle. The fixture is not embedded in the bundle. The full app can be opened using the root `index.html` without a server.

## Layout and navigation

Telecoding uses the Setup frame (`SETUP_PAGE.md`): a top bar with back, title and status, a section list, setting rows and a `Scroller` with an up/down tap rail. It owns the whole screen, without the app header. Real definitions are large (the NAC definition has 95 zones and 738 settings in 12 tabs), so they are reached in steps:

1. **Sections:** **ECU definition** (built-in definitions, file picker, ECU name, protocol and IDs, key choice, bridge connection, log, Read all / Write modified) plus one entry per definition tab, with zone and setting counts and a badge for edited zones. Below 900 px this is a list (a two-column grid from 600 px). From 900 px it is a sidebar next to the selected view.
2. **Zones** of a group, each with its ID, a readable name (`Telecoding_Fct_AAS` becomes "AAS") and the first setting names.
3. **Settings** of one zone as rows. Each row shows the byte and mask under the name, and changed rows get the blue edge. The zone view also has **Read** and **Write** for that zone alone.

**Find** in the top bar searches setting names, zone names and IDs across the whole definition (at least two characters, first 40 results). Tapping a result opens its zone and scrolls the setting to the top with a highlight. **N edited** opens a review of edited zones (baseline → draft hex, tap to open) with a confirmed **Discard all edits**. Back closes overlays, then the zone, then the group. Leaving with edited zones asks first, because drafts are not kept.

## Editing

The editor supports array-style `params`, object-style controls and single-field zones, and flattens nested `multi` groups.

- **Checkboxes** are switches; the whole row toggles. They honor active-high and active-low logic, and unspecified logic keeps the source's active-low interpretation. Edits preserve bits outside the mask.
- **Comboboxes** with at most four short options are segmented buttons. Longer lists open a full-view option picker. Choices keep positioned bit patterns, including sparse masks. An unknown stored value is shown as `Unknown: <hex>`.
- **Masked numbers** use a −/+ stepper that moves one raw step and stops at the field's limits, plus a text input. Signed and scaled fields use their declared conversions and bounds.
- **ASCII and hex fields** are text inputs that apply on every valid edit. Invalid text stays in the field with the reason in red; the draft keeps its last valid bytes. ASCII edits stay within the byte range, use the configured padding byte (zero by default) and preserve following bytes. Unmasked hex fields need the exact byte count. Typing cannot silently resize or truncate a zone.
- `zoneLength` restrictions and byte ranges decide which fields apply to the current byte length. The zone description shows the hidden count. Unsupported form types stay visible as unsupported and can be edited through raw bytes.
- **Raw bytes** opens the zone as spaced hex. **Apply draft** changes the draft, and **Set local baseline** also adopts the bytes as the comparison baseline. Raw edits can change the byte length, up to 4096 bytes. **Reset** returns the zone to its baseline. The baseline starts zero-filled until the zone is read from the ECU; the zone description says whether it was. Setting a local baseline marks the zone as not read from the ECU, so it cannot be written until it is read again.

ECU key labels can be selected; the selected key unlocks the ECU before writing. Key values and the computed unlock response are not logged or shown. Loading another definition while zones are edited asks **Replace draft** or **Keep current**. A failed import keeps the current definition and drafts. There is no persistence or draft export file; copy raw bytes if needed.

## File format and limits

The loader expects `name`, `protocol` (`uds` or `kwp_hab`), hexadecimal string `tx_id`/`rx_id`, and a `zones` object. Zone IDs use four hex digits for UDS and two for KWP. Optional `tabs` map IDs to labels. Optional `keys` accept a string, array of strings, or label-to-string object.

Controls use `name`, `byte` (zero-based), `form_type` (`checkbox`, `combobox`, `string`), optional `byte_range`, `zoneLength` and `type: string_ascii`. Masks are nonzero binary strings up to 24 bits, with big-endian multi-byte storage. Combobox `params` contain `name` and positioned binary `mask` or hexadecimal `value`; `params_ref` resolves shared lists from root `enums`. Object-style multi groups, signed numbers, affine scaling, declared zone lengths and ASCII `padding_byte` are supported. F190 initializes a 17-byte local VIN preview. The included fixture exercises each supported layout. Validation rejects malformed offsets, zero masks, invalid choices and unsafe property names rather than copying the original parser's permissive behavior.

Files are limited to 2 MiB, 128 zones and 2048 controls, with bounded nesting and option counts. `FileReader.readAsText` uses callbacks; no Promise, file `.text()`, HTTP request or modern binary API is required. Replacing/unmounting a pending reader aborts it; stale callbacks are ignored. If FileReader is unavailable (NAC), the picker is disabled and points to the built-in definitions, or a PC or phone for full definitions. External `include_zone_object` references are reported as not loaded; no neighbouring files or linked DTC files are fetched.

## ECU connection

Ported from the `DiagnosticClient` and `WebSocketTransport` classes of `data/telecoding.html`. The bridge exposes a text WebSocket at `/ws`. The address defaults to `/ws` on the host the app was opened from (taken from the app's WebSocket endpoint, or the page location in an ordinary browser; `ws://192.168.100.1/ws` for the file:// preview) and is editable on the ECU definition page while disconnected. When the app is loaded from the PC server, change it to the bridge's address. **Connect** opens it; leaving Telecoding or **Disconnect** closes it. Each command waits for one reply (5 s timeout); CR/LF are stripped from replies.

| Step | UDS | KWP-HAB | Expected reply |
|---|---|---|---|
| Select ECU | `>` TX `:` RX (from the definition, `0x` stripped) | same | `OK` |
| Start session, then stop bridge keepalive, wait 500 ms | `1003`, `S` | `10C0`, `S` | `50…` |
| Seed request | `2703` | `2783` | `6703` / `6783` + 8 hex digits |
| Key response | `2704` + response | `2784` + response | `6704` / `6784` |
| Read zone | `22` + zone ID | `21` + zone ID | `62` / `61` + zone ID + data |
| Write zone | `2E` + zone ID + data | `3B` + zone ID + data | exactly `6E` / `7B` + zone ID |
| Traceability (UDS only) | `2E2901FD000000010101` | none | `6E2901` |
| Close session | `S`, `1001` | `S`, `1081` | not checked |

- **Read all zones** (or a zone's **Read**) opens one session, reads each zone and closes the session. A failed zone does not stop the others; failures are listed in the status and the **Log**. Read bytes replace the zone's baseline and draft (after a confirmation when drafts would be lost).
- **Write modified zones** (or a zone's **Write**) writes only edited zones whose baseline was read from the ECU, after a confirmation naming the zones, the key and the traceability record. It unlocks with the selected key (no key: no unlock), then for each zone re-reads it and refuses to write if the ECU no longer holds the bytes read earlier. After at least one write it writes the UDS traceability record (a failure there is reported, not fatal). Written bytes become the new baseline.
- The session is always closed after it was opened, also after errors. Back is disabled while an operation runs.
- Retries: only the seed request is repeated, up to 8 times 2 s apart, as in the original (ECUs may refuse it right after the session starts). Key responses, writes and traceability are never retried. Deliberate changes from the original: write and traceability replies are checked exactly (the original's checks accepted almost any reply), and the pre-write read is compared with the read baseline.

### Code layout

The diagnostic logic does not depend on the UI:

- `app/src/telecoding/transport.js`: `openLink(url, options, done)` → link with `send(command, done, logText)`, `close()` and `isOpen()`.
- `app/src/telecoding/diagnostic.js`: protocol table, seed/key algorithm (`computeResponse`, `unlockResponse`), `createClient(link, ecu)` and the sequences `readZones(link, ecu, ids, events, done)` and `writeZones(link, ecu, {key, zones: [{id, hex, expect}]}, events, done)`, each returning a cancel function. No React, DOM or page imports.
- `app/src/telecoding/useDiagnostics.js`: the hook the page uses (connection state, current step, bounded log, `read`/`write`, cancellation on unmount).
- `app/src/pages/TelecodingPage.jsx`: maps zones to hex and back; it never sends commands itself.

`app/diagnostic.test.mjs` tests the first two against a fake bridge, including the unlock algorithm against the original code.

## Validation

`npm.cmd test` covers the transport and diagnostic sequences (`app/diagnostic.test.mjs`), a full connect/read/edit/write run against a fake bridge socket, local file imports, invalid JSON, replacement decisions, FileReader absence, group/zone/setting navigation, Find with capped results, the leave guard, steppers, local reset/baselines, active-low masks, positioned choices, ASCII/hex tail preservation and no network activity before Connect. The large-definition test generates 120 zones in three tabs. Build checks retain one ES5 bundle under the 256 KiB bundle limit. Test the PC picker with a real definition (for example PyPSADiag's `TELEMAT/NAC.json` and `MATT/MATT2010.json`, which both load) at all three documented viewport sizes; device rendering and keyboard behavior remain separate NAC checks.
