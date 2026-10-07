# TSS463C VAN Data Link Controller — Software Reference

## Purpose

This document is a software-oriented reference for the **Atmel TSS463C VAN Data Link Controller**.

It is intended primarily for:

* reviewing a TSS463C Arduino/C/C++ driver implementation;
* understanding how software must initialize and operate the controller;
* checking register definitions and bit manipulation;
* checking SPI transactions;
* checking VAN channel configuration;
* checking transmit and receive handling;
* checking ACK and reply-request behavior;
* checking interrupt handling;
* checking buffer allocation and message RAM access;
* identifying implementation mistakes that may not be obvious from testing alone.

This document is derived from:

**Atmel TSS463C — VAN Data Link Controller with Serial Interface**
Document: **7601B-AUTO-02/06**

When this document and the original datasheet appear to disagree, the original datasheet is authoritative.

---

# 1. Device Overview

The TSS463C is a hardware implementation of the VAN data-link layer defined by ISO 11519-3.

Major capabilities include:

* VAN protocol controller;
* Enhanced Manchester VAN encoding and decoding;
* maximum VAN rate of 1 Mbit/s;
* hardware arbitration;
* automatic frame retransmission;
* frame reception and filtering;
* acknowledgement generation;
* immediate and deferred reply handling;
* reply-request support;
* 14 independently configurable message channels;
* identifier masks;
* 128 bytes of message RAM;
* Motorola SPI interface;
* Intel-style serial interface;
* 9-bit SCI interface;
* interrupt generation;
* configurable VAN line diagnosis;
* idle and sleep modes.

The controller handles most VAN protocol timing and framing in hardware. Host software primarily configures channels, fills or reads message RAM, observes status, and changes channel status bits to enable subsequent operations.

---

# 2. Important Software Model

The TSS463C should not be treated like a simple SPI peripheral containing transmit and receive FIFOs.

Its programming model consists of three major areas:

1. **Global control/status registers**
2. **14 channel register sets**
3. **128-byte shared message RAM**

Each channel describes a VAN message operation.

A channel contains:

* identifier;
* command bits;
* identifier mask;
* message-buffer pointer;
* maximum/transmit length;
* transmit/receive/error state.

The actual frame data resides separately in message RAM.

A useful conceptual model is:

```
Channel
    |
    +-- Identifier / command
    +-- Acceptance mask
    +-- Mode/state
    +-- Pointer --------+
                       |
                       v
                Message RAM
```

The hardware performs DMA-like accesses between VAN frames and this internal message RAM without intervention from the host CPU.

---

# 3. Internal Address Space

The TSS463C exposes a 256-byte address space.

Broadly:

| Address range | Purpose                      |
| ------------- | ---------------------------- |
| `0x00`–`0x0B` | Control and status registers |
| `0x0C`–`0x0F` | Reserved                     |
| `0x10`–`0x7F` | 14 channel register sets     |
| `0x80`–`0xFF` | Message RAM                  |

Unspecified addresses in the register area should be treated as nonexistent/reserved.

Do not rely on reads or writes to unspecified addresses.

---

# 4. Message RAM

The message RAM occupies:

```
0x80 ... 0xFF
```

and contains 128 bytes.

Channel message pointers do not store the complete absolute address. Instead:

```
RAM address = 0x80 + message_pointer
```

where `message_pointer` is the seven-bit `M_P[6:0]` field.

The RAM is circular for controller DMA purposes:

```
after 0xFF comes 0x80
```

Software should nevertheless allocate buffers deliberately and avoid accidental overlap.

Message RAM contains undefined/random contents after reset.

Do not assume that message RAM is zero-filled.

---

# 5. Channel Register Layout

There are exactly 14 channels:

```
channel 0 ... channel 13
```

Each channel occupies 8 bytes.

The base address is:

```
channel_base = 0x10 + channel_number * 0x08
```

Therefore:

| Channel | Address range |
| ------: | ------------- |
|       0 | `0x10`–`0x17` |
|       1 | `0x18`–`0x1F` |
|       2 | `0x20`–`0x27` |
|       3 | `0x28`–`0x2F` |
|       4 | `0x30`–`0x37` |
|       5 | `0x38`–`0x3F` |
|       6 | `0x40`–`0x47` |
|       7 | `0x48`–`0x4F` |
|       8 | `0x50`–`0x57` |
|       9 | `0x58`–`0x5F` |
|      10 | `0x60`–`0x67` |
|      11 | `0x68`–`0x6F` |
|      12 | `0x70`–`0x77` |
|      13 | `0x78`–`0x7F` |

The layout of each channel is:

|  Offset | Register                           |
| ------: | ---------------------------------- |
| `+0x00` | Identifier Tag bits 11..4          |
| `+0x01` | Identifier Tag bits 3..0 + command |
| `+0x02` | Message Pointer + DRAK             |
| `+0x03` | Message Length + Status            |
| `+0x04` | No register                        |
| `+0x05` | No register                        |
| `+0x06` | Identifier Mask bits 11..4         |
| `+0x07` | Identifier Mask bits 3..0          |

---

# 6. Critical Reset Behavior

This is one of the most important implementation details in the device.

A reset does **not initialize the channel registers**.

After power-up or reset, channel registers contain undefined/random values.

Therefore software must initialize **all 14 channels before leaving idle mode**.

This includes channels that the application does not intend to use.

A recommended way to disable an unused channel is to put its channel status into an inactive state by setting both:

* `CHTx = 1`
* `CHRx = 1`

Do not assume unused channels are automatically inactive after reset.

Failure to initialize every channel can potentially cause:

* unexpected reception;
* unexpected transmission;
* identifier matches;
* ACK generation;
* message-buffer corruption;
* unpredictable channel arbitration.

This should be explicitly checked when reviewing a driver.

---

# 7. SPI Interface

## 7.1 Motorola SPI Mode

The common host interface is Motorola-compatible SPI.

The TSS463C is always an SPI **slave**.

The host provides:

* `SCLK`
* `MOSI`
* `SS`

The TSS463C provides:

* `MISO`

SPI data ordering is:

```
MSB first
```

Required SPI configuration:

```
CPOL = 1
CPHA = 1
```

This corresponds to the commonly named:

```
SPI mode 3
```

Do not assume the SPI mode is programmable in the TSS463C.

The maximum SPI SCLK frequency is **4 MHz**, independently of the controller
XTAL clock. Delays between bytes do not permit a higher clock rate within a byte.
The manufacturer datasheet specifies a minimum 250 ns SPI cycle and minimum
100 ns high/low clock phases (page 55, Table 12).

