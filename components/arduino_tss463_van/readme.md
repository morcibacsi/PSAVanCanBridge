# TSS463/TSS461 VAN interface library for Arduino and ESP-IDF

This library supports Arduino for the Atmel TSS463/TSS461 VAN Datalink Controller and native ESP-IDF 5.2+ for TSS463C. Existing Arduino include paths, constructors and channel APIs remain available.

[VAN bus][van_bus] is pretty similar to CAN bus. It was used in many cars (Peugeot, Citroen) made by PSA.

It is capable of reading and writing the VAN bus. To understand the VAN protocol and the library I **strongly recommend** to read the datasheet of the TSS463C or the TSS461 VAN Datalink Controller. It is included in the repository inside the extras folder. The library contains references to the pages of the document to have a better understanding on what is going on.

### Message types
Understanding the various message types is essential (see page 19-21 and 42-45 in the datasheet of the TSS463C). Some messages are pretty straightforward: they have a source and destination(s), but there are others which are like queries: a device (for example the display) asks another one (like the BSI or the CD changer or the head unit) for some data. So when you are testing and a message does not appear it could mean that you don't have the initiator in your setup (or maybe you are missing the device which should answer for the query). Or it could also mean that you misconfigured the receiver channels.

Because of the various message types and the way the TSS46x works, configuring the channels properly is very important. You can easily miss messages if you don't pay attention to the message types and the channel configuration.

So if you just want to have a working VAN bus reader and don't want to have your hands dirty I recommend my [VAN bus reader library for ESP32][esp32_van_reader] as it just dumps everything from the bus regardless of the message types and states. And also that requires less (and more easy to obtain) hardware parts. But that library has reading capabilities only compared to this one which also can transmit messages on the bus safely.

### Schematics

To have the library working, you need to build a shield first as such thing does not exists on the market for the VAN bus. To build the hardware you need to buy a TSS463C VAN controller and a REMQ 0339 VAN line driver (this is also known as Alcatel 2840). Unfortunately these are pretty hard to find but if you are lucky you can buy them on aliexpress (or you can also extract them from an old headunit or display).

#### TSS463C + Remq0339 VAN line driver

