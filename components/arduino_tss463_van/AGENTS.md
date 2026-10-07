# TSS46x VAN Library Guide

## Project purpose

This library drives Atmel TSS463C/TSS461 VAN data-link controllers. It supports Arduino (AVR, ESP32, STM32) and native ESP-IDF (TSS463C, IDF 5.2+). `TSS46X_VAN` implements the controller/channel/message logic once, while `ITss46x` hides whether registers are reached through the TSS463C Motorola SPI interface, the TSS461 parallel Intel-style bus, or a serial-output diagnostic stub.

Keep common controller and SPI protocol code standard C++ without Arduino/ESP-IDF includes or platform conditionals. Platform APIs belong in adapters. Preserve Arduino public includes, constructors and methods. Prefer build-system source selection; the ESP-IDF adapter's outer guard is necessary because Arduino recursively compiles `src/`, and ESP32 Arduino defines `ESP_PLATFORM` too.

The current design is intentionally small and close to the register model. Applications choose channel numbers and message types explicitly, allocate the transport and `TSS46X_VAN` objects themselves, poll channel state, read raw-ish frames, and explicitly rearm channels. It is not a FIFO or a queued messaging API.

## Codebase structure

- `src/itss46x.h` defines the low-level byte/block register-access interface used by the common VAN layer.
- `src/tss463_spi.h/.cpp` implement platform-independent TSS463C Motorola framing, initialization/reset, synchronization checks, block accesses and timing gaps through four small adapter hooks.
- `src/tss463.h/.cpp` retain the Arduino `Tss463(uint8_t, SPIClass*)` adapter with mode-3/MSB-first transactions and GPIO chip select.
- `src/tss463_esp_idf.h/.cpp` provide `Tss463EspIdf`. The application initializes/frees the SPI bus; `begin()/end()` attach/remove the owned device. Manual CS and a bus lock span each complete frame. Use one task or external locking around all controller/adapter calls; driver bus locking does not serialize calls on the same object. Inspect `last_error()` and `synchronization_errors()` because common return values do not report transport errors.
- Root `CMakeLists.txt` selects common + ESP-IDF sources only; `idf_component.yml` declares IDF 5.2+. `examples/esp_idf/` is a native example. `tests/CMakeLists.txt` builds framework-free controller regressions and adapter mock tests; `.github/workflows/build.yml` defines the real framework build matrix.
- `src/tss461_intel.h` and `src/tss461_intel.cpp` implement the same register interface over a directly connected multiplexed address/data bus for the TSS461. This backend has distinct reset and bus-timing assumptions and is not validated by the TSS463C software reference.
- `src/tss46x_with_serial.h` and `src/tss46x_with_serial.cpp` are a diagnostic/mock-like backend: writes are printed to `HardwareSerial`; reads return zero. It cannot emulate controller state.
- `src/tss46x_definitions.h` contains global register addresses, fixed line-speed values, the 14-channel count, channel-base calculation, and message-RAM address conversion.
- `src/tss46x_register_structs.h` maps the interrupt-enable, ID/command, message-pointer, and length/status bytes into C++ unions with bitfields.
- `src/tss46x_van.h` and `src/tss46x_van.cpp` contain the public API and common controller logic: initialization, channel state construction, compact message-RAM layout, TX/RX/reply setup, polling, reading, and rearming.
- `examples/` supplies the effective usage examples. The reader/monitor sketches poll `message_available()`, call `read_message()`, then `reactivate_channel()`; other sketches configure recurring transmit and reply channels.
- `readme.md`, `library.properties`, and `keywords.txt` provide Arduino packaging and introductory usage information.

## Architecture

`TSS46X_VAN` owns an `ITss46x*` but does not own or delete it. Legacy public overloads first apply the identifier-mask compatibility rule, then forward to explicit-mask overloads. Each explicit-mask overload describes its message type with a small `ChannelConfiguration` containing `RNW`, `RTR`, `RAK`, `DRAK`, `CHTx`, and `CHRx`. The shared `configure_channel()` helper constructs a proposed channel state, calculates a complete compact message-RAM layout, and commits only if the proposed layout fits. Structural changes enter confirmed controller Idle mode, rebuild payload RAM and all channel registers from cached state, then reactivate. Hardware performs arbitration, framing, FCS, ACK timing, retries, and DMA-like buffer access.

There is no separate controller, interrupt, or error object. Global setup and channel/message operations are combined in `TSS46X_VAN`. Completion is normally polled from each channel's length/status register; the library does not install an ISR or dispatch callbacks. Low-level register methods are public through `ITss46x`, so applications can bypass the high-level layer.

