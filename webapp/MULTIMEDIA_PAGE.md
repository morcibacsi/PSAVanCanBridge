# Multimedia page

Open **Multimedia** on Home to see what the head unit is playing. The bridge captures it from the frames the head unit exchanges with the display, cluster and hands-free kit on the destination CAN bus (AEE2004 or AEE2010), so basic radios work as well as the NAC; the page reads it with `GET multimedia`. On the NAC (where `window.Media` is exposed) the now-playing card still comes from the native **Media** or **Radio** API documented in `_webportal-nac-reference/`, which has more detail than the CAN export; the call banner, volume and mute always come from the bridge. The page uses the Setup frame (`SETUP_PAGE.md`): a top bar with back, title and status, and as actions the **Media | Radio** view buttons, a **Live** toggle and an icon **Refresh** button. The content sits in a `Scroller` with an up/down tap rail: a call banner while a call is reported, a now-playing card (a play/pause/stop tile for media or a band tile for radio, then tags, title and details) and the remote-control deck.

## Reading rules

- The page reads once when it opens (after it is attached; nothing is read while the app mounts), whenever **Refresh** is tapped, and every second while the **Live** switch is on. Live is on by default; the user can switch it off. It stops when the page closes, and reopening the page turns it on again. Each read is one `GET multimedia` bridge request (never two at once; a reply still pending skips the next tick) and, on the NAC, the sixteen getters. This polling is the page's documented exception to the no-polling rule; requests are read-only and never retried.
- Every getter is invoked on its bridge (`Media.GetTrackName()`, not a detached reference). A missing bridge or member shows **Not exposed**, an exception shows **Read failed**, a value outside the documented contract shows **Invalid response**, and an empty string shows **Empty**. One failure never hides the other readings.
- Readings stay on the device: no report or upload. Besides the `GET multimedia` reads, only explicit remote-control taps create WebSocket traffic.
- `Media.Audio.configure()` changes audio routing and is not called. The `audioAvailable`/`audioLost` events are not subscribed.

## Bridge data

`GET multimedia` (`DeviceApi::GetMultimedia`) replies with `{ok: true, data}`; the PC test server answers it from `data/api/multimedia.json`, and the demo bridge refuses it. Unknown values are `null`, never zero.

| Field | Meaning |
|---|---|
| `protocol`, `radioType` | Destination protocol (2 AEE2004, 3 AEE2010) and the configured `RADIO_TYPE` that selects the frame layouts |
| `ageMs` | Time since the last captured frame; `null` before any. Older than 5 s shows **Head unit silent** in the status line, `null` shows **No multimedia data from the head unit yet** |
| `power`, `mute`, `volume` | Radio power, mute and volume 0-30; shown as **Muted** and **Volume n** tags |
| `source` | `unknown`, `off`, `tuner`, `cd`, `cdChanger`, `aux`, `usb`, `ipod`, `bluetooth`, `other` |
| `media` | `state` (`unknown`, `stopped`, `playing`, `paused`, `fastForward`, `rewind`), `title`, `artist`, `album`, `device` (the phone streaming over Bluetooth), `track`, `total`, `elapsed` and `duration` in seconds |
| `radio` | `band` (`FM1`, `FM2`, `FM3`, `FMT`, `MW`, `LW`, `DAB`), `frequencyKhz`, raw `frequencySteps`, `preset`, `name`, `ensemble` (DAB multiplex name), `tunerState` (`idle`, `seeking`, `list`, `noReception`, or `null`), `text`, `rds`, `rdsAvailable`, `ta`, `taAvailable`, `taActive`, `af`, `pty` |
| `phone` | `available`, `connected`, `operator`, `battery` and `signal` in percent, `call` (`none`, `incoming`, `outgoing`, `active`, `held`), `calls`, `caller`, `duration` in seconds |

The frames behind each field are listed in `docs/CAN-MULTIMEDIA.md`. On the NAC the audio export has a single text field per source, so artist and album stay empty there; the native getters fill them.

