# Telecoding definition editor

Open **Telecoding** on Home, then choose an ECU JSON through the **PC file picker**. This adapts the definition-driven editor from `data/telecoding.html` into Preact. The original firmware file is unchanged. File loading is local: nothing is uploaded to the PowerShell server or sent to an ECU. The server catalogue and live command transport are deferred.

For a smoke test, select `app/fixtures/demo-ecu.json`. It is an invented UDS definition with three zones, not a definition for a real vehicle. The fixture is not embedded in the bundle. The full app can be opened using the root `index.html` without a server.

## Layout and navigation

Telecoding uses the Setup frame (`SETUP_PAGE.md`): a top bar with back, title and status, a section list, setting rows and a `Scroller` with an up/down tap rail. It owns the whole screen, without the app header. Real definitions are large (the NAC definition has 95 zones and 738 settings in 12 tabs), so they are reached in steps:

1. **Sections:** **ECU definition** (file picker, ECU name, protocol and IDs, key choice, disabled Read/Write) plus one entry per definition tab, with zone and setting counts and a badge for edited zones. Below 900 px this is a list (a two-column grid from 600 px). From 900 px it is a sidebar next to the selected view.
2. **Zones** of a group, each with its ID, a readable name (`Telecoding_Fct_AAS` becomes "AAS") and the first setting names.
3. **Settings** of one zone as rows. Each row shows the byte and mask under the name, and changed rows get the blue edge.

**Find** in the top bar searches setting names, zone names and IDs across the whole definition (at least two characters, first 40 results). Tapping a result opens its zone and scrolls the setting to the top with a highlight. **N edited** opens a review of edited zones (baseline → draft hex, tap to open) with a confirmed **Discard all edits**. Back closes overlays, then the zone, then the group. Leaving with edited zones asks first, because drafts are not kept.

## Editing

The editor supports array-style `params`, object-style controls and single-field zones, and flattens nested `multi` groups.

- **Checkboxes** are switches; the whole row toggles. They honor active-high and active-low logic, and unspecified logic keeps the source's active-low interpretation. Edits preserve bits outside the mask.
- **Comboboxes** with at most four short options are segmented buttons. Longer lists open a full-view option picker. Choices keep positioned bit patterns, including sparse masks. An unknown stored value is shown as `Unknown: <hex>`.
- **Masked numbers** use a −/+ stepper that moves one raw step and stops at the field's limits, plus a text input. Signed and scaled fields use their declared conversions and bounds.
- **ASCII and hex fields** are text inputs that apply on every valid edit. Invalid text stays in the field with the reason in red; the draft keeps its last valid bytes. ASCII edits stay within the byte range, use the configured padding byte (zero by default) and preserve following bytes. Unmasked hex fields need the exact byte count. Typing cannot silently resize or truncate a zone.
- `zoneLength` restrictions and byte ranges decide which fields apply to the current byte length. The zone description shows the hidden count. Unsupported form types stay visible as unsupported and can be edited through raw bytes.
- **Raw bytes** opens the zone as spaced hex. **Apply draft** changes the draft, and **Set local baseline** also adopts the bytes as the comparison baseline. Raw edits can change the byte length, up to 4096 bytes. **Reset** returns the zone to its baseline. The baseline starts zero-filled: preview data, never an ECU reading. No state is labelled synced or saved on the vehicle.

ECU key labels can be selected; key values are not logged or shown, and selection does not unlock anything. Loading another definition while zones are edited asks **Replace draft** or **Keep current**. A failed import keeps the current definition and drafts. There is no persistence or draft export file; copy raw bytes if needed.

## File format and limits

The loader expects `name`, `protocol` (`uds` or `kwp_hab`), hexadecimal string `tx_id`/`rx_id`, and a `zones` object. Zone IDs use four hex digits for UDS and two for KWP. Optional `tabs` map IDs to labels. Optional `keys` accept a string, array of strings, or label-to-string object.

Controls use `name`, `byte` (zero-based), `form_type` (`checkbox`, `combobox`, `string`), optional `byte_range`, `zoneLength` and `type: string_ascii`. Masks are nonzero binary strings up to 24 bits, with big-endian multi-byte storage. Combobox `params` contain `name` and positioned binary `mask` or hexadecimal `value`; `params_ref` resolves shared lists from root `enums`. Object-style multi groups, signed numbers, affine scaling, declared zone lengths and ASCII `padding_byte` are supported. F190 initializes a 17-byte local VIN preview. The included fixture exercises each supported layout. Validation rejects malformed offsets, zero masks, invalid choices and unsafe property names rather than copying the original parser's permissive behavior.

Files are limited to 2 MiB, 128 zones and 2048 controls, with bounded nesting and option counts. `FileReader.readAsText` uses callbacks; no Promise, file `.text()`, HTTP request or modern binary API is required. Replacing/unmounting a pending reader aborts it; stale callbacks are ignored. If FileReader is unavailable, the picker is disabled and explains that loading currently requires a PC. This does not solve file selection on NAC yet. External `include_zone_object` references are reported as not loaded; no neighbouring files or linked DTC files are fetched.

## Deferred functionality

Read all zones and Write modified zones are disabled. There is no ECU connection, session, keepalive, unlock, read, write or traceability call. No diagnostic commands or raw WebSocket destination from the source page are reused. A future definition catalogue can pass received text through the same `parseDefinition` path, without duplicating field definitions.

## Validation

`npm.cmd test` covers local file imports, invalid JSON, replacement decisions, FileReader absence, group/zone/setting navigation, Find with capped results, the leave guard, steppers, local reset/baselines, active-low masks, positioned choices, ASCII/hex tail preservation and no network/native activity. The large-definition test generates 120 zones in three tabs. Build checks retain one ES5 bundle under the existing 128 KiB limit. Test the PC picker with a real definition (for example PyPSADiag's `TELEMAT/NAC.json` and `MATT/MATT2010.json`, which both load) at all three documented viewport sizes; device rendering and keyboard behavior remain separate NAC checks.
