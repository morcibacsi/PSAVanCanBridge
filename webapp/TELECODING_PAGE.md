# Telecoding definition editor

Open **Telecoding** on Home, then choose an ECU JSON through the **PC file picker**. This adapts the definition-driven editor from `data/telecoding.html` into Preact. The original firmware file is unchanged. File loading is local: nothing is uploaded to the PowerShell server or sent to an ECU. The server catalogue and live command transport are deferred.

For a smoke test, select `app/fixtures/demo-ecu.json`. It is an invented UDS definition with three zones, not a definition for a real vehicle. The fixture is not embedded in the bundle. The full app can be opened using the root `index.html` without a server.

## Editing

After loading, choose a zone. The editor supports array-style `params`, object-style controls and single-field zones, and flattens nested `multi` groups. Tab names are shown alongside zone names. Previous/Next page buttons expose every zone and field; no swipe is required. Layout is measured after attachment and on resize, using shared fields and 36-pixel controls. SD can show four ordinary fields at once, while larger screens show more rows. Tap the zone heading or a field's **?** button to read full names/details.

- Checkboxes honor active-high and active-low logic; unspecified logic retains the source's active-low interpretation. Edits preserve bits outside the mask.
- Combobox choices retain positioned bit patterns, including sparse masks. Previous/Next option buttons work without a scrollable dropdown.
- ASCII and hex fields use an explicit **Apply** button. ASCII edits stay within the current byte range, use the configured padding byte (zero by default) and preserve following bytes. Unmasked hex fields require the exact byte count. Masked numeric strings show decimal values, preserving neighbouring bits. Signed and scaled fields use their declared conversions and bounds. Unlike the original page, typing ASCII cannot silently resize/truncate the rest of a zone.
- `zoneLength` restrictions and byte ranges determine which fields apply to the current local byte length. The zone heading details show the hidden-field count. Unsupported form types remain visible as unsupported and can be inspected/edited through raw bytes.
- **Raw bytes** shows a copyable/editable hex draft with explicit line-paging buttons. **Apply draft** changes the draft; **Set local baseline** explicitly adopts those bytes as a local comparison baseline. Raw edits can change the byte length, with a 4096-byte limit.
- **Reset zone** returns to its local baseline. This is initially zero-filled preview data, never an ECU reading. No state is labelled synced/saved on the vehicle.

ECU name, protocol and TX/RX IDs appear under Definition. ECU key labels can be selected; key values are not logged or shown as labels, and selection does not unlock anything. Replacing a definition with modified zone bytes requires **Replace draft** or **Keep current**. A failed import preserves the current definition and byte drafts. Leaving Telecoding discards its in-memory state, including unapplied text edits. There is no persistence or draft export file; copy raw bytes if needed.

## File format and limits

The loader expects `name`, `protocol` (`uds` or `kwp_hab`), hexadecimal string `tx_id`/`rx_id`, and a `zones` object. Zone IDs use four hex digits for UDS and two for KWP. Optional `tabs` map IDs to labels. Optional `keys` accept a string, array of strings, or label-to-string object.

Controls use `name`, `byte` (zero-based), `form_type` (`checkbox`, `combobox`, `string`), optional `byte_range`, `zoneLength` and `type: string_ascii`. Masks are nonzero binary strings up to 24 bits, with big-endian multi-byte storage. Combobox `params` contain `name` and positioned binary `mask` or hexadecimal `value`; `params_ref` resolves shared lists from root `enums`. Object-style multi groups, signed numbers, affine scaling, declared zone lengths and ASCII `padding_byte` are supported. F190 initializes a 17-byte local VIN preview. The included fixture exercises each supported layout. Validation rejects malformed offsets, zero masks, invalid choices and unsafe property names rather than copying the original parser's permissive behavior.

Files are limited to 2 MiB, 128 zones and 2048 controls, with bounded nesting and option counts. `FileReader.readAsText` uses callbacks; no Promise, file `.text()`, HTTP request or modern binary API is required. Replacing/unmounting a pending reader aborts it; stale callbacks are ignored. If FileReader is unavailable, the picker is disabled and explains that loading currently requires a PC. This does not solve file selection on NAC yet. External `include_zone_object` references are reported as not loaded; no neighbouring files or linked DTC files are fetched.

## Deferred functionality

Read all zones and Write modified zones are disabled. There is no ECU connection, session, keepalive, unlock, read, write or traceability call. No diagnostic commands or raw WebSocket destination from the source page are reused. A future definition catalogue can pass received text through the same `parseDefinition` path, without duplicating field definitions.

## Validation

`npm.cmd test` covers local file imports, invalid JSON, replacement decisions, FileReader absence, local reset/baselines, active-low masks, positioned choices, ASCII/hex tail preservation and no network/native activity. Build checks retain one ES5 bundle under the existing 128 KiB limit. Test the PC picker and all three documented viewport sizes; device rendering and keyboard behavior remain separate NAC checks.