## Track name

The media title stays on one line. During Bluetooth streaming without track tags the phone's name is shown instead, like on the EMF. When it is wider than the card it scrolls left at 40 px/s (`TICKER_SPEED`), holding the start still for the first fifth of each loop; the text is shown twice with a 48 px gap so the loop has no jump, and the second copy is hidden from assistive tools. The width is measured on each new title and on resize, so a title that fits stops scrolling. The animation uses `-webkit-` keyframes, which the NAC runs (device-verified in `NAC_DEVELOPMENT_NOTES.md`); check the speed and smoothness on the NAC.

## DAB

With a DAB band the radio card shows the station name as the large line (**No station** when there is none) and the ensemble under it, like the radio's own display. The bridge's raw DAB tuner steps are not a channel number, so no frequency is shown from bridge data; on the NAC the native getters have no ensemble or tuner state, so both are taken from the bridge while its data is current (not **Head unit silent**) and it also reports the tuner as the active source; this needs the NAC telecoded to send its audio export (0x328). Otherwise the native `GetFrequency()` channel is shown under the station. A reported tuner state shows as a **Searching**, **Updating station list** or **No reception** tag on every band.

## Phone status

While a phone is reported and not disconnected, the tags of the now-playing card also show the operator and **Signal n%** and **Battery n%** when known, in both views.

## Call banner

While `phone.call` is not `none`, a banner above the now-playing card shows **Incoming call**, **Calling**, **In call** or **Call on hold**, the number of calls when there are two, the caller (name or number, or **Unknown caller**) and the call duration. The NAC export cannot tell a ringing call from an answered one, so it always shows **In call**.

## Native getters (NAC)

| Domain | Getter | Shown as |
|---|---|---|
| Media | `GetMediaState()` | Stopped, Playing, Paused, Seeking forward/back (1-5) and the play/pause/stop icon |
| Media | `GetTypeName()` | Source name from the documented 0-29 table, for example Bluetooth streaming |
| Media | `GetTrackName()`, `GetArtistName()`, `GetAlbumName()`, `GetFolderName()` | Title, artist · album, folder (trimmed, at most 255 characters) |
| Media | `GetCurrentTrack()`, `GetTotalTracks()` | "Track n of m" with a bar, only when both are valid and n ≤ m |
| Radio | `GetBand()` | Band tag (FM, MW, LW, DaB, ...) |
| Radio | `GetFrequency()` | kHz from the API: MHz for FM bands, kHz for MW/LW/AM, "Channel n" for DAB/DMB |
| Radio | `GetPreset()` | "Preset n", or none when 0 |
| Radio | `PSName()`, `Text()` | Station name and radio text |
| Radio | `RDS()`, `TA()`, `PTY()` | Tags when available. PTY is documented as a 0-31 code but typed as boolean, so both are accepted |

## Source selection

With bridge data the reported source decides: the tuner opens the Radio view, CD, USB, iPod, Bluetooth, AUX and other sources open the Media view, and without a source Radio is chosen when a band is known. With the native getters: when `Media.GetMediaState()` does not return a valid player state (invalid value, empty, failed or not exposed), the Radio view opens. Otherwise, when `Media.GetTypeName()` reports the tuner (11 Tuner FM/AM/DAB, 20 FM traffic announcement or 21 DAB news), the Radio view opens; any other valid type opens the Media view. Without a valid type, Radio is chosen when the band or frequency reads correctly. The **Media | Radio** buttons switch the view without reading again, and the status line keeps showing the detected active source.

## Validation