## TSS463C programming model used by the library

- Fourteen entries in `channels[14]` cache whether the channel is configured, its identifier/mask and command state, payload capacity, physical buffer size, assigned RAM location, initial length/status byte, and any configured TX/reply payload needed to rebuild RAM after compaction.
- `CHANNEL_ADDR(n)` is `0x10 + n * 8`. Offsets `+0/+1` hold the 12-bit identifier and command bits, `+2` holds seven-bit `M_P` plus `DRAK`, `+3` holds five-bit `M_L` plus `CHER/CHTx/CHRx`, and `+6/+7` hold the identifier mask.
- `GETMAIL(pointer)` maps a seven-bit message pointer to `0x80 + pointer` in the 128-byte message RAM.
- Every setup helper sets `EXT=1`. `RAK` is configurable for normal TX and outgoing reply requests. Receive-like helpers use `DRAK` to enable/suppress generated ACKs.
- Channel setup always receives an explicit 12-bit identifier mask. Mask bit 1 means compare and 0 means wildcard; offset `+6` receives mask bits 11..4 and bits 7..4 of `+7` receive mask bits 3..0.
- Normal TX, normal RX, reply request, receive-without-request, immediate reply, deferred reply, and reply-request detection are represented by their documented `RNW/RTR/CHTx/CHRx` combinations.
- `M_L` and `BufferSize` are both the public payload capacity plus one. The public argument remains payload length or receive payload capacity. Hardware byte `M_P+0` is metadata; payload starts at `M_P+1`. Payloads above 30 bytes are rejected, so normal channels never accidentally use linked-channel `M_L=0`.
- `CHER` is only observed when callers inspect the returned status union. The library does not decode or recover from it. `reactivate_channel()` restores the cached initial length/status byte, thereby clearing completion/error state and returning that message type to its initial state.
- Interrupt Enable is fixed to `0x82` during `begin()`, but Interrupt Status/Reset are not processed. Retries are fixed by Transmit Control `0x03`; this actually encodes `MR=0`, required `VER=001`, and `MT=1`.
- Linked channels are not intentionally supported.

## Initialization flow

Applications must initialize the chosen hardware interface first where required. In particular, examples construct/begin an Arduino `SPIClass`, then construct `Tss463`, construct `TSS46X_VAN`, and call `begin()`.

Native ESP-IDF initializes the SPI bus, constructs `Tss463EspIdf(host, csPin)`, calls its `begin()` to attach the device, then constructs `TSS46X_VAN` and calls its `begin()`. Device attachment does not reset/activate the controller. Remove the device before freeing the bus; neither the adapter nor the controller owns the bus or the other object.

`begin()` calls `tss_init()`, which currently performs this exact sequence:

1. `_sender->init()`; for TSS463C this selects Motorola SPI and internally resets the controller with two zero bytes.
2. `reset_channels()` writes all eight bytes of every one of the 14 channel slots and marks each software entry unoccupied. The written length/status byte is `0x0B` (`M_L=1`, `CHER=0`, `CHTx=1`, `CHRx=1`), making the channel inactive without requesting abort.
3. Write Line Control using a fixed value for 62.5 or 125 kbit/s with an assumed 8 MHz controller clock.
4. Write Transmit Control `0x03`.
5. Write Interrupt Enable `0x82`.
6. Zero all 128 message-RAM bytes in one block write while the controller remains in its post-reset Idle mode.
7. Write `ACTI` (`0x10`) to the write-only Command register after channel/global-register/message-RAM initialization is complete.

No Line Status polling confirms reset, idle, or activation. No stale interrupt flags are cleared. Application channel configuration normally occurs after the controller has already been activated.

## Transmit flow

`set_channel_for_transmit_message()` validates that the channel number is below 14, the payload is at most 30 bytes, and a configured channel retains the same identifier. It caches the complete proposed configuration and payload, calculates a compact layout, enters Idle, restores every cached TX/reply payload at its assigned `M_P+1`, rewrites all channels, and then reactivates. Writing payloads before the channel registers prevents transmission from observing an incomplete rebuilt buffer.

There is no blocking wait. The caller polls `message_available()` and interprets `CHTx`/`CHER`, or may use `get_last_channel()`. `reactivate_channel()` writes the cached initial status byte to start the same configured operation again. Hardware retry behavior is fixed by Transmit Control; retry count, Last Error, TOK/TE interrupts, and arbitration status are not exposed by the high-level API.