SS lead/lag and inter-byte gaps instead depend on XTAL periods (page 10,
Figure 7). An 8 MHz XTAL used for VAN bitrate generation does not authorize an
8 MHz SPI clock. See the [manufacturer datasheet](https://www.microchip.com/content/dam/mchp/documents/OTH/ProductDocuments/DataSheets/doc7601.pdf).

---

# 8. SPI Initialization Sequence

The serial interface mode is selected using a special initialization sequence.

For Motorola SPI:

```
0x00
0x00
```

The sequence causes an internal reset and selects Motorola SPI mode.

Other initialization sequences select Intel SPI or SCI modes.

A library intended for normal Motorola SPI operation should therefore issue the required initialization sequence before normal register communication.

---

# 9. SPI Transaction Format

A normal SPI transaction consists of:

```
address
control
data...
```

The first byte selects the TSS463C internal address.

The second byte is the control byte.

Remaining bytes are data.

For multi-byte accesses the address automatically increments:

```
address
address + 1
address + 2
...
```

The auto-increment stops/wrap behavior must not be assumed beyond the documented address range.

---

# 10. SPI Synchronization Bytes

During a correctly synchronized Motorola SPI transaction, the TSS463C returns:

```
0xAA
```

while the address byte is transmitted, followed by:

```
0x55
```

while the control byte is transmitted.

These values are deliberate synchronization markers.

Therefore a robust driver can verify:

```
address phase -> MISO == 0xAA
control phase -> MISO == 0x55
```

If synchronization markers are incorrect, the previous transaction may also have been corrupted.

The host may re-synchronize by:

* deasserting `SS`;
* resetting the controller;
* repeating the interface initialization sequence.

A code review should check whether the driver ignores these bytes completely or validates them.

Ignoring them may be acceptable for a minimal implementation but loses a useful hardware communication-integrity check.

---

# 11. Slave Select Requirements

`SS` is active low.

It must remain asserted for the entire SPI frame.

Do **not** toggle `SS` between:

* address;
* control byte;
* individual data bytes.

Correct conceptual transaction:

```
SS low
  address
  control
  data
  data
  ...
SS high
```

`SS` must return high at the end of each SPI transaction.

Toggling `SS` between every byte is incorrect.

---

# 12. SPI Control Byte

The control byte contains a transfer-direction bit followed by reserved/fixed bits.

The direction semantics are:

```
DIR = 0 -> read from TSS463C
DIR = 1 -> write to TSS463C
```

The remaining control bits must contain the pattern prescribed by the datasheet.

Do not construct the control byte by modifying arbitrary bits.

Reserved/fixed bits must always have the datasheet-defined values.

In particular, arbitrary `0x00` or `0xFF` control bytes are forbidden during normal operation because these patterns have special significance for interface initialization/reset.

---

# 13. SPI Read Operation

Conceptually:

```
address
READ_CONTROL
dummy
dummy
...
```

The controller ignores MOSI data during returned data bytes.

Dummy bytes such as `0xFF` may be sent to provide the clocks required to receive data.

For received VAN messages, the first byte in the message buffer describes the received message length, allowing software to determine how many additional bytes need to be read.

---

# 14. SPI Write Operation

Conceptually:

```
address
WRITE_CONTROL
data0
data1
...
```

Consecutive bytes can be written using address auto-increment.

This makes it possible to configure several adjacent channel registers or write a message buffer efficiently.

---

# 15. Global Register Map

Important global registers:

| Address | Register                                              |
| ------: | ----------------------------------------------------- |
|  `0x00` | Line Control                                          |
|  `0x01` | Transmit Control                                      |
|  `0x02` | Diagnosis Control                                     |
|  `0x03` | Command                                               |
|  `0x04` | Line Status                                           |
|  `0x05` | Transmission Status                                   |
|  `0x06` | Last Message Status                                   |
|  `0x07` | Last Error Status                                     |
|  `0x08` | Reserved/implementation-defined per datasheet mapping |
|  `0x09` | Interrupt Status                                      |
|  `0x0A` | Interrupt Enable                                      |
|  `0x0B` | Interrupt Reset                                       |

Reserved bits must always be written using the values specified by the datasheet.

Never perform uncontrolled read-modify-write operations on write-only registers.

---

# 16. Line Control Register — `0x00`

Bit layout:

| Bit | Name              |
| --: | ----------------- |
|   7 | `CD3`             |
|   6 | `CD2`             |
|   5 | `CD1`             |
|   4 | `CD0`             |
|   3 | `PC`              |
|   2 | Reserved, write 0 |
|   1 | `IVTX`            |
|   0 | `IVRX`            |

Default:

```
0x00
```

## CD[3:0] — VAN clock divider

Controls the VAN timeslot clock.

The relationship is:

```
f(TSCLK) = f(XTAL1) / (n * 16)
```

where `n` is selected by the divider setting as defined by the device.

When reviewing the library, verify that the clock-divider calculation matches:

* oscillator frequency;
* desired VAN bitrate.

Examples such as 62.5 kbit/s or 125 kbit/s must derive from the actual crystal frequency rather than hard-coded assumptions unless the library explicitly requires a particular clock.

## PC — Pulsed Code

`PC = 0`:

```
Enhanced Manchester VAN mode
```

`PC = 1`:

```
pulsed coding mode
```

Normal automotive VAN use normally uses Enhanced Manchester mode.

## IVTX / IVRX

Allow inversion of:

* transmitter output;
* receiver inputs.

These settings exist to accommodate different external VAN physical-interface circuits.

They should not be changed casually.

---

# 17. Transmit Control Register — `0x01`

Bit layout:

| Bits | Field      |
| ---- | ---------- |
| 7..4 | `MR[3:0]`  |
| 3..1 | `VER[2:0]` |
| 0    | `MT`       |

Reset value:

```
0x02
```

## MR[3:0] — Maximum retries

Controls the number of retransmission attempts after transmission errors.

The total maximum transmission count is:

```
MR + 1
```

Therefore:

|  MR | Maximum retries | Maximum attempts |
| --: | --------------: | ---------------: |
|   0 |               0 |                1 |
|   1 |               1 |                2 |
|   2 |               2 |                3 |
| ... |             ... |              ... |
|  15 |              15 |               16 |

Important:

**Bus contention is not counted as a transmission error.**

Consequently, persistent arbitration loss may result in an effectively unlimited number of attempts.

Do not interpret `MR` as a strict upper limit on arbitration attempts.

## VER[2:0]

These are version/reserved bits.

Required value:

```
001
```

Software must preserve/write this required value.

Do not use these bits as general-purpose configuration bits.

## MT — Module Type

Controls VAN module ranking/access behavior.

This affects whether the controller may act as an autonomous module in addition to synchronous/slave roles.

A driver that exposes this setting should preserve its documented semantics rather than treating it merely as an unexplained Boolean option.

---

# 18. Diagnosis Control Register — `0x02`

Bit layout:

| Bits | Field      |
| ---- | ---------- |
| 7..4 | `SDC[3:0]` |
| 3    | `Ma`       |
| 2    | `Mb`       |
| 1    | `ETIP`     |
| 0    | `ESDC`     |

Reset value:

```
0x00
```

`SDC[3:0]` selects the diagnosis clock divider.

Defined divisors include powers of two ranging from:

```
64
```

through:

```
2097152
```

The diagnosis clock period must be chosen to meet the network diagnosis requirements.

`Ma` and `Mb` select the receiver/diagnostic operating mode.

`ETIP` enables automatic generation of the Transmission In Progress signal used by the diagnosis logic.

`ESDC` enables the automatic synchronous diagnosis clock.

Applications that only use one physical receiver configuration may not use all diagnosis features, but register writes must still preserve correct semantics.

---

# 19. Command Register — `0x03`

Bit layout:

| Bit | Name              |
| --: | ----------------- |
|   7 | `GRES`            |
|   6 | `SLEEP`           |
|   5 | `IDLE`            |
|   4 | `ACTI`            |
|   3 | `REAR`            |
|   2 | Reserved, write 0 |
|   1 | Reserved, write 0 |
|   0 | `MSDC`            |

This is a **write-only command register**.

Do not attempt normal read-modify-write operations on it.

Commands include:

* general reset;
* sleep;
* idle;
* activate;
* re-arbitrate;
* manual diagnosis clock.

At low VAN bitrates, command completion may take several VAN timeslots.

The datasheet recommends checking the corresponding status in the Line Status Register rather than assuming the command completed immediately after the SPI write.

---

# 20. General Reset — GRES

`GRES` performs essentially the same internal reset operation as asserting the external reset input.

The command bit is internally self-clearing.

Remember:

**Reset does not initialize channel registers.**

Therefore code such as:

```
reset_controller()
activate_controller()
```

without reinitializing all channels is potentially incorrect.

---

# 21. Sleep Command

Sleep mode:

* reduces power consumption;
* stops the oscillator;
* prevents normal SPI/SCI register accesses.

Wake-up requires either:

* hardware reset;
* asynchronous software/interface reset.

A normal SPI register write cannot simply clear the sleep bit because normal register communication is unavailable while asleep.

---

# 22. Idle Command

Idle mode:

* leaves the oscillator running;
* disables VAN transmission;
* disables VAN reception;
* places `TxD` into high impedance.

Idle mode is particularly useful while configuring channel registers.

The device starts in idle mode after reset.

Software should configure the required state before activating VAN operation.

---

# 23. Activate Command

`ACTI` places the controller into active VAN operation.

After activation:

* VAN reception operates;
* configured transmissions may occur;
* `TxD` is enabled.

A robust initialization sequence therefore generally follows:

1. reset/select interface;
2. configure global registers;
3. initialize all 14 channels;
4. initialize message RAM/buffers as needed;
5. configure interrupts;
6. activate controller.

---

# 24. Re-Arbitrate Command

The re-arbitrate command causes the controller, after the current attempt, to:

* reset the retry counter;
* reconsider the set of pending channels;
* select the highest-priority pending message.

This can be used when a higher-priority channel becomes ready while another channel is in a retry sequence.

---

# 25. Line Status Register — `0x04`

Bit layout:

| Bit | Name               |
| --: | ------------------ |
|   7 | Reserved/undefined |
|   6 | `SPG`              |
|   5 | `IDG`              |
|   4 | `Sc`               |
|   3 | `Sb`               |
|   2 | `Sa`               |
|   1 | `TXG`              |
|   0 | `RXG`              |

## SPG

Controller is sleeping.

## IDG

Controller is idle.

Idle is the default post-reset operating mode.

## TXG

Transmission is currently active.

The controller has selected a channel and may continue trying that transmission until it succeeds or reaches the retry limit.

## RXG

Indicates activity/reception on the VAN bus.

## Safe channel modification

For normal modification of active channel registers, the datasheet recommends ensuring:

```
TXG == 0
RXG == 0
```

except for the documented abort procedure.

A driver that changes active channel configuration without considering these status bits deserves careful review.

---

# 26. Transmission Status Register — `0x05`

Bit layout:

| Bits | Meaning    |
| ---- | ---------- |
| 7..4 | `NRT[3:0]` |
| 3..0 | `IDT[3:0]` |

Read-only.

Reset:

```
0x00
```

`NRT` contains the number of transmission retries performed so far.

`IDT` identifies the channel currently being transmitted.

---

# 27. Last Message Status Register — `0x06`

Bit layout:

| Bits | Meaning     |
| ---- | ----------- |
| 7..4 | `NRTR[3:0]` |
| 3..0 | `IDTR[3:0]` |

Read-only.

Reset:

```
0x00
```

This register describes the most recently completed relevant channel operation.

`IDTR` contains the channel that:

* transmitted successfully;
* received successfully; or
* exceeded its retry count.

For a successful transmission, `NRTR` contains the retry count.

For a reception, the retry field is undefined.

Do not interpret the upper nibble as meaningful for received messages.

---

# 28. Last Error Status Register — `0x07`

Important bits include:

| Bit | Name   |
| --: | ------ |
|   6 | `BOC`  |
|   5 | `BOV`  |
|   3 | `FCSE` |
|   2 | `ACKE` |
|   1 | `CV`   |
|   0 | `FV`   |

Some remaining bits are reserved/undefined.

## BOC — Buffer Occupied

Can occur when a receive/reply operation requires a buffer whose received state is already occupied.

It is particularly relevant to:

* reply-request operation;
* linked channels.

## BOV — Buffer Overflow

The incoming frame contained more bytes than the configured receive buffer could hold.

Some received data was therefore lost.

Buffer sizing must account for the special message-status byte stored before received DATA bytes.

## FCSE — Frame Check Sequence Error

Received FCS differs from the FCS calculated by the controller.

## ACKE — Acknowledge Error

Indicates an ACK-field violation/collision when the TSS463C is acting as producer.

## CV — Code Violation

Can indicate:

* Enhanced Manchester coding violation;
* physical-level inconsistency;
* collision/violation in relevant VAN fields.

## FV — Frame Violation

Indicates an ACK-related physical violation when the TSS463C acts as consumer.

The error register is updated per transmission/reception attempt, not merely once for an entire multi-retry operation.

---

# 29. Interrupt System

The TSS463C provides an active-low, open-drain interrupt output.

The interrupt system has status, enable, and reset registers.

Major interrupt causes include:

* reset;
* transmit error / retries exceeded;
* transmit OK;
* receive error;
* receive OK with RAK;
* receive OK without RAK.

The interrupt pin can be treated as level-sensitive.

Accesses to interrupt registers temporarily release the interrupt output, which permits use with processors having edge- or level-sensitive interrupt inputs.

---

# 30. Interrupt Status Register — `0x09`

Bit layout:

| Bit | Name     |
| --: | -------- |
|   7 | `RST`    |
|   6 | Reserved |
|   5 | Reserved |
|   4 | `TE`     |
|   3 | `TOK`    |
|   2 | `RE`     |
|   1 | `ROK`    |
|   0 | `RNOK`   |

## RST

Controller reset detected.

This includes reset caused by:

* RESET input;
* general-reset command.

## TE

Transmit error after the maximum configured number of attempts was reached.

## TOK

Successful transmission.

## RE

Receive error.

## ROK

Successful reception of a frame whose command field requested acknowledgement (`RAK = 1`).

## RNOK

Successful reception of a frame without acknowledgement request (`RAK = 0`).

---

# 31. Interrupt Enable Register — `0x0A`

Corresponding interrupt enable bits include:

* `TEE`
* `TOKE`
* `REE`
* `ROKE`
* `RNOKE`

Reset-interrupt enable behaves specially: it is enabled after reset.

Reserved bits must not be changed arbitrarily.

---

# 32. Interrupt Reset Register — `0x0B`

This is a write-only register.

Writing a `1` to an interrupt-reset bit clears the corresponding interrupt status.

Relevant commands include:

* `RSTR`
* `TER`
* `TOKR`
* `RER`
* `ROKR`
* `RNOKR`

Writing `0` leaves that status unchanged.

Do not implement interrupt clearing using read-modify-write because the register is write-only.

Instead construct an explicit clear mask.

---

# 33. Identifier Tag

Each channel contains a 12-bit VAN identifier.

Layout:

At `channel_base + 0x00`:

```
bits 7..0 = ID[11:4]
```

At `channel_base + 0x01`:

```
bits 7..4 = ID[3:0]
bit 3     = EXT
bit 2     = RAK
bit 1     = RNW
bit 0     = RTR
```

Thus the second identifier byte combines the low identifier nibble with the VAN command field.

A library should not accidentally overwrite command bits when updating the low nibble of an identifier, or vice versa.

---

# 34. VAN Command Bits

The four command bits are:

* `EXT`
* `RAK`
* `RNW`
* `RTR`

They participate in defining the VAN frame/message type.

Important:

During receive matching, the controller does **not** compare all four command bits.

The identifier comparison considers:

* identifier according to mask;
* `EXT`;

while received `RAK`, `RNW`, and `RTR` information is subsequently stored with the received message.

Do not assume that the programmed RAK/RNW/RTR values are ordinary acceptance-filter bits.

---

# 35. Identifier Acceptance Mask

Mask registers are at:

```
channel_base + 0x06
channel_base + 0x07
```

The mask is 12 bits.

Meaning:

```
mask bit = 1 -> compare corresponding identifier bit
mask bit = 0 -> ignore corresponding identifier bit
```

This polarity is important.

It is easy to mistakenly implement mask semantics backwards.

For an exact identifier match:

```
mask = 0xFFF
```

For broad wildcard matching, clear selected mask bits.

Example from the datasheet:

```
tag  = 0xFF8
mask = 0xFF8
```

can accept the range:

```
0xFF8 ... 0xFFF
```

depending on the ignored lower identifier bits.

---

# 36. Identifier Register Mutation on Reception

When a channel receives a frame through a masked identifier match, the controller writes the **actual identifier received** back into the channel's Identifier Tag register.

Therefore the configured tag value is not necessarily preserved after reception.

This is especially important for channels using wildcard masks.

Example:

Configured:

```
tag  = 0x900
mask = 0xF00
```

Received frame:

```
ID = 0x9C4
```

After reception, the channel's identifier-tag register may contain:

```
0x9C4
```

A driver should not assume that reading the tag later necessarily returns the original filter configuration.

If the original logical filter is needed, the host software should keep its own copy.

---

# 37. Message Pointer Register — `channel + 0x02`

Bit layout:

|  Bit | Meaning    |
| ---: | ---------- |
|    7 | `DRAK`     |
| 6..0 | `M_P[6:0]` |

## M_P

Points into message RAM.

Actual address:

```
0x80 + M_P
```

## DRAK — Disable RAK / Spy Mode

When receiving:

```
DRAK = 0 -> normal ACK behavior
DRAK = 1 -> never generate ACK
```

Even when DRAK suppresses ACK generation, successful receptions still generate the corresponding receive status/interrupt.

This makes DRAK useful for passive VAN monitoring.

A receive-only/sniffer API should generally use DRAK when the intention is to avoid altering bus behavior.

---

# 38. Message Length and Status Register — `channel + 0x03`

Bit layout:

| Bits | Field      |
| ---- | ---------- |
| 7..3 | `M_L[4:0]` |
| 2    | `CHER`     |
| 1    | `CHTx`     |
| 0    | `CHRx`     |

The register combines:

* message-buffer size;
* error status;
* transmission status;
* reception status.

Therefore driver code must be extremely careful when updating individual status bits.

---

# 39. Message Length Encoding

`M_L` does **not** directly mean payload bytes in all contexts.

For a normal frame:

```
M_L = payload_length + 1
```

because the first message-RAM byte is reserved for status/received-length information.

Examples:

|    M_L | Meaning                  |
| -----: | ------------------------ |
| `0x00` | Linked channel           |
| `0x01` | Frame with no DATA bytes |
| `0x02` | 1 DATA byte              |
| `0x03` | 2 DATA bytes             |
|    ... | ...                      |
| `0x1F` | 30 DATA bytes            |

Maximum VAN DATA payload supported through this mechanism:

```
30 bytes
```

An off-by-one error here is a major candidate when reviewing a driver.

---

# 40. CHER — Channel Error / Abort

`CHER` has two roles.

As a status bit:

* the controller sets it when a relevant transmission/reception error occurs;
* software must clear it.

As a command:

* software can set it to request abortion of a channel transmission according to the documented abort procedure.

Do not assume that writing `CHER = 1` merely clears an error.

Its command semantics must be respected.

---

# 41. CHTx and CHRx

`CHTx` and `CHRx` are both:

* status indicators;
* enable/state-control bits.

This is fundamental to the TSS463C programming model.

Generally, hardware sets these bits when operations complete.

Software clears the corresponding bit to make another operation possible.

Their interpretation depends on `RNW` and `RTR`, which define the channel's message type.

Do not treat CHTx/CHRx as simple independent Boolean transmit-enable and receive-enable flags without considering the complete channel state machine.

---

# 42. Message Buffer Format — Reception

For received frames, the first byte at the message pointer is not DATA0.

The first byte contains received-message metadata.

Conceptually:

```
message_pointer + 0 -> received status / length / COM information
message_pointer + 1 -> DATA0
message_pointer + 2 -> DATA1
...
```

The status byte contains information derived from:

* received RAK;
* received RNW;
* received RTR;
* actual received data length.

Therefore received payload data begins **one byte after** the configured message pointer.

This should be checked carefully in driver receive routines.

---

# 43. Received Length

If a received frame contains:

```
DATA0 ... DATAn
```

then the received data length recorded by the controller is:

```
n + 1
```

The configured channel buffer may be larger than the actual received frame.

The first message-RAM byte tells software the actual received size.

Code should not blindly return the configured maximum buffer length as the received payload length.

---

# 44. Receive Buffer Overflow

For reception, the configured `M_L` must reserve enough storage for:

```
status byte + maximum DATA bytes
```

Therefore a receive buffer for a maximum N-byte payload requires:

```
M_L >= N + 1
```

Failure to account for the status byte causes `BOV` and lost DATA.

---

# 45. Message Buffer Format — Transmission

For transmission, message data is stored in the message RAM buffer associated with the channel.

The configured length controls the number of DATA bytes included in the generated frame.

The host prepares:

* identifier;
* command;
* payload;
* channel status.

The TSS463C generates framing and FCS itself.

Software should not append VAN FCS, EOD, ACK, or EOF bytes to message RAM.

---

# 46. Five Basic Message Types

The TSS463C defines five principal channel message operations:

1. Transmit Message
2. Receive Message
3. Reply Request Message
4. Immediate Reply Message
5. Deferred Reply Message

There is also a reply-request-detection configuration useful for observing request frames.

The combination of:

* `RNW`;
* `RTR`;
* `CHTx`;
* `CHRx`;

determines the channel operation.

---

# 47. Normal Transmit Message

Initial configuration:

| RNW | RTR | CHTx | CHRx       |
| --: | --: | ---: | ---------- |
|   0 |   0 |    0 | don't care |

After successful transmission:

```
CHTx = 1
```

The controller transmits the configured frame and retries automatically according to the retry configuration when errors occur.

Software re-enables a new transmission by preparing data and restoring the channel to the appropriate initial state.

---

# 48. Normal Receive Message

Initial configuration:

| RNW | RTR |       CHTx | CHRx |
| --: | --: | ---------: | ---: |
|   0 |   1 | don't care |    0 |

After reception:

```
CHRx = 1
```

The channel then becomes effectively occupied/inactive until software processes the message and clears the receive status appropriately.

---

# 49. Reply Request Message

Initial configuration:

| RNW | RTR | CHTx | CHRx |
| --: | --: | ---: | ---: |
|   1 |   1 |    0 |    0 |

After the request is transmitted and while waiting for a deferred reply:

```
CHTx = 1
CHRx = 0
```

After the reply is received:

```
CHTx = 1
CHRx = 1
```

A reply may also occur as an in-frame reply, in which case state progression differs because the reply can be received without passing through the normal deferred-wait state.

---

# 50. Reply Request Without Transmission

A channel may also be configured to listen for a deferred reply without transmitting the request itself.

Conceptually:

| RNW | RTR | CHTx       | CHRx |
| --: | --: | ---------- | ---: |
|   1 |   1 | don't care |    0 |

This can be useful when another module generates the request but the TSS463C host wants to receive the reply.

---

# 51. Immediate Reply Message

Initial configuration:

| RNW | RTR | CHTx | CHRx |
| --: | --: | ---: | ---: |
|   1 |   0 |    0 |    0 |

After the immediate reply is sent:

```
CHTx = 1
CHRx = 1
```

In this mode the TSS463C responds within the original reply-request frame according to VAN in-frame-reply behavior.

---

# 52. Deferred Reply Message

Initial configuration:

| RNW | RTR | CHTx | CHRx |
| --: | --: | ---: | ---: |
|   1 |   0 |    0 |    1 |

When the corresponding reply request is received, the TSS463C subsequently performs the configured deferred reply.

After processing:

```
CHTx = 1
CHRx = 1
```

---

# 53. Reply Request Detection

A channel can be configured to detect a reply-request without itself sending an in-frame reply.

Initial state:

| RNW | RTR | CHTx | CHRx |
| --: | --: | ---: | ---: |
|   1 |   0 |    1 |    0 |

After detection:

```
CHTx = 1
CHRx = 1
```

This mode is potentially useful for monitoring/emulation software.

---

# 54. Inactive Channel

The recommended inactive state is effectively:

```
CHTx = 1
CHRx = 1
```

with RNW/RTR not relevant for normal operation.

This is particularly important for unused channels following initialization.

---

# 55. Illegal Reply-Request State

The combination:

```
RNW = 1
RTR = 1
CHTx = 0
CHRx = 1
```

is an illegal reply-request state.

Driver state transitions should avoid generating this configuration accidentally.

---

# 56. Channel Priority

If multiple channels match the same received identifier, the **lowest channel number has priority**.

Example:

```
channel 5 matches
channel 10 matches
```

Channel 5 receives the frame first.

Once channel 5 becomes occupied after reception, a later matching frame may then be accepted by channel 10.

The same low-channel-number priority principle applies when several channels are ready to transmit.

This should be considered when multiple filters overlap.

Channel number therefore affects behavior; channels are not entirely equivalent interchangeable slots.

---

# 57. Identifier Mask and Channel Priority Interaction

Overlapping masks are valid but require deliberate design.

Example:

```
channel 0 -> broad wildcard
channel 1 -> exact identifier
```

If both match a received frame, channel 0 wins because its channel number is lower.

Therefore exact/special-case filters should generally be assigned priority intentionally.

Do not assume the "most specific" identifier mask wins.

The controller chooses by channel number, not filter specificity.

---

# 58. ACK Generation

For a successfully received message where ACK is requested, the controller can generate the VAN ACK automatically.

Whether an ACK is emitted depends on:

* the incoming RAK bit;
* successful matching/reception;
* channel configuration;
* DRAK.

Setting:

```
DRAK = 1
```

suppresses ACK generation.

This distinction is important for sniffers.

A driver configured merely to "receive all frames" can inadvertently participate on the bus by ACKing traffic unless DRAK is enabled.

---

# 59. ACK Requested vs ACK Not Requested

The incoming VAN command field contains `RAK`.

The controller distinguishes successful receive events according to RAK:

```
RAK = 1 -> ROK
RAK = 0 -> RNOK
```

This distinction also appears in interrupt handling.

Software interested only in "a frame was received" may need to treat both interrupt conditions as valid reception events.

Handling only `ROK` can cause valid non-acknowledged frames to be ignored.

---

# 60. Arbitration

VAN uses dominant/recessive arbitration.

The TSS463C performs bus arbitration automatically.

Loss of arbitration/bus contention is not considered a normal transmission error for retry-count purposes.

Therefore software does not normally implement VAN arbitration itself.

The library's role is to:

* configure the frame;
* enable transmission;
* observe completion/error state.

---

# 61. Retransmission

Following actual transmission errors, the TSS463C automatically retries according to `MR`.

After successful transmission:

* transmit-success status is generated;
* the corresponding channel status changes.

After retry exhaustion:

* transmit-error status is generated;
* `CHER` is set;
* the channel's transmit state reflects completion/failure.

Bus-contention retries are treated separately from actual errors.

---

# 62. Abort

A pending/current channel transmission can be aborted using the channel error/abort mechanism documented for `CHER`.

Abort handling is timing-sensitive.

A driver should not simply overwrite channel registers while `TXG` is active in an attempt to cancel transmission.

Use the defined abort procedure.

---

# 63. Linked Channels

Channels can share a receive buffer.

A linked channel is indicated by:

```
M_L = 0
```

In that case the message pointer no longer represents a RAM address.

Instead it references another channel containing the actual:

* message pointer;
* message length;
* receive status.

Only **one level of linking** is supported.

Nested links must not be created.

When linked channels are used:

* identifier/mask/error/transmit state remains associated with the originally matched channel;
* receive buffer information comes from the linked target.

If a driver does not intentionally support linked channels, it should ensure it never accidentally programs `M_L = 0`.

---

# 64. VAN Frame Fields Relevant to Software

The TSS463C handles the physical frame structure automatically.

Important VAN fields include:

```
SOF
Identifier
EXT
RAK
RNW
RTR
DATA
FCS
EOD
ACK
EOF
```

Software normally supplies only:

* identifier;
* command bits;
* payload;
* channel state.

The TSS463C automatically handles:

* Enhanced Manchester coding;
* arbitration;
* FCS generation/checking;
* EOD;
* ACK timing;
* EOF;
* retransmission.

---

# 65. Enhanced Manchester Encoding

Normal automotive operation uses Enhanced Manchester coding.

The line-control `PC` bit must normally remain cleared.

The TSS463C performs encoding and decoding internally.

A host driver should not encode payload bits into Enhanced Manchester form before writing them to message RAM.

Message RAM stores normal payload bytes.

---

# 66. VAN FCS

The TSS463C calculates and verifies VAN frame check sequences internally.

Transmit code should not append an FCS to the payload.

Receive code should not expect FCS bytes to appear as ordinary user payload.

Some internal DMA behavior during reception may temporarily process bytes before EOD recognition, but the host-visible message interpretation must follow the documented message-buffer format.

---

# 67. External Line Inputs

The controller exposes three receive inputs:

* `RXD0`
* `RXD1`
* `RXD2`

These support VAN physical-layer diagnosis and degraded operation.

The diagnosis logic can automatically select usable inputs when physical-line problems occur.

Applications using a simple external transceiver may not make full use of this capability.

Driver code should nevertheless configure diagnosis modes consistently with the board wiring.

---

# 68. Important Pin Roles

Key pins include:

| Pin      | Role                                       |
| -------- | ------------------------------------------ |
| MISO     | SPI data output                            |
| SS       | SPI slave select                           |
| INT      | active-low interrupt                       |
| VDD      | +5 V supply                                |
| XTAL1    | oscillator/clock input                     |
| XTAL2    | oscillator output                          |
| TEST/VSS | test/ground-related pin, normally grounded |
| CKOUT    | buffered clock output                      |
| RXD1     | VAN receive input                          |
| RXD2     | VAN receive input                          |
| RXD0     | VAN receive input                          |
| TXD      | VAN transmit output                        |
| GND      | ground                                     |
| RESET    | active-low hardware reset                  |
| SCLK     | serial clock                               |
| MOSI     | SPI data input                             |

The TSS463C is a 5 V device.

Host-controller voltage-level compatibility must be provided externally when needed.

---

# 69. Reset Pin

`RESET` is active low.

The device includes an internal pull-up.

Hardware reset is asynchronous/synchronous with respect to internal clocking as described by the datasheet.

Reset causes an interrupt indication.

Again, reset does not imply that every software-visible channel register becomes zero.

---

# 70. Recommended Initialization Strategy

A robust driver should perform initialization conceptually as follows:

1. Hold the application in a known state.
2. Establish SPI communication.
3. Send the Motorola SPI initialization sequence.
4. Verify synchronization if supported by the driver.
5. Confirm/reset controller state.
6. Configure Line Control.
7. Configure Transmit Control.
8. Configure Diagnosis Control as required.
9. Initialize all 14 channels to known inactive values.
10. Allocate and initialize message RAM/buffer layout.
11. Configure intended RX/TX/reply channels.
12. Clear stale interrupt conditions.
13. Configure Interrupt Enable.
14. Issue Activate command.
15. Verify through Line Status that active mode was entered.

Initialization should not rely on default channel contents.

---

# 71. Recommended Receive Sequence

For a normal receive channel:

1. Configure identifier.
2. Configure identifier mask.
3. Configure DRAK according to whether ACK should be generated.
4. Set message pointer.
5. Configure sufficient buffer length.
6. Configure RNW/RTR for receive operation.
7. Clear `CHRx` to enable reception.
8. Wait for interrupt or poll status.
9. Check the corresponding channel.
10. Check error state.
11. Read received metadata byte.
12. Determine actual payload length.
13. Read DATA bytes beginning at message pointer + 1.
14. Process the actual identifier because masking may have changed the tag.
15. Clear/rearm status for the next reception.

---

# 72. Recommended Passive Sniffer Configuration

For passive monitoring, reception must not influence the bus.

Important requirement:

```
DRAK = 1
```

Without this, a receive channel may ACK frames whose RAK bit requests acknowledgement.

A wildcard mask may be used for broad reception, but remember:

* only one channel receives a particular matched frame when several matching channels compete;
* channel state becomes occupied after reception;
* software must rearm reception rapidly enough;
* a single TSS463C channel is not a hardware FIFO.

A TSS463C is therefore not equivalent to an unlimited streaming capture peripheral.

---

# 73. Recommended Transmit Sequence

Conceptually:

1. Wait for safe channel-update conditions if necessary.
2. Configure identifier and command.
3. Configure message pointer.
4. Write payload to message RAM.
5. Configure `M_L = payload_size + 1`.
6. Clear relevant channel error state.
7. Put CHTx into transmit-enabled initial state.
8. Allow controller to arbitrate/transmit.
9. Wait for transmit-success or transmit-error status.
10. Inspect Last Message / Last Error when required.
11. Re-arm channel before another transmission.

Ordering matters.

A channel should not be enabled for transmission before its payload and configuration are complete.

---

# 74. Race Conditions to Watch For

Because the controller accesses channel registers and RAM asynchronously from the host, a driver review should look for race conditions involving:

* modifying channel configuration while RXG/TXG is active;
* rearming a receive channel before reading its buffer;
* writing payload after enabling transmission;
* changing message pointer while the hardware is using it;
* clearing interrupt state before determining the relevant channel;
* modifying shared/linked receive buffers;
* overlapping message RAM allocations;
* enabling controller before all channels have been initialized.

---

# 75. Common Off-by-One Errors

Pay special attention to these:

## TX/RX length

Configured:

```
M_L = payload_bytes + 1
```

not simply payload bytes.

## Receive data address

Payload starts at:

```
0x80 + M_P + 1
```

because the first buffer byte contains receive metadata.

## Maximum payload

Maximum payload:

```
30 bytes
```

because the five-bit M_L includes the status byte.

---

# 76. Common Identifier Errors

Potential driver mistakes include:

* treating identifier as 16 bits without masking to 12 bits;
* shifting low/high nibbles incorrectly;
* overwriting command bits while updating the identifier;
* reversing mask polarity;
* assuming received tag remains the configured filter tag;
* comparing RNW/RTR/RAK in software as if hardware acceptance-filtered all of them;
* failing to preserve EXT semantics.

---

# 77. Common SPI Errors

Check for:

* incorrect SPI mode;
* LSB-first instead of MSB-first;
* toggling SS between every byte;
* incorrect control-byte direction;
* incorrect fixed/reserved control bits;
* failure to perform the initialization sequence;
* failure to end transactions by releasing SS;
* assuming arbitrary values may be used as normal control bytes;
* ignoring synchronization errors.

Expected Motorola SPI:

```
mode = CPOL 1 / CPHA 1
bit order = MSB first
```

---

# 78. Common Reset Errors

Check for:

* assuming channel registers reset to zero;
* assuming message RAM resets to zero;
* activating controller before all channels are initialized;
* using reset as the only method for disabling existing channels;
* failing to account for the reset interrupt;
* trying ordinary SPI accesses while controller is asleep.

---

# 79. Common Receive Errors

Check for:

* not allocating the status byte;
* returning M_L rather than actual received length;
* reading DATA beginning at M_P rather than M_P + 1;
* ignoring RNOK events;
* failing to rearm CHRx;
* failing to inspect channel errors;
* accidentally ACKing frames in a sniffer implementation;
* assuming a masked channel keeps its original identifier tag;
* assuming overlapping filters are resolved by specificity rather than channel number.

---

# 80. Common Transmit Errors

Check for:

* enabling transmission before writing payload;
* incorrectly counting the status byte as payload;
* adding software-generated FCS;
* expecting MR to limit arbitration losses;
* changing channel configuration while transmission is in progress;
* failing to clear/rearm CHTx;
* misinterpreting CHER;
* assuming completion immediately after enabling the channel.

---

# 81. Common Interrupt Errors

Check for:

* only handling ROK and ignoring RNOK;
* clearing all interrupt flags before reading useful status;
* attempting read-modify-write of the write-only interrupt reset register;
* assuming one interrupt flag maps directly to one channel without reading Last Message Status;
* ignoring reset interrupts;
* failing to account for the active-low open-drain interrupt output.

---

# 82. Suggested Driver Abstractions

A clean library can separate several concerns.

## Low-level serial layer

Responsibilities:

* chip select;
* SPI transfer;
* read register;
* write register;
* block read;
* block write;
* synchronization-byte validation.

## Controller layer

Responsibilities:

* reset;
* activate;
* idle;
* sleep;
* line configuration;
* retry configuration;
* interrupt management.

## Channel layer

Responsibilities:

* identifier/tag;
* mask;
* message type;
* buffer allocation;
* TX/RX state;
* ACK/spy configuration.

## Message layer

Responsibilities:

* writing TX payload;
* reading RX metadata;
* returning RX payload;
* received length;
* received command;
* received actual identifier.

Keeping these concepts separate makes it easier to compare implementation behavior against the datasheet.

---

# 83. Suggested Data Model

A software representation of a channel may logically contain:

```
channel number
identifier
identifier mask
EXT
RAK
RNW
RTR
DRAK
message RAM offset
maximum payload length
message type/state
```

Do not necessarily map C/C++ bitfields directly over hardware registers.

Explicit masks and shifts are usually safer and more portable because C/C++ bitfield ordering is implementation-dependent.

---

# 84. Register Access Review Guidance

When reviewing a library, every write to a register should be checked for:

1. correct address;
2. correct bit positions;
3. correct reserved-bit values;
4. read-only/write-only semantics;
5. reset behavior;
6. whether hardware may asynchronously change the register;
7. whether read-modify-write is safe;
8. whether a command bit is self-clearing;
9. whether operation completion must be polled.

Particularly important registers for this review are:

* `0x00`
* `0x01`
* `0x03`
* `0x04`
* `0x09`
* `0x0A`
* `0x0B`
* channel `+0x01`
* channel `+0x02`
* channel `+0x03`

---

# 85. Channel-State Review Guidance

Do not review CHTx and CHRx individually without also examining RNW and RTR.

The effective state machine is encoded across all four values:

```
RNW
RTR
CHTx
CHRx
```

Any helper API such as:

```
setReceive()
setTransmit()
setReplyRequest()
setImmediateReply()
setDeferredReply()
```

should produce a state combination matching the datasheet.

Code that merely sets or clears CHTx without considering RNW/RTR is suspect.

---

# 86. Buffer Allocation Review Guidance

The entire message RAM is only 128 bytes.

When multiple channels use independent buffers, verify:

```
sum(buffer allocations) <= 128
```

while also considering wraparound.

For a payload capacity `N`, normal reception generally consumes:

```
N + 1 bytes
```

because of the message status/length byte.

Transmission allocation should likewise match the controller's configured length semantics.

Check for buffer overlap.

Two channels should share a buffer only intentionally, using the controller's linked-channel behavior where appropriate.

---

# 87. Controller Is Not a FIFO

The TSS463C does not provide a conventional multi-entry RX FIFO per identifier.

When a receive channel successfully receives a message:

```
CHRx becomes set
```

and that channel is no longer ready for another equivalent reception until software handles and rearms it.

This has consequences for high-traffic capture applications.

The host must service channels quickly enough to avoid missing frames.

Multiple matching channels can sometimes be used as additional receive slots, but priority behavior and buffer allocation then become important.

---

# 88. Exact vs Masked Receive Channels

For exact matching:

```
mask = 0xFFF
```

For range/group matching:

* zero bits in the mask are wildcards;
* one bits are compared.

Remember that the channel tag is updated with the actual received identifier after a match.

A library that exposes a `getIdentifier()` API should clarify whether it returns:

* configured filter identifier; or
* current hardware identifier tag.

These may differ after reception.

---

# 89. Spy Mode Semantics

"Spy mode" in the TSS463C is primarily produced through `DRAK`.

It means:

* frame reception can occur;
* receive events can still be reported;
* hardware ACK response is suppressed.

It does not necessarily mean every possible frame is automatically captured.

Identifier masks and channel availability still control which frames are stored.

---

# 90. Timing and Polling

Certain commands may complete after several VAN timeslots.

Therefore avoid code patterns that assume:

```
write command
immediately assume new state
```

For state transitions such as activate/idle, poll the relevant status field if subsequent operations depend on the transition being complete.

Use bounded polling/timeouts in library code to avoid permanent lockup if the controller or hardware is faulty.

---

# 91. Error Handling Philosophy

Errors should preferably be exposed with enough detail to distinguish:

* SPI synchronization failure;
* buffer occupied;
* buffer overflow;
* FCS failure;
* ACK error;
* code violation;
* frame violation;
* retry exhaustion;
* invalid channel state.

Collapsing every failure into a single Boolean loses information provided by the hardware.

---

# 92. Safety of Reserved Bits

Throughout the controller there are bits marked:

* reserved;
* undefined;
* fixed value.

These should not be written using arbitrary register values.

Preferred style:

```
value = documented_bits_only
```

rather than preserving unknown/reserved state using a blind read-modify-write unless the datasheet explicitly permits doing so.

This is especially important for command and interrupt registers.

---

# 93. Questions Codex Should Ask During Library Review

When this document is provided alongside a TSS463C library, review the implementation against the following questions.

## SPI

* Is SPI configured as CPOL=1, CPHA=1?
* Is data MSB-first?
* Does SS stay low for the complete TSS463C transaction?
* Is the Motorola initialization sequence correctly sent?
* Are control bytes correctly formed?
* Are synchronization bytes `0xAA` and `0x55` checked or intentionally ignored?
* Are multi-byte accesses implemented correctly?

## Initialization

* Are all 14 channels explicitly initialized?
* Are unused channels placed into a safe inactive state?
* Is controller activation delayed until initialization is complete?
* Is message RAM treated as undefined after reset?
* Are global default assumptions valid?

## Channels

* Is channel-base calculation `0x10 + channel * 8`?
* Are identifiers packed correctly?
* Is the mask polarity correct?
* Is DRAK implemented correctly?
* Is M_L calculated with the additional metadata byte?
* Are CHTx/CHRx manipulated according to message type?
* Are illegal channel-state combinations prevented?

## Receive

* Does the driver read the receive metadata byte?
* Is actual received length used?
* Does payload reading begin after the metadata byte?
* Are both ROK and RNOK handled?
* Is the actual received identifier available for masked reception?
* Is ACK suppression available for passive operation?
* Is CHRx correctly rearmed?

## Transmit

* Is payload written before CHTx enables transmission?
* Is payload length limited to 30 bytes?
* Is the hardware responsible for FCS?
* Is retry behavior interpreted correctly?
* Is arbitration loss distinguished from transmission failure?
* Is completion checked asynchronously?

## Interrupts

* Are interrupt status bits handled individually?
* Is Last Message Status used to identify the channel?
* Is Interrupt Reset treated as write-only?
* Are reset interrupts handled?
* Are interrupt races possible?

## Concurrency

* Are channel registers modified only when safe?
* Are RXG/TXG observed where required?
* Can interrupt handlers and application code access the same channel simultaneously?
* Is SPI access serialized?
* Can message RAM be overwritten while hardware is using it?

## Buffers

* Can allocated message buffers overlap?
* Is the total allocation bounded by 128 bytes?
* Is wraparound intentional?
* Are linked channels supported or prevented?
* Can zero message length accidentally create a linked channel?

---

# 94. High-Priority Bugs to Search For

When reviewing existing code, prioritize finding these classes of bugs:

1. Channel registers not initialized after reset.
2. Wrong SPI mode.
3. Chip select toggled between SPI bytes.
4. Identifier mask polarity reversed.
5. Message length off by one.
6. Received payload starts at wrong RAM address.
7. Only ROK interrupt handled, RNOK ignored.
8. Passive receiver accidentally ACKs frames.
9. CHTx/CHRx treated as ordinary independent flags.
10. Channel tag assumed immutable after masked reception.
11. Reserved bits written incorrectly.
12. Write-only registers used with read-modify-write.
13. Payload written after transmission has already been enabled.
14. Channel configuration modified while controller is transmitting/receiving.
15. Reset assumed to clear channel registers.
16. Message RAM assumed to be cleared by reset.
17. Retry count treated as limiting arbitration contention.
18. Buffer sizes allowed beyond the 128-byte RAM.
19. Payload sizes above 30 bytes accepted.
20. Overlapping receive masks unintentionally affected by channel priority.

---

# 95. Expected Codex Review Method

When reviewing a TSS463C library with this document:

1. First identify all constants representing controller addresses and bit masks.
2. Compare every constant against this register model.
3. Trace the reset/initialization sequence.
4. Verify that all 14 channels become deterministic before activation.
5. Trace the low-level SPI implementation.
6. Verify read and write control-byte construction.
7. Trace one normal transmit operation from API call to hardware state.
8. Trace one normal receive operation from hardware interrupt to returned user payload.
9. Trace ACK behavior.
10. Trace reply-request, immediate-reply, and deferred-reply functions if implemented.
11. Check message RAM allocation.
12. Check interrupt-state clearing.
13. Check all read-modify-write operations for unsafe register types.
14. Check concurrency between interrupt and non-interrupt code.
15. Report every place where implementation behavior differs from the datasheet.

For each discovered issue, report:

* source file;
* function;
* relevant lines;
* current behavior;
* datasheet-required behavior;
* possible runtime consequence;
* recommended correction.

Do not change code until the review has clearly separated:

* confirmed bugs;
* probable bugs;
* design limitations;
* intentional implementation choices;
* features not implemented by the library.

---

# 96. Terminology

| Term | Meaning                                                 |
| ---- | ------------------------------------------------------- |
| VAN  | Vehicle Area Network                                    |
| DLC  | Data Link Controller                                    |
| SOF  | Start Of Frame                                          |
| EOF  | End Of Frame                                            |
| EOD  | End Of Data                                             |
| FCS  | Frame Check Sequence                                    |
| RAK  | Request Acknowledge                                     |
| RNW  | Read/Not Write command semantics                        |
| RTR  | Remote Transmission Request / reply-related command bit |
| CHTx | Channel transmitted/transmit state                      |
| CHRx | Channel received/receive state                          |
| CHER | Channel error / abort                                   |
| DRAK | Disable acknowledgement generation                      |
| M_P  | Message RAM pointer                                     |
| M_L  | Configured message-buffer length                        |
| TXG  | Controller currently transmitting                       |
| RXG  | Bus receive activity                                    |
| ROK  | Receive OK with RAK                                     |
| RNOK | Receive OK without RAK                                  |
| TOK  | Transmission OK                                         |
| TE   | Transmission error/retry exhaustion                     |
| RE   | Reception error                                         |

---

# 97. Datasheet Authority

This document is intended to make software review easier, not replace the manufacturer's datasheet.

For questions involving:

* electrical limits;
* SPI timing;
* oscillator design;
* setup/hold times;
* physical-layer interfaces;
* temperature characteristics;
* package dimensions;
* exact VAN waveform timing;

consult the original TSS463C datasheet directly.

For software review, give particular weight to the original datasheet sections covering:

* Microprocessor Interface;
* Registers;
* Control and Status Registers;
* Channel Registers;
* Message Data;
* Message Types;
* Retries, Rearbitrate and Abort;
* Activate, Idle and Sleep Modes;
* Linked Channels.

---

# 98. Summary of the Most Important Rules

For quick reference:

* TSS463C uses 14 channels.
* Each channel occupies 8 bytes.
* Channel base is `0x10 + channel * 8`.
* Message RAM is `0x80`–`0xFF`.
* Message RAM size is 128 bytes.
* Channel registers are **not initialized by reset**.
* Initialize all channels before activation.
* Motorola SPI uses **CPOL=1, CPHA=1, MSB first**.
* Motorola SPI initialization is `0x00`, `0x00`.
* Keep SS asserted for the complete SPI transaction.
* Correct synchronization returns `0xAA`, then `0x55`.
* VAN identifier is 12 bits.
* Mask bit `1` means compare; `0` means wildcard.
* Received masked identifiers overwrite the channel's tag with the actual received ID.
* `DRAK=1` disables ACK generation and is important for passive sniffing.
* Message length includes one extra byte for message metadata.
* Maximum payload is 30 bytes.
* Received DATA starts after the message-status byte.
* CHTx/CHRx meanings depend on RNW/RTR.
* Lowest-numbered matching channel has priority.
* Bus contention does not count against the configured retry limit.
* FCS and VAN framing are handled by hardware.
* Interrupt Reset is write-only.
* Both ROK and RNOK can represent successful receptions.
* Avoid modifying active channels while TXG or RXG is active unless using a specifically documented operation such as abort.
