# v14 VAN board / TSS463

Build with `pio run -e esp32_v14_van`. Board selection is
`PIO_INI_BOARD_ESP32_v14_VAN`, with `BOARD_SECOND_CAN_TYPE=4`.

Confirmed ESP32 wiring:

| Signal | GPIO |
| --- | --- |
| TSS463 SPI CS | 32 |
| SPI MISO | 5 |
| SPI MOSI | 33 |
| SPI SCK | 25 |
| VAN transceiver RX / RMT | 21 |
| LED | 2 |

TX, arbitration, framing, CRC, ACK and in-frame reply timing belong to the
TSS463 controller. `Tss463VanAdapter` implements `IVanMessageSender`; the
existing `ESP32_RMT_VAN_RX` supplies `IVanMessageReceiver`. The ESP32 does not
drive a VAN TX GPIO on this board. The existing `BOARD_CAN2_TX_PIN` value is
unused by this branch; GPIO32 is the SPI CS signal.

The adapter uses the library's `Tss463EspIdf` SPI transport, `TSS46X_VAN::begin`
for controller initialization, and `message_available` for completion status.
Mailbox programming uses the library's public register API and register
structures. The wrapper owns its fixed mailbox layout and deliberately does
not call the high-level `set_channel_for_*`, `reset_channels`, or
`reactivate_channel` APIs after initialization. Those APIs maintain a separate
cached layout and can rewrite/rearm every configured channel. Combining them
with the wrapper's layout would invalidate its RAM allocation or replay TX.
No library source changes are required.

## Channel assignments

Edit `vanChannels` in `src/Platform/Esp/main.cpp`. Every entry has a hardware
channel, mode, identifier, payload capacity and optional bridge slot.
Hardware channels range from 0 to 13. Identifiers range from 0 to 0xFFF.
Capacity excludes the mailbox's one-byte status prefix and cannot exceed
28 bytes. Transmit/query routes may share a physical channel: reserve the
largest capacity among its routes plus one status byte, once per channel.
The total must fit in 128 bytes. Other shared-channel combinations, duplicate
routes and duplicate ACK/reply slots are rejected at startup. The constructor
copies the map, so the caller's array need not persist.

| Channel | Mode | Identifier | Capacity | Bridge slot |
| --- | --- | --- | --- | --- |
| 13 | SharedTx | Any unlisted normal/query ID | 28 | — |
| 10 | Transmit | 0x5E4 | 2 | — |
| 10 | Query | 0x564 | 28 | — |
| 0 | Ack | 0x8C4 | 6 | 0 |
| 1 | Ack | 0x9C4 | 2 | 1 |
| 2 | Ack | 0x744 | 12 | 2 |
| 5 | Reply | 0x4EC | 12 | 0 |

This map reserves 94 RAM bytes. For example, to assign normal identifier
0x524 to channel 7, add `{ 7, VanChannelMode::Transmit, 0x524, 7 }`. This
reserves eight additional bytes. Choose its capacity from the message's
actual maximum payload. An explicit route that is too small is rejected;
it does not silently fall back to SharedTx.

`Transmit` and `Query` route by identifier and operation. Route definitions
remain immutable even as the hardware channel's current tag changes. At most one
`SharedTx` entry can supply a fallback for both operations. Query capacity
is the maximum reply payload, rather than the zero-byte request payload.
`Ack` and `Reply` route by bridge slot: existing `SetAckIdentifier` and
`SetRequestedReplyFrame` calls can change the identifier within that reserved
mailbox. Reserve additional slots in the map before using them. ACK capacities
must accommodate the entire incoming frame, even though RMT delivers its data.

ACK and reply mailboxes start disabled. Display emulation enables the existing
three ACK IDs. The existing CDC handler controls reply slot 0. A background
task polls every 10 ms (at least one RTOS tick) and rearms completed ACK/reply
mailboxes. SPI operations are protected by a mutex shared with the existing
transport TX task. Hardware handles ACK and RTR deadlines without an ESP task
callback; rearming latency still limits how quickly the same mailbox can accept
another frame. RMT capture continues during controller configuration.

Runtime mailbox updates never put the controller in Idle. Idle disables VAN
transmission and reception immediately, so it aborts a frame already on the
wire. Field logs showed exactly that: an 8C4 was acknowledged, its feedback 564
query started, and the mailbox task then entered Idle to rearm the 8C4 ACK
channel. The query ended with CHER (`TX 564 failed`), RMT saw a 564 header
without reply data, and later 5E4 frames failed the same way. The datasheet
allows channel updates in active mode while `TXG` and `RXG` are clear.
`WaitLineQuiet` polls for that state (bounded to 8 ms). `WriteChannel` first
disables the mailbox with a single status write, then writes tag, mask and
payload, and enables it with a single final status write. A passive rearm is
deferred to the next service pass while the line is busy. Submission and
ACK/reply changes proceed after the bounded wait, because they only rewrite a
mailbox they have just disabled. Idle is used only by `Start` and recovery.

### Hardware retransmission

The library initializes Transmit Control (0x01) to `0x03`, i.e. `MR=0`: one
attempt, no retransmission after a real TX error. Its source comment reads
"Maximum Retries = 0x01", but MR occupies bits 7..4. The adapter rewrites the
register to `0x33` (MR=3, VER=001, MT=1) after every `begin()`, at start and in
recovery. A frame then gets up to four attempts before CHER. Arbitration loss
never counts against MR.