`set_value_in_channel()` updates one payload byte at the channel's current assigned location and mirrors it in the MCU-side payload cache so a later repack preserves the update. Invalid channels and indexes outside the configured payload capacity are ignored. It still does not coordinate with `TXG`.

## Receive flow

`set_channel_for_receive_message()` configures `RNW=0`, `RTR=1`, `CHRx=0`, `CHTx=0`, and `M_L=maximum payload+1`. Its `setAck` argument maps to `DRAK`: `setAck==1` permits ACK generation (`DRAK=0`); other values suppress it (`DRAK=1`). In the legacy overload, identifier zero produces a wildcard monitor channel; the explicit-mask overload can instead pair tag zero with mask `0xFFF` for an exact identifier-zero filter.

Applications poll `message_available(channel)` for `CHRx` (examples sometimes also test `CHTx` or `CHER`). `read_message()` reads the hardware-mutated ID/tag bytes, extracts `M_P`, reads the metadata byte at `M_P+0`, extracts the actual five-bit payload length, and reads that many bytes from `M_P+1`. It returns a byte sequence consisting of the ID-high byte, the ID-low/received-command byte, and payload. Hardware rewrites only the received identifier tag into the channel registers; `read_message()` therefore preserves the low-ID nibble and matched/configured EXT from channel offset `+1`, then replaces its configured RAK/RNW/RTR bits with `RRAK/RRNW/RRTR` from message-status bits 7..5. The caller must provide enough space; the largest normal result is 32 bytes.

After consuming the data, the caller must call `reactivate_channel()` to clear `CHRx` and rearm reception. There is no automatic rearm and no receive queue.

For a polling normal-receive channel, use this lifecycle in order: wait until raw status bit 0 (`CHRx`) is 1, call `read_message()` to copy the complete frame, then call `reactivate_channel()`. The named bitfield view is convenient on known toolchains, but its allocation order is implementation-defined; portable application checks should use `message_available(channel).Value & 0x01`. `CHTx` is unchanged/don't-care for this channel type and must not be used as its fresh-frame indication. `read_message()` neither checks freshness nor consumes, clears, or rearms the channel; calling it without a fresh `CHRx` can race the controller's DMA-like writes and return stale or internally inconsistent identifier, metadata, and payload bytes. If raw status bit 2 (`CHER`) is set instead, message RAM is not a valid completed-frame snapshot; inspect the error status and reactivate without calling `read_message()`.

## Interrupt and status handling

The library is polling-based despite enabling one receive interrupt source. It writes Interrupt Enable `0x82` (`RST/fixed high bit plus ROKE`) but never reads Interrupt Status and never writes Interrupt Reset. RNOK, receive error, transmit OK, and transmit error interrupts are not enabled. No ISR is registered and no interrupt pin is part of the public constructors.

`message_available()` returns the raw per-channel `M_L/CHER/CHTx/CHRx` union. `get_last_channel()` reads the complete four-bit IDTR field from Last Message Status, excluding the retry-count nibble. It returns raw values 0..15; only 0..13 are valid channel numbers, and reserved values 14/15 are not mapped to a valid channel. Last Error Status and Transmission Status are unused. Interrupt flags are neither correlated to Last Message Status nor cleared by this library.

## Buffer and RAM management

The 128-byte message RAM uses one deterministic compact layout. Configured channels are visited in numeric order; each receives the next free offset and consumes `BufferSize = PayloadCapacity + 1`. Layout totals use 16-bit arithmetic, exact 128-byte occupancy is valid, and a proposed 129-byte layout fails before software or hardware state is committed. Zero-payload channels consume one unique metadata byte. No heap allocation, free list, fragmentation state, or linked channels are used.

Every structural set/resize/disable operation recalculates the whole layout. This operation is deliberately destructive: unread RX data and old controller-RAM contents are not preserved. Cached TX/reply payloads are rewritten when their channels move. `read_message()`, `reactivate_channel()`, and `set_value_in_channel()` do not recalculate the layout; reads use the channel's programmed `M_P`, and reactivation restores only the cached status byte.

## Concurrency and timing assumptions