![schema_tss463c_remq0339](https://github.com/morcibacsi/arduino_tss463_van/raw/master/extras/schema/schema_tss463c_remq0339.png)

#### TSS463C + MCP2551 CAN transceiver

Instead of the Remq 0339 it is also possible to use a CAN transceiver, for example the MCP2551

![schema_tss463c_mcp2551](https://github.com/morcibacsi/arduino_tss463_van/raw/master/extras/schema/schema_tss463c_mcp2551.png)

#### TSS461C + TJA1040 CAN transceiver

The library supports the TSS461 controller with a parallel port in Intel mode as well. You can use the schematics below. You need to connect the AD0-AD7, ALE, CS, WR, RD, RES, IRQ pins either to your microcontroller or you can also use an MCP23S17 port extender as well. When you use the port extender then you have to have [Majenko's excellent library][majenko] installed

![schema_tss461_mcp23s17_intel_mode_tja_1040](https://github.com/morcibacsi/arduino_tss463_van/raw/master/extras/schema/schema_tss461_mcp23s17_intel_mode_tja_1040.jpg)

### Initialization examples
In version 2.0.0 support was added for TSS461. To have a common codebase for the register setup the actual hardware handling was abstracted away. This means an extra step is required to instantiate the hardware which causes a breaking change from prior versions.

#### TSS463
```C
#include <SPI.h>
#include <itss46x.h>
#include <tss46x_van.h>
#include <tss463.h>

SPIClass* spi;
ITss46x* vanSender;
TSS46X_VAN* VANInterface;

void setup()
{
  SPIClass* spi;
  spi = new SPIClass();
  spi->begin();

  vanSender = new Tss463(VAN_PIN, spi);
  VANInterface = new TSS46X_VAN(vanSender, VAN_125KBPS);
  VANInterface->begin();
}
```
#### TSS461

```C
#include <itss46x.h>
#include <tss46x_van.h>
#include <tss461_intel.h>

ITss46x* vanSender;
TSS46X_VAN* VANInterface;

void setup()
{
    pinSetup = new TSSPinSetup();
    pinSetup->TSS_ALE_PIN   = PB13;
    pinSetup->TSS_WRITE_PIN = PB15;
    pinSetup->TSS_CS_PIN    = PB12;
    pinSetup->TSS_READ_PIN  = PA8;
    pinSetup->TSS_RESET_PIN = PB14;
    
    pinSetup->TSS_AD0_PIN   = PA0;
    pinSetup->TSS_AD1_PIN   = PA1;
    pinSetup->TSS_AD2_PIN   = PA2;
    pinSetup->TSS_AD3_PIN   = PA3;
    pinSetup->TSS_AD4_PIN   = PA4;
    pinSetup->TSS_AD5_PIN   = PA5;
    pinSetup->TSS_AD6_PIN   = PA6;
    pinSetup->TSS_AD7_PIN   = PA7;
    
    vanSender = new Tss461Intel(pinSetup);  
    VANInterface = new TSS46X_VAN(vanSender, VAN_125KBPS);
    VANInterface->begin();
}
```

#### TSS461 with MCP23S17

```C
#include <SPI.h>
#include <itss46x.h>
#include <tss46x_van.h>
#include "tss461_with_mcp23s17_intel.h"

SPIClass* spi;
ITss46x* vanSender;
TSS46X_VAN* VANInterface;

void setup()
{
  SPIClass* spi;
  spi = new SPIClass();
  spi->begin();

  //check tss461_intel.h file for pin assignment
  vanSender = new Tss461WithMcp23s17Intel(VAN_PIN, spi);
  VANInterface = new TSS46X_VAN(vanSender, VAN_125KBPS);
  VANInterface->begin();
}
```

### Installing
Copy the files to your **documents\Arduino\libraries\tss46x_van** folder or install it via the Arduino library manager

Check the **tss463_van_monitor** and **tss463_van_dashboard_experiment** folders inside the extras folder for examples on how to read and write messages on the bus.

### Tested boards
- Arduino UNO/Nano/Pro Mini
- ESP32
- STM32 BluePill

### Native ESP-IDF

Place this checkout in your project's `components/arduino_tss463_van/`, or add its path to `EXTRA_COMPONENT_DIRS` before including ESP-IDF's `project.cmake`. The root `CMakeLists.txt` compiles only the common controller, common SPI protocol, and native ESP-IDF adapter. There is no Arduino framework dependency. `idf_component.yml` declares the minimum IDF version; it does not require registry publication. If your component uses explicit dependencies, add the checkout's component directory name to `REQUIRES`.

A complete receive example is in `examples/esp_idf/`. From an exported ESP-IDF shell:

```sh
cd examples/esp_idf
idf.py set-target esp32
idf.py build
idf.py -p YOUR_PORT flash monitor
```

Adapt its SPI and CS pins to your board. The example assumes an 8 MHz TSS463C XTAL, like the Arduino backend. Initialize the application-owned bus with `spi_bus_initialize()`, then attach the device and initialize the controller:

```cpp
#include "tss463_esp_idf.h"
#include "tss46x_van.h"

// SPI2_HOST must already be initialized by the application.
Tss463EspIdf sender(SPI2_HOST, GPIO_NUM_21);
ESP_ERROR_CHECK(sender.begin());
TSS46X_VAN van(&sender, VAN_125KBPS);
van.begin();
ESP_ERROR_CHECK(sender.last_error());
// Also check sender.synchronization_errors() before proceeding.
bool configured = van.set_channel_for_receive_message(1, 0x000, 30, 0);
ESP_ERROR_CHECK(sender.last_error());
// Check configured and synchronization_errors(); then poll CHRx (raw bit 0).
```

`Tss463EspIdf::begin()` attaches a device without resetting the TSS463C; `van.begin()` performs the Motorola `0x00, 0x00` reset and existing controller initialization. The adapter owns/removes only its device handle, never the bus. `end()` removes the device explicitly (also attempted by the destructor); call it before `spi_bus_free()`. Keep the adapter alive as long as `TSS46X_VAN` uses it. Do not delete transports through `ITss46x*`, which has no virtual destructor.

The native adapter requests 4 MHz, mode 3, MSB first, full duplex. It uses manual active-low CS because protocol timing gaps must also occur while selected. Each complete reset/read/write frame acquires the bus before asserting CS, performs polling byte transfers and the shared timing gaps, then deasserts CS before releasing the bus. Automatic per-transfer CS would split the protocol frame. Inline byte buffers avoid application heap allocation; ESP-IDF allocates its normal device-driver resources during attachment.

Use one task per controller, or externally serialize **all** controller and adapter operations. The SPI bus lock protects the frame against other devices, but does not make access to the same controller thread-safe. Calls are task-context only; there is no new ISR support. Bus acquisition uses the driver's required `portMAX_DELAY` and can wait behind another device.

The common API keeps its existing return values and cannot propagate transport errors. `last_error()` retains the first ESP-IDF driver/GPIO error until `clear_error()` or the next `begin()` attachment attempt; `synchronization_errors()` counts unexpected `0xAA/0x55` markers and resets at `init()`. Check both after initialization and operations. A failed transfer stops further clocking in that frame and releases CS/bus; returned read bytes are not valid after an error. Neither counter implies automatic controller recovery.

Normal receive lifecycle: inspect CHER (`Value & 0x04`) first and rearm without reading on error; otherwise wait for CHRx (`Value & 0x01`), copy with `read_message()`, then `reactivate_channel()`. Reserve a 32-byte output buffer. Legacy identifier zero still matches all; use the explicit-mask overload with tag `0x000` and mask `0xFFF` to match identifier zero exactly. Channel types, ACK/DRAK, compact RAM allocation and received COM reconstruction are shared unchanged with Arduino. Native TSS461 parallel and serial diagnostic adapters are not supplied.

### Build validation

Host regressions build without either framework:

```sh
cmake -S tests -B tests/build
cmake --build tests/build
ctest --test-dir tests/build --output-on-failure
```

On Windows use a Visual Studio developer shell and a suitable CMake generator. Adapter tests use test doubles; they verify framing, timing requests, CS/bus ownership, sync checking and driver failure cleanup, rather than physical electrical timing. `.github/workflows/build.yml` additionally compiles unchanged Arduino receive/transmit examples for AVR, ESP32 and STM32, and the native example with ESP-IDF 5.2, 5.5 and 6.0. The existing monitor PlatformIO configuration is unchanged.

Arduino framework usage remains as shown above: initialize `SPIClass`, construct `Tss463(csPin, spi)`, and pass it to `TSS46X_VAN`. Only platform adapters include framework headers; common code uses fixed-width integers and standard numeric constants. Native ESP-IDF support still requires validation on physical TSS463C hardware, especially SPI/CS timing on each target and shared-bus wiring.

### See also
- [VAN Analyzer for Saleae Logic Analyzer][van_analyzer]
- [VAN bus reader library for ESP32][esp32_van_reader]
- [Majenko's MCP23S10 library][majenko]

### Thanks
I would like to thank [lazarov-g][lazarov-g] without his help and [sketch][lazarov_reader] this library would never exists.

[van_bus]: https://en.wikipedia.org/wiki/Vehicle_Area_Network
[van_network]: https://en.wikipedia.org/wiki/Vehicle_Area_Network
[van_analyzer]: https://github.com/morcibacsi/VanAnalyzer/
[esp32_van_reader]: https://github.com/morcibacsi/esp32_rmt_van_rx
[lazarov_reader]: https://github.com/lazarov-g/vanreader
[lazarov-g]: https://github.com/lazarov-g
[majenko]: https://github.com/MajenkoLibraries/MCP23S17
