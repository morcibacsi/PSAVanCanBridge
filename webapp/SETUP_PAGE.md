# NAC bridge setup

Open **Setup** on Home. This Preact page adapts the firmware's `data/index.html` controls to the NAC browser and its three documented app viewports.

## Current behavior

This first version is a **sample draft editor**, as requested. Device commands are deferred: it does not fetch live settings, save configuration, read the radio VIN, set RTC time, reboot or upload firmware. The SAMPLE DRAFT label stays visible, and device action buttons are disabled. No native calls or server routes are added.

The editor includes protocol, identity, behavior, parking distances, clock, AEE2010 and other settings. It preserves option IDs, nested paths, VIN byte arrays, protocol capability lists and conditional visibility from the firmware page. Hidden settings remain in the draft. `DATETIME` and `MILEAGE_AT_CMB_TRIP_RESET` are retained but not editable.

The bundled sample was derived from `data/api/config.json`, with a synthetic VIN and blank Wi-Fi fields. It is not a suggested configuration for a real vehicle. Firmware HTML, CSS and JSON are not loaded at runtime. The files under `data/` remain unchanged.

Setup opens directly on Protocol setup, showing related settings together. Shared field definitions render as 88-pixel cards with 36-pixel controls. The content area is measured after attachment and on resize: up to two columns (at least 330 pixels each) and as many complete rows as fit. At 800 × 363, four ordinary settings fit together. Previous page/Next page move between complete groups, with no clipped controls or nested scrolling. Larger screens show more settings and a section sidebar using a conservative width/height media query; compact screens use the Sections picker. Draft values survive navigation and resizing. There are no separate SD/HD field implementations.

Each field has a ? help button; section Help explains the current group. Help, validation results and full status messages open separate text views with Previous/Next text buttons. The status strip provides a short summary and a Message button to read the full text. Device actions are likewise shown one at a time. JSON import/export has its own view and explicit line buttons. Selects retain Previous/Next option buttons. Native controls and conservative CSS replace flex/grid, browser dialogs and modern date/file APIs. No automatic focus opens the system keyboard.

**Review draft** validates settings and offers a reset confirmation. **Import / export** uses copyable JSON text. Imports check field types and values, retain firmware-owned protocol choices and preserve unknown settings. Passwords are masked in the form; exported JSON includes credentials if entered. No draft is uploaded, logged or persisted. Leaving Setup discards edits.

Labels/help are English adaptations of the source. French/Portuguese UI translations and dashboard/telecoding/network monitor pages are outside this implementation.

## Implementation

- `app/src/pages/SetupPage.jsx`: editor, section navigation and draft actions.
- `app/src/setup/model.js`: data updates, visibility, validation and import handling.
- `app/src/setup/schema.json`: adapted metadata and sanitized sample.
- `app/src/styles.js`: NAC layout and controls.

Schema adaptation was performed once; the build does not execute or extract the firmware HTML. Review firmware schema changes explicitly. Build with `npm.cmd run build`, then use Reload app.

## HTTP operations to map later

This inventory describes the source page, not an agreed WebSocket protocol:

| Operation | Existing request | Data |
|---|---|---|
| Read configuration | GET `api/config.json` | Configuration object and supported protocols |
| Save configuration | POST `api/config` | JSON; nested settings, numeric/boolean types and VIN bytes |
| Read clock/version | GET `api/time` | `year`, `month`, `day`, `hour`, `minute`, `second`, `firmware_version` |
| Set RTC | POST `api/time` | JSON date/time components |
| Reboot | GET `api/reboot` | Side effect despite GET |
| Read radio VIN | GET `api/getVin?radioType=…` | Source saves configuration first, then requests VIN and reloads |
| Firmware update | POST `/api/update` | Raw binary; absolute path unlike other relative endpoints |

The original page polls clock status every second. That polling, its `datetime-local` input, file upload/download, promises, async code and file `.text()` calls have not been copied. Manual time text is a UI placeholder until commands are connected.

The reference UI is exposed by IIS at `http://localhost/nacdata/`. Static JSON there does not establish that device POST handlers exist. The NAC editor does not contact IIS.

A later bridge can accept method/direction, an allowlisted operation/path and data, then invoke the same firmware handlers as HTTP. Agree on response IDs, acknowledgements, errors, timeouts, cancellation, limits, binary framing and reconnect semantics first. Do not automatically retry GET: reboot and radio VIN actions have side effects. Do not silently reproduce save-before-VIN or retry writes with uncertain delivery.

## Checks

`npm.cmd test` checks the ES5 bundle, draft editing/import/reset, conditional fields, retained values, tap-paging boundaries, option cycling and absence of Setup network traffic. `check-server.ps1` checks actual bundle delivery and existing report handling. Verify layout at all three app sizes and test tap-only access, keyboard dismissal and value retention on NAC separately.
