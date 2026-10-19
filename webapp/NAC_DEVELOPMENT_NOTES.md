# NAC development notes

This repository is a starting point for experimenting with browser apps on NAC (NAvigation Connectée), the Stellantis/PSA infotainment platform used by Peugeot, Citroën, DS, Opel and Vauxhall. Apps are accessed through Connected Apps.

The hardware, screen and keyboard facts below summarize the NAC/WebPortal v1 portions of the Stellantis WebPortal infotainment-system documentation supplied for this project. They are documentation-based expectations, not measurements from every vehicle. The practical recommendations explain how to apply them here. This guide is self-contained and requires no external checkout or images.

## Browser generations

The documentation describes NAC as a Safari 6-era browser platform with an ES5/CSS2 baseline:

| NAC generation | Documented QtWebKit version |
|---|---|
| Wave 2.1 | 5.2.1 |
| Wave 3 | 5.5.0 |
| Wave 4 | 5.5.0 |

This repository targets the built-in `Qt5WebKit.so.5.5.0` browser. A QtWebKit version does not establish support for every API or CSS feature. Keep the bootloader ES5, compile JSX and dependencies to ES5, and use conservative block/inline-block CSS. ES5 syntax checks do not supply missing runtime APIs: avoid assuming Promise, Map, Set, Symbol or modern browser services are available.

Device-verified CSS (NAC, October 2026): `@-webkit-keyframes`, `-webkit-animation` (including `-webkit-animation-delay` and an animated `-webkit-transform`) run smoothly, but an unprefixed `transform` is ignored: a `top:50%` + `transform:translateY(-50%)` block sat below centre. Write transforms and animations with the `-webkit-` prefix (pages may add the unprefixed form after it for PC browsers) and centre with negative margins rather than a translate.

IVI/WebPortal v2 is a different platform. Its documented Chromium 67 browser and larger viewport must not be used as NAC compatibility assumptions.

Use Diagnostics to record browser details, exposed bridge names and capability results on the actual device. Record hardware/software release values with results so that observations can be tied to a particular unit. A successful modern PC browser check alone does not establish NAC support.

## App viewport and touch layout

The documented NAC dimensions are the area available to the app, not the entire physical display. Other display regions belong to the vehicle UI.

| App area | Width × height in pixels |
|---|---|
| SD | 800 × 363 |
| HD | 1280 × 582 |
| WHD | 1280 × 620 |

Use all three as layout test sizes, especially the shallow 363-pixel SD viewport. Do not assume an 800 × 480 app area or require fullscreen access. Inspect the actual viewport on the device rather than selecting a fixed size based only on the vehicle brand.

The project owner reports that the target NAC touchscreen supports taps but not swipe scrolling. Keep back controls reachable and give every overflowing content area explicit tap controls. All pages share one frame: a fixed top bar with back, and content that scrolls natively with a tall up/down tap rail whenever it overflows; each rail step keeps the last visible row on screen. Compact screens use a section list; screens at least 900 px wide show a sidebar. Controls are 44 pixels high; verify their touch usability on NAC. Long option lists open a full-view picker. No gesture is required. Test all controls using taps alone, including reaching the final setting and final report line. Do not infer swipe support from the documentation's description of a capacitive touchscreen.

## Virtual keyboard and firmware differences

Focusing an HTML text input opens the system virtual keyboard, which occupies the full touchscreen. The NAC documentation states that app events cannot be received while the keyboard is displayed. It does not define the treatment of each event type or whether delayed events are replayed.

For experiments involving text input, test keyboard opening, dismissal and subsequent app interaction on the device. Do not assume timers, bridge notifications or WebSocket callbacks remain responsive while it is open. Keep important controls available after dismissal, and verify report/reload timeout recovery if input and transfers can overlap. Avoid unnecessary autofocus that immediately opens the keyboard.

Older firmware cleared pre-filled input text when the field received focus. The documented versions that introduced retention of pre-filled text are:

| NAC generation | Firmware threshold |
|---|---|
| Wave 2 | `21.08.63.40` |
| Wave 4 | `42.03.06.50` |

The supplied documentation gives no Wave 3 threshold. Test preservation of existing input values on the target firmware; do not infer it from the QtWebKit version alone. For editable settings, retaining a separate committed value until the user confirms an edit can help avoid accidental loss.

## Vehicle themes and native bridges

The [WebPortal API reference](https://github.com/Stellantis/stellantis.github.io/tree/master/_webportal-nac-reference) provides a domain index for native methods, events and WebPortal messages. Read the individual entry's contract and firmware/privacy notes, then verify availability in the actual calibration page. It is reference documentation, not an automatically enabled set of app features.

Theme IDs are brand-dependent. For example, the documentation associates ID `0` with blue for Peugeot, orange for Citroën, gold for DS, and red/grey for Opel/Vauxhall. Do not interpret a numeric theme ID without its brand context or rely on color alone to convey state.

The documentation names `Device.GetHMITheme()` as the theme lookup API. Its mention here is reference information: the current app does not call it, and documentation does not prove it is exposed in this calibration page. Follow the repository's native-call restrictions when extending features. Diagnostics invokes only `GetCarBrand`, `GetHardwareRelease` and `GetSoftwareRelease`; the Car status example additionally reads the seven documented getters listed in [the app guide](README.md), on manual refresh. The Multimedia page reads sixteen documented Media and Radio getters ([MULTIMEDIA_PAGE.md](MULTIMEDIA_PAGE.md)). Enumeration and wrapper-source inspection do not authorize invoking other methods.

### NAC loader store (`System.Settings`)

Setup's **NAC app** section, With-loader mode (see [SETUP_PAGE.md](SETUP_PAGE.md#nac-app)), is the only writer of native persistent state. It uses the `System.Settings` key/value store through `app/src/setup/nacSettings.js`, invoking only `SetValue`, `Value`, `Save` and `Remove`, only for the key `L`, and only on an explicit tap: **Install**/**Update loader** (write the loader text, wait for the save to settle, then read it back to verify), the automatic read when the section opens, and **Remove**. It runs only on the NAC; off the device the store is absent and the step is disabled. `System.Settings.Save()` is debounced on the device — a tight write+Save / remove+Save burst can race the flush and leave a stale snapshot — so the app lets the save settle before reading back, and treats persistence as verified only after a read back (ideally after a reboot). The loader text and its version marker (`/* NACL v<n> */`, `app/src/setup/loader.js`) stay on the device and are never uploaded. The 100-byte `URL_PSA` field holds only the bootstrap that sets the host and evaluates `System.Settings.Value('L')`; the loader body lives in `L`.

## Transport and a repeatable experiment

XHR is unavailable in this project's NAC environment. This is a project observation, not a claim about every WebPortal deployment. All browser network traffic here goes through short-lived WebSockets; only the firmware update, which runs on phones and computers but not on the NAC, uses XHR. Keep Preact, styles and assets inside the single bundle; do not add external script tags, fetch/XHR or HTTP-loaded chunks.

For a useful development cycle:

1. Follow [device setup](PORT80_HEX_APP.md) and keep the exact calibration URL.
2. Capture browser capabilities, bridge inventories and hardware/software versions through Diagnostics before relying on them.
3. Edit JSX, build the ES5 bundle and run the PC checks described in [README](README.md).
4. Check layout at the three documented app sizes, then verify touch behavior on NAC.
5. Use Reload app for bundle changes; restart the browser page for bootloader changes.
6. Verify report save acknowledgement, failure/retry behavior, and keyboard recovery when input is involved. Record the unit, firmware, viewport and observed outcome alongside each experiment.
