# Multimedia page

Open **Multimedia** on Home to see what the NAC is playing. The page reads the native **Media** or **Radio** API documented in `_webportal-nac-reference/` and uses the Setup frame (`SETUP_PAGE.md`): a top bar with back, title and status, and as actions the **Media | Radio** view buttons, a **Live** toggle and an icon **Refresh** button. The content sits in a `Scroller` with an up/down tap rail: a now-playing card (a play/pause/stop tile for media or a band tile for radio, then tags, title and details) above the remote-control deck.

## Reading rules

- The page reads all sixteen getters once when it opens (after it is attached; nothing is read while the app mounts), whenever **Refresh** is tapped, and every 3 seconds while the **Live** switch is on. Live is on by default; the user can switch it off. It stops when the page closes, and reopening the page turns it on again.
- Every getter is invoked on its bridge (`Media.GetTrackName()`, not a detached reference). A missing bridge or member shows **Not exposed**, an exception shows **Read failed**, a value outside the documented contract shows **Invalid response**, and an empty string shows **Empty**. One failure never hides the other readings.
- Readings stay on the device: no report or upload. Only explicit remote-control taps create WebSocket traffic.
- `Media.Audio.configure()` changes audio routing and is not called. The `audioAvailable`/`audioLost` events are not subscribed.

## Getters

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

When `Media.GetMediaState()` does not return a valid player state (invalid value, empty, failed or not exposed), the Radio view opens. Otherwise, when `Media.GetTypeName()` reports the tuner (11 Tuner FM/AM/DAB, 20 FM traffic announcement or 21 DAB news), the Radio view opens; any other valid type opens the Media view. Without a valid type, Radio is chosen when the band or frequency reads correctly. The **Media | Radio** buttons switch the view without reading again, and the status line keeps showing the detected active source.

## Validation

`npm.cmd test` checks that only these getters are invoked (with their bridge as receiver), nothing is read during app mount, failures stay isolated, the tuner type selects Radio, frequencies are formatted per band, Live re-reads and stops on leaving, and reads create no sockets or reports. Remote-control tests cover each action, pending-tap suppression, errors without retries and cancellation on leaving. On PC (`index.html`) the APIs are absent and every value shows **Not exposed**; remote buttons are disabled with a **Demo bridge** label. Verify actual values, the PTY type, the DAB frequency meaning and Live behavior on the NAC; the reference documentation does not prove what a firmware exposes.

## Remote controls

The deck sits under the now-playing card. **Previous**, the centre key and **Next** are round icon buttons (76 px, centre 96 px) in the middle; **Source** is a labelled 64 px button on the left and **Volume −** / **Volume +** are on the right. Icons are CSS shapes (no fonts or images). Below 640 px the round keys take their own row and Source/volume move under them; at 1200 px and wider everything is scaled up. The selected Media/Radio view does not change the target: commands act on the NAC's actual active source. Previous/Next may seek stations on radio. Source cycles sources. The centre key sends `mute`, which emulates simultaneous volume up/down: the owner confirmed it mutes radio and pauses media. It follows the detected active source (not the view): **Play/pause** with a play/pause icon when the source is media, **Mute** with a muted-speaker icon otherwise. The UI does not claim a play/pause or mute state.

Each explicit tap uses the existing bridge (`request(method, path, data, done)`) at the boot endpoint with `?api=1`:

```json
{"method":"POST","path":"multimediaControl","data":{"action":"mute"}}
```

The six exact action names are `previous`, `next`, `volumeDown`, `volumeUp`, `mute`, `source`. Firmware accepts only an AEE2010 destination and one press at a time. Success is `{"ok":true,"data":{"accepted":true}}`, meaning accepted for output, not confirmed by the NAC. Refusals are `{"ok":false,"error":"..."}` (unsupported destination, malformed/unknown action, busy). No arbitrary frame bytes or durations are accepted. Buttons stay disabled during the request and for 350 ms after its reply, keeping their normal look while the tapped key stays lit. Progress, **accepted** and errors replace the top-bar status line (green or red) for 4 s, then the read status returns. With the demo bridge the keys are disabled and the status line says so. Requests are never retried automatically, and leaving cancels the browser request and timers. Cancellation cannot undo an accepted command; firmware always owns release, including after a disconnect.

`CarState.MultimediaControlState` holds one request under a nonblocking mutex. `BridgeRuntime` advances it in the destination output loop: press for 150 ms, then release with a 150 ms gap before another request. Each transition uses the existing immediate radio-remote signal; normal `0x21F` periodicity (100 ms) and offsets remain unchanged. The AEE2010 generator overlays the final output after physical MODE/SRC remapping, preserving scroll position/overflow bits. It never changes physical `RadioRemote` state or its volume-scroll interpreter. A physical button cancels the virtual press instead of combining commands or resuming it later. Steering-wheel emulation's existing `0x0A2` behavior is preserved.

The demo bridge explicitly refuses this command; the PC server returns the fixed refusal fixture `data/api/multimediaControl.json`, never a simulated success. No additional native API calls are made. Run `python test/multimedia_control/run_tests.py` for native frame/pulse tests. Device checks still needed: recognition of the 150 ms press/release, all six commands while the webapp is visible, radio/Bluetooth/USB behavior (mute pausing each media source), physical-stalk interruption and disconnect during a press.