`npm.cmd test` checks that only these getters are invoked (with their bridge as receiver), nothing is read during app mount, failures stay isolated, the tuner type selects Radio, frequencies are formatted per band, Live re-reads and stops on leaving, and the only reads over the socket are `GET multimedia`, with no reports. A CAN test covers the bridge reply mapping, source changes, the call banner, stale and missing data and bridge errors. `python test/multimedia_can/run_tests.py` checks the firmware's ISO-TP reassembly and frame decoding. Remote-control tests cover each action, pending-tap suppression, errors without retries and cancellation on leaving. On PC (`index.html`) the demo bridge refuses `GET multimedia`, so the card shows its error; remote buttons are disabled with a **Demo bridge** label. Verify actual values, the PTY type, the DAB frequency meaning and Live behavior on the NAC; the reference documentation does not prove what a firmware exposes. The CAN layouts come from PSA-RE and are not yet confirmed by captures: check the FM/AM frequency scaling, the 0x0A4 radio-text layout, the 0x328 text encoding and call states on each head unit.

## Remote controls

While a media source is active, the large tile of the Media view is also a play/pause key (labelled **Pause** or **Play** for assistive tools). It sends the same `mute` action as the centre key and follows the same pending rules; with the radio active or the demo bridge it is only an icon.

The deck sits under the now-playing card. **Previous**, the centre key and **Next** are round icon buttons (76 px, centre 96 px) in the middle; **Source** is a labelled 64 px button on the left and **Volume −** / **Volume +** are on the right. Icons are CSS shapes (no fonts or images). Below 640 px the round keys take their own row and Source/volume move under them; at 1200 px and wider everything is scaled up. The selected Media/Radio view does not change the target: commands act on the NAC's actual active source. Previous/Next may seek stations on radio. Source cycles sources. The centre key sends `mute`, which emulates simultaneous volume up/down: the owner confirmed it mutes radio and pauses media. It follows the detected active source (not the view): **Play/pause** with a play/pause icon when the source is media, otherwise a speaker that follows the reported mute state: with sound waves and labelled **Mute** while the radio plays, crossed out and labelled **Unmute** while it is muted. The centre key shows no play or pause state.

Each explicit tap uses the existing bridge (`request(method, path, data, done)`) at the boot endpoint with `?api=1`:

```json
{"method":"POST","path":"multimediaControl","data":{"action":"mute"}}
```

The six exact action names are `previous`, `next`, `volumeDown`, `volumeUp`, `mute`, `source`. Firmware accepts an AEE2004 or AEE2010 destination and one press at a time. Success is `{"ok":true,"data":{"accepted":true}}`, meaning accepted for output, not confirmed by the NAC. Refusals are `{"ok":false,"error":"..."}` (unsupported destination, malformed/unknown action, busy). No arbitrary frame bytes or durations are accepted. Buttons stay disabled during the request and for 350 ms after its reply, keeping their normal look while the tapped key stays lit. Progress, **accepted** and errors replace the top-bar status line (green or red) for 4 s, then the read status returns. With the demo bridge the keys are disabled and the status line says so. Requests are never retried automatically, and leaving cancels the browser request and timers. Cancellation cannot undo an accepted command; firmware always owns release, including after a disconnect.

`CarState.MultimediaControlState` holds one request under a nonblocking mutex. `BridgeRuntime` advances it in the destination output loop: press for 150 ms, then release with a 150 ms gap before another request. Each transition uses the existing immediate radio-remote signal; normal `0x21F` periodicity (100 ms) and offsets remain unchanged. The AEE2004 and AEE2010 generators overlay the final output after physical MODE/SRC remapping, preserving scroll position/overflow bits; on AEE2004 with **Replace MODE with SRC** a virtual Source uses the MODE bit, like a physical SRC press. It never changes physical `RadioRemote` state or its volume-scroll interpreter. A physical button cancels the virtual press instead of combining commands or resuming it later. Steering-wheel emulation's existing `0x0A2` behavior is preserved.

The demo bridge explicitly refuses this command; the PC server returns the fixed refusal fixture `data/api/multimediaControl.json`, never a simulated success. No additional native API calls are made. Run `python test/multimedia_control/run_tests.py` for native frame/pulse tests. Device checks still needed: recognition of the 150 ms press/release (on AEE2004 radios too), all six commands while the webapp is visible, radio/Bluetooth/USB behavior (mute pausing each media source), physical-stalk interruption and disconnect during a press.