- Calls are synchronous at the register-transfer level but TX/RX completion is non-blocking and application-polled.
- Structural reconfiguration uses a bounded Line Status poll to confirm Idle with `TXG=RXG=0`; failure leaves the proposed software configuration uncommitted and issues a best-effort ACTI restoration.
- No separate application/ISR lock serializes SPI access. Each complete TSS463C frame, including Motorola initialization, is enclosed by one `beginTransaction()`/`endTransaction()` pair: begin before asserting chip select and end after releasing it. Shared-bus interrupt coordination still depends on the Arduino core's SPI transaction and interrupt-registration contract.
- Structural channel configuration, compaction, disable, and reset enter confirmed Idle mode before rewriting pointers or payload RAM. Nonstructural `reactivate_channel()` and `set_value_in_channel()` still assume the caller is not racing hardware.
- Receive buffers must be read before rearming. Transmit buffers must not be changed while hardware may be using them.
- C++ bitfield ordering is assumed to place the first declared `uint8_t` field in the least-significant bit, as on the tested Arduino toolchains.
- The TSS463C SPI clock request is fixed at the datasheet maximum of 4 MHz. Controller line-rate constants and the SPI timing-gap delays assume an 8 MHz TSS46x XTAL clock; XTAL is independent of the SPI SCLK rate.

## Public API expectations

- Construct a transport, then `TSS46X_VAN`, and call `begin()` once before configuring channels.
- The `set_channel_for_*` methods configure and immediately arm a hardware channel for their named VAN operation. Their length argument is payload length/capacity, not raw `M_L`.
- Every message-type setter has its original identifier-only signature plus an explicit-mask overload. Legacy calls interpret identifier `0x000` as match-all (`mask=0x000`) and every nonzero identifier as exact (`mask=0xFFF`). Explicit-mask calls use the supplied 12-bit tag and mask directly; use tag `0x000`, mask `0xFFF` to match identifier zero exactly.
- A channel is software-owned after successful setup and may only be set again with the same identifier until `disable_channel()` is called.
- `message_available()` is a raw status poll, not a Boolean; interpret its bits in conjunction with the configured message type.
- `read_message()` returns two identifier/command bytes followed by payload and writes the total returned byte count through `length`.
- `reactivate_channel()` rearms the previously configured operation by restoring its initial status byte; it does not rewrite payload, identifier, pointer, or mask.
- `disable_channel()` immediately removes the channel from the compact layout and moves/rebuilds later channels. `reset_channels()` clears all cached configurations, leaving zero message-RAM consumers. Both keep the controller itself initialized.

## Known implementation limitations

- No receive FIFO, software queue, callback, or ISR framework.
- No high-level interrupt status/reset handling.
- No detailed Last Error/Transmission Status decoding or error recovery.
- No linked-channel API.
- No explicit idle, sleep, wake, general-reset, re-arbitrate, or documented abort API.
- No configurable retry count, module type, line diagnosis, pulsed coding, inversion, oscillator frequency, or arbitrary VAN bitrate.
- `EXT` is always enabled by channel setup helpers.
- No ownership/lifetime management for transport objects.
- The serial backend logs writes but does not simulate reads or state transitions.

These are limitations of the present design, not automatically defects.

## Important implementation gotchas

- The low identifier nibble shares a byte with `EXT/RAK/RNW/RTR`; `read_message()` reconstructs that combined byte from the hardware-mutated identifier, matched/configured EXT, and received RAK/RNW/RTR mailbox metadata.
- A mask bit of 1 compares and 0 wildcards. Existing identifier-only APIs preserve the legacy `0x000` match-all convention; advanced filters and exact matching of identifier zero require an explicit-mask overload.
- Hardware may replace the configured tag with the actual received identifier after a masked match; the cache retains the configured identifier while `read_message()` reads the current hardware tag.
- Channel priority is by lowest channel number, not mask specificity.
- `M_L` includes metadata; received payload begins at pointer + 1.
- `CHTx` and `CHRx` are state-machine fields whose meaning depends on `RNW/RTR`, not generic ready flags.
- `DRAK=1` is passive/sniffer behavior; it suppresses ACK but does not broaden identifier acceptance.
- The status unions rely on implementation-defined C++ bitfield layout.
- The public argument named `messageLength` is not the number of bytes returned by `read_message()`; the latter adds two ID/command bytes.

## Datasheet reference

Consult `TSS463C-DATASHEET-REFERENCE.md` before changing any code that interacts with TSS463C registers, SPI, channel states, ACK behavior, interrupts, or message RAM. It is the primary software-oriented reference for this repository; use the original manufacturer datasheet for electrical/timing details or if the two disagree. Confirmed and suspected implementation problems are tracked separately in `TSS463C-IMPLEMENTATION-REVIEW.md`.
