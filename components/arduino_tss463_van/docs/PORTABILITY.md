# Portability boundary

`Application -> TSS46X_VAN -> ITss46x -> Tss463Spi -> platform adapter`

`ITss46x` remains the register-access interface; no second register abstraction
or controller implementation is introduced. `Tss463Spi` shares the existing
Motorola protocol and implements that interface. Its four protected hooks cover
bus/CS begin, bus/CS end, a full-duplex byte, and a microsecond timing gap.
Arduino `Tss463` and native `Tss463EspIdf` supply these hooks. The Arduino TSS461
parallel and serial diagnostic adapters continue to implement `ITss46x` directly.

## Dependency audit

| Previous dependency | Classification and treatment |
| --- | --- |
| `binary.h`, `B00000011`, `B10000010`, `B10000` in common controller | Unnecessary; replaced with identical standard hexadecimal constants. |
| `Arduino.h`/legacy `WProgram.h`, `SPI.h`, `SPIClass`, `SPISettings` in `tss463.h` | Arduino-only integration; retained in the source-compatible adapter header. |
| `beginTransaction`, `transfer`, `endTransaction`, `digitalWrite`, `pinMode` in TSS463 | Moved behind shared protocol hooks; Arduino behavior retained. Native equivalent: SPI master polling/device APIs and GPIO. |
| `delayMicroseconds` in TSS463 | Required timing gaps for the assumed 8 MHz controller XTAL; shared durations, adapter calls `delayMicroseconds` or `esp_rom_delay_us`. |
| GPIO reads/writes and modes in TSS461 parallel backend | Arduino-only backend; excluded from native component build. |
| `HardwareSerial`, formatting/printing in diagnostic backend | Arduino-only integration; excluded from native build. Formatting is ordinary C functionality. |
| Fixed-width integers, `memcpy`, `memset`, `bool`, `NULL`, bitfields | Common C/C++ functionality. Existing toolchain bitfield-order assumption retained. |
| `Serial`, `millis`, `delay`, board pin macros, `new SPIClass()` in sketches | Arduino application code; existing examples unchanged. |
| Arduino `String`, ISR registration, interrupt callbacks | No such dependencies in library code. Existing library is polling-based. |
| `extern TSS46X_VAN VAN` at the end of controller `.cpp` | Existing translation-unit-only declaration, not a defined object or a public singleton. Retained; neither environment requires it. |
| `src/`, `library.properties`, `keywords.txt`, `.ino` examples, monitor `platformio.ini` | Arduino packaging retained. Arduino compiles `src/` recursively; only the native adapter uses an outer `ESP_PLATFORM && !ARDUINO` guard. |

## Native integration

The application owns the SPI bus and initializes it before adapter `begin()`.
The adapter configures and owns one device with manual SS, mode 3, MSB first,
4 MHz, full duplex and no extra driver command/address/dummy phases. Acquiring
the bus precedes selecting the chip; releasing SS precedes releasing the bus.
Byte transactions preserve the original gaps while SS remains low. They are
segments of one TSS463C frame, rather than separately selected protocol frames.
The [ESP-IDF SPI master documentation](https://docs.espressif.com/projects/esp-idf/en/v5.2/esp32/api-reference/peripherals/spi_master.html)
describes polling transfers, inline byte buffers, bus ownership and the need for
external locking when multiple tasks access the same device. IDF 5.2 and 5.5
driver source confirms that bus acquisition applies device settings before
manual SS is asserted by this adapter.

The root ESP-IDF component build selects three sources: common VAN controller,
shared SPI protocol, native adapter. Driver component dependencies follow IDF's
5.3 split into `esp_driver_spi`/`esp_driver_gpio`; IDF 5.2 uses `driver`. No Arduino
dependency or includes enter common code. The native example can be built with
`idf.py` or its optional ESP-IDF PlatformIO configuration.

Use single-task access or external locking around the whole API. A frame bus
lock protects against other SPI devices, not concurrent accesses to this object.
Driver/GPIO errors are exposed only on the adapter. Sync marker errors remain
separate. Common controller Boolean/void/read return behavior is preserved;
check transport errors before treating an operation as successful.

## Compatibility and validation

Arduino include paths, class names, constructor signatures and public methods
are preserved; register methods are inherited from the shared protocol class.
Object layout changes, so rebuild the library and application together. No
application heap allocation was added; native device registration uses the
ESP-IDF driver's normal allocations. There is no new ISR or TSS461 IDF backend.

Host tests retain the existing controller regressions and add native transport
test doubles. The CI matrix builds existing sketches for AVR/ESP32/STM32 and
the native component example for IDF 5.2/5.5/6.0. Mock tests do not verify actual
electrical timing, controller communication or board wiring. Runtime validation
on physical TSS463C hardware remains required for native targets.

Local validation on 2026-10-04:

| Check | Result |
| --- | --- |
| MSVC host suite, including existing regressions and native transport mock | All six tests pass; common target has no framework headers/defines. |
| Arduino CLI, `arduino:avr:uno`, AVR core 1.8.8 | Five unchanged sketches compile/link: reader, monitor, dashboard, RDS and A/C diagnostics. |
| Native ESP-IDF 5.5.0 / ESP32, via PlatformIO 6.12.0 | Component and receive example compile/link. Compile database selects exactly the three intended library sources and contains no Arduino framework or `ARDUINO` define. |
| Other configured CI targets | ESP32/STM32 Arduino and IDF 5.2/5.5.1/6.0 matrix not executed locally. |
| Physical TSS463C runtime | Not tested. |