The second field log showed why this matters. Failures arrived in bursts lasting
about a second. `TX 5E4 failed: status=1E last=1A error=04` is channel 10 with
CHER and ACKE: the frame went out intact (RMT decoded it with a valid FCS), but
it was not acknowledged. `TX 564 failed: status=EE last=1A error=01` is FV
during the in-frame reply; RMT saw the 564 request with no reply data. With
MR=0, each of these became an application-level failure. The cause of the
missing ACKs and replies themselves is not yet known.

The sender serializes application TX, matching the bridge's existing queue and
availability contract. Completed normal TX is disabled; it is never rearmed
by configuring a different mailbox. After a query finishes transmitting, its
deferred-reply listener remains active until that channel is reused. A dedicated
query channel therefore preserves the listener while other channels transmit.
A channel assigned multiple explicit transmit/query routes is instead disabled
at query completion, including the deferred-wait state. Its next operation
disables and reconfigures that same physical mailbox before enabling it. Thus
`0x5E4` and event-triggered `0x564` alternate through channel 10 without leaving
a separate `0x564` listener active. The next periodic `0x5E4` switches it back
to normal transmit mode. Handler periods and event triggers remain unchanged.
This follows the existing bridge's known-working workaround. It supports
in-frame replies; a late deferred reply is still captured by RMT, but the shared
channel no longer acknowledges that reply after its request has completed.
A SharedTx fallback query loses its listener when the next unlisted frame reuses it.
`SetQueryRequesterAckEnabled` applies to subsequent queries.

The original TSS463C datasheet (7601B, pages 45-46) warns that a reply received
before a pending local request transmits can produce the illegal combination
RNW=1, RTR=1, CHTx=0, CHRx=1. The wrapper detects this state, disables that
query mailbox in confirmed Idle and releases the application TX queue without
waiting for the global one-second recovery timer. It logs the ID and channel
status. RMT continues to deliver the received frame.

Channel-number priority selects the lowest ready channel; exact masks for
`0x5E4` and `0x564` do not overlap. Because the wrapper serializes local TX,
ordinary simultaneous-transmit priority does not explain the observed symptom
by itself. The illegal reply-request race is a documented possible cause, not
a confirmed diagnosis of the car's intermittent behavior.

The adapter and its mailbox task are intended to live for the application
lifetime, as in the bootstrap. SPI is initialized on the selected host by this
adapter; it does not attach to a host already initialized with unknown pins.
SPI or synchronization faults suspend submissions and schedule controller
reinitialization through the library. A TX mailbox that remains incomplete for
one second also schedules a reset. Completed TX is checked before applying the timeout, so delayed task
servicing does not reset a successfully completed transmission.

Recovery runs under the same SPI mutex and restores the desired enabled ACK
and prepared-reply mailboxes, including their payloads. It discards uncertain
application TX and deferred query listeners instead of replaying a possibly
already transmitted command. RMT remains active. Failed recovery attempts are
limited to once per second; a persistently faulty controller remains unavailable.
The library configuration cache is recreated before calling `begin()` so a
reinitialization does not activate channels partway through initialization.

Serial logs distinguish `SPI/controller fault`, `TX timeout`, `TX %03X failed`
(with channel, last-message and last-error status) and, during start or
recovery only, `Controller did not enter idle`. Timeout logs include the identifier, hardware
channel, channel status, line status, transmit status, last message/error and
interrupt registers. `Controller recovered` confirms restoration. These logs
help identify the trigger; successful mock recovery does not establish the
physical cause of an intermittent failure on the board.

## Build compatibility

`src/CMakeLists.txt` contains an application-side driver dependency shim.
The library compares `IDF_VERSION`, but ESP-IDF CMake exposes
`IDF_VERSION_MAJOR/MINOR/PATCH`; the empty variable selects the legacy `driver`
dependency even on IDF 6. The shim links the split GPIO and SPI components
without editing the library. An upstream fix can use the major/minor variables
to select split driver components for IDF 5.3 and later. Remove the shim once
that fix is included in an updated library.

## Validation

Run `python test/tss463/run_tests.py` with Clang and a host C++ toolchain.
It compiles the production wrapper and the library's controller initialization
against a register mock. Checks include routing, maximum payload boundaries,
pending TX protection, no replay, query/deferred state, persistent ACK/replies,
disabled slots, busy-line rearm deferral, transport failure and invalid RAM/channel maps.
Recovery checks cover stuck TX, transient SPI and synchronization faults,
persistent failures with retry backoff, preservation of enabled and disabled
passive slots, no stale TX replay and completed TX serviced after the timeout.
The shared-channel regression alternates `0x5E4` and `0x564` 100 times, checks
busy-mailbox protection, per-route payload limits, both query completion states,
one-time RAM allocation and cleanup of received-before-transmitted queries.
In active mode the mock allows only status writes to an enabled channel; tag,
mask and message RAM writes require that channel to be disabled. A regression
reproduces the field failure: with a 564 query pending and the line busy, an
ACK rearm is deferred and no Idle command is issued.

Build the v14 target and the existing ESP32 HULP, ESP32-C6 LP-core and ESP32-C3
CAN targets to verify component compatibility. Physical SPI/VAN signaling,
ACK/reply operation and RMT receive capture still need verification on the board.
The library's VAN speed presets assume an 8 MHz controller oscillator.
