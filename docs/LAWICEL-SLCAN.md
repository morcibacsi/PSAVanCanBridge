# Lawicel (SLCAN) over WebSocket

The bridge acts as a Lawicel/SLCAN CAN adapter on a WebSocket, so CAN tools can
watch and send frames on one of its buses over WiFi.

```
ws://<bridge>/slcan?bus=dst    destination bus (default)
ws://<bridge>/slcan?bus=src    source bus
```

`bus` also accepts `destination`/`2` and `source`/`1`. One client at a time:
a new connection replaces the old one.

`&mute=1` (or `mute=true`), e.g. `/slcan?bus=dst&mute=1`, silences the
bridge's own frames on that bus for as long as the client is connected: the
scheduled and immediate messages of the protocol handler and the UDS/diagnostic
jobs on that bus are dropped (`MutableTransportLayer`), so only the client
drives the bus, for example to feed a bench cluster car state of its own. The
bridge still receives and translates, the other bus is unaffected, and its
sending resumes as soon as the client disconnects or is replaced. Muting is
only available on CAN buses; the serial console prints when it starts and ends. The socket is separate from `/ws`
(bus monitor and diagnostics), so both can be used at once.

## Protocol

Commands are the Lawicel ASCII commands, ending in CR (`\r`); LF also ends a
command, so CRLF works. A WebSocket message may hold several commands or part of
one. Replies and received frames come back as text messages; one message may
hold several lines. OK is `\r`, an error is BEL (`\a`).

| Command | Reply | Notes |
|---|---|---|
| `\r` | `\r` | Tools send these to flush. |
| `S0`–`S8`, `sxxyy` | `\r` | Accepted while closed and ignored: the bridge sets the bit rate. |
| `O` | `\r` | Opens the channel: frames stream and `t` sends. |
| `L` | `\r` | Listen-only: frames stream, `t` is refused. |
| `C` | `\r` | Closes the channel (also accepted when closed). |
| `tIIILDD..` | `z\r` | Sends an 11-bit frame, 0–8 bytes. Only while open with `O`. |
| `F` | `F00\r` | Status flags; open channel only. |
| `V` / `v` / `N` | `V1013\r` / `v1013\r` / `NPSAB\r` | Version, serial number. |
| `Z0` / `Z1` | `\r` | Timestamps off/on. |
| `M`, `m`, `W`, `X`, `U`, `Q` | `\r` | Accepted, no effect. |
| `T`, `r`, `R`, others | `\a` | Extended and remote frames are not supported. |

Received frames are `tIIILDD..\r`, with a 4-digit timestamp (milliseconds within
the minute, hex) before the CR when `Z1` is on.

The stream carries every frame on the selected bus: the ones the bridge receives
and the ones it sends itself, since a real adapter on that bus would see both.
Frames the client sent are not echoed back, as with a real adapter.

`O` and `L` are refused on a VAN bus (an AEE2001 source): VAN identifiers and
frame lengths do not fit Lawicel frames.

## Implementation

- `src/Protocol/Lawicel/LawicelSession.hpp`: platform-neutral command parser,
  replies and frame formatting. Tests: `python test/lawicel/run_tests.py`.
- `src/Platform/Esp/Helpers/WebServer/Endpoints/LawicelWebSocketEndpoint.*`: the
  `/slcan` endpoint. Commands are parsed on the HTTP server task. Frames the
  client sends go to a queue per bus (64 frames; a full queue answers BEL) and
  are sent by that bus's send task (`SendToSource`/`SendToDestination`) right
  after it wakes, so the transport is used from its usual task. A pass sends up
  to 4 frames in order and never two with the same ID, so frames of one ID
  queued back to back leave about 10 ms (one tick) apart. That paces ISO-TP
  consecutive frames for receivers that ask for a 10 ms separation time, and
  allows up to about 400 frames per second per bus (enough to replay a busy
  bus capture). Bus frames come from
  the transport logger callbacks in `main.cpp` and are batched into two 2 KB
  buffers sent asynchronously, so the bus tasks never wait on the network.
  Frames that do not fit while a batch is in flight are dropped and counted on
  the console.
- Sending onto the car's bus is the client's responsibility: frames go out as
  given, next to the bridge's own scheduled messages.
