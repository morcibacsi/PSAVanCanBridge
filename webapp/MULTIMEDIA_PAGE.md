# Multimedia page

Open **Multimedia** on Home to see what the NAC is playing. The page reads the native **Media** or **Radio** API documented in `_webportal-nac-reference/` and uses the Setup frame (`SETUP_PAGE.md`): a top bar with back, title, status and **Refresh**, with the content in a `Scroller` with an up/down tap rail.

## Reading rules

- The page reads all sixteen getters once when it opens (after it is attached; nothing is read while the app mounts), whenever **Refresh** is tapped, and every 3 seconds while the **Live** switch is on. Live is on by default; the user can switch it off. It stops when the page closes, and reopening the page turns it on again.
- Every getter is invoked on its bridge (`Media.GetTrackName()`, not a detached reference). A missing bridge or member shows **Not exposed**, an exception shows **Read failed**, a value outside the documented contract shows **Invalid response**, and an empty string shows **Empty**. One failure never hides the other readings.
- Readings stay on the device: no report, upload or WebSocket traffic.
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

When `Media.GetMediaState()` does not return a valid player state (invalid value, empty, failed or not exposed), the Radio view opens. Otherwise, when `Media.GetTypeName()` reports the tuner (11 Tuner FM/AM/DAB, 20 FM traffic announcement or 21 DAB news), the Radio view opens; any other valid type opens the Media view. Without a valid type, Radio is chosen when the band or frequency reads correctly. The **Media | Radio** buttons switch the view without reading again, and the status line keeps showing the detected active source. Below the now-playing panel, every reading of the shown domain is listed with its API name, so device behavior can be checked value by value.

## Validation

`npm.cmd test` checks that only these getters are invoked (with their bridge as receiver), nothing is read during app mount, failures stay isolated, the tuner type selects Radio, frequencies are formatted per band, Live re-reads and stops on leaving, and no sockets or reports are created. On PC (`index.html`) the APIs are absent and every value shows **Not exposed**. Verify actual values, the PTY type, the DAB frequency meaning and Live behavior on the NAC; the reference documentation does not prove what a firmware exposes.
