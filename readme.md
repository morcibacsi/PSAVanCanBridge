# PSA VAN-CAN protocol bridge

## Sponsorship

![pcbway_logo.png](./images/pcbway_logo.png)

This project is kindly sponsored by [PCBWay](https://pcbway.com/). They make it easy (and affordable) to get high-quality PCBs, from quick prototypes to fully assembled boards.

I’ve been really happy with their process—simple ordering, helpful support, fast turnaround, and the option for both SMD and THT assembly.

Thanks to PCBWay, you can also order the latest revision of this board directly from them, the files needed for manufacturing can be found in [this repository][psavancanbridgehw].

## What is it ?

In the early 2000s, the PSA Group (Peugeot and Citroën) used a VAN+CAN architecture in their cars. This protocol, also known as AEE2001, used the VAN bus to communicate with various comfort-related equipment and the CAN bus for communication between the BSI and the engine ECU. Around 2005, PSA transitioned to a full CAN (or CAN+CAN) architecture. The CAN+CAN system underwent several evolutions—AEE2004, AEE2007, and later AEE2010—none of which are backward compatible. This means, for example, that a head unit from a newer architecture will not work in a car with an older one. Actually AEE2004 and AEE2007 are mostly compatible and when I refer to AEE2004 below it applies to AEE2007 as well.

The goal of this project is to enable newer peripherals—mainly head units (RD4, RD43, RD45), telematics units (RT6, RCC, NAC, etc.), and multifunction displays (EMF-C, matrix display - MATT)—to function in cars using older protocols.

This is the third iteration of the software and it supports the following conversions (with compatible hardware):
  - AEE2001 ⇒ AEE2004 (VAN-CAN conversion)
  - AEE2001 ⇒ AEE2010 (VAN-CAN conversion)
  - AEE2004 ⇒ AEE2010 (CAN-CAN conversion)

In essence, this software merges the functionality of my previous two projects: PSA VAN-CAN bridge and [PSA CAN bridge](https://github.com/morcibacsi/PSACANBridge).

## Why ?

Because it's fun! But seriously, I wanted to replace the head unit in my car with one that supports MP3 playback while retaining functionality of the original steering wheel remote stalk. I also wanted a shiny new display from newer models to work in my car. If you're interested, you can read the full development story in the [History section in the wiki](wiki/history.md).

## Versions

As mentioned before, this is the third iteration of the software. The previous versions are still available in separate branches, but they will no longer receive updates. The versions may differ in features, and not all features will necessarily be carried over to the latest version. However, feel free to open an issue if there's something you'd like to see supported—I might reconsider it upon request.

- [v1 - former master branch](https://github.com/morcibacsi/PSAVanCanBridge/tree/v1)
- [v2 - former main branch](https://github.com/morcibacsi/PSAVanCanBridge/tree/v2)
- [v3](https://github.com/morcibacsi/PSAVanCanBridge/tree/v3)

## Liability

I've used the software in my own car for years without any issues. However, I take no responsibility if something goes wrong when you build and install it in your own vehicle. Use both the software and hardware at your own risk.

## PCB

You need a custom PCB for the software. I built several hardware revisions using various ESP32 microcontrollers, integrating CAN transceivers and the TSS463C VAN controller onto one board. The KiCad project files are available in [this repository][psavancanbridgehw].

## Tindie

I've started selling pre-assembled and pre-programmed boards on [Tindie](https://www.tindie.com/products/39807/) for anyone who doesn't want to build one themselves—or just wants to support my work.

You can find the board here: [https://www.tindie.com/products/39807/](https://www.tindie.com/products/39807/)

[![I sell on Tindie](./images/tindie-larges.png)](https://www.tindie.com/stores/morcibacsi/?ref=offsite_badges&utm_source=sellers_morcibacsi&utm_medium=badges&utm_campaign=badge_large)

## VAN-CAN (AEE2001 ⇒ AEE2004)
### Components

To make the project work in your car, you'll need:
- Head unit (RD4/RD43/RD45)
- Multifunction display
- ISO-Quadlock-Display-JST XH6 conversion cable ([see more info in the wiki](wiki/pinouts-and-patch-lead.md))
- ISO-fakra aerial antenna converter
- PSA VAN-CAN protocol bridge hardware

![components](./images/components_aee2001_aee2004.png)

### Functionality

I implemented features found in the original V2C boards (see the [history section in the wiki](wiki/history.md))—and more! Here's a video demonstrating most of the functionality. Click on the image to start playing the video.

[![WATCH IT ON YOUTUBE](https://img.youtube.com/vi/Qk_8EhsqwUA/0.jpg)](https://www.youtube.com/watch?v=Qk_8EhsqwUA "Watch it on YouTube")

List of supported functions:

 - Head unit support: RD4/RD43/RD45/RT6/NAC
 - Radio remote stalk support
 - VIN bridging for the anti-theft functionality of the RD4/RD43/RD45 head units
 - Speed and RPM data for automatic volume correction
 - Multifunction display (MFD) messages
 - Air conditioning status: fan speed, recirculation, rear demist, A/C on, temperature, airflow direction (via diagnostics)
 - Odometer features: fuel level, coolant temp, lighting and indicator status, MIL, airbag warning, etc.
 - Illumination control (based on sidelight and dipped beam status)
 - Trip computer data
 - Door status messages
 - Outside temperature
 - Economy mode and seatbelt warnings (if the vehicle speed is above 10km/h)
 - Semi-automatic VIN coding for head unit anti-theft beep suppression

### Telecoding

Since firmware version 3.5.0 telecoding support has been added via the [PyPSADiag][pypsadiag] software which is an open source app for telecoding various PSA ECUs. You can download it from here: [https://github.com/Barracuda09/PyPSADiag](https://github.com/Barracuda09/PyPSADiag)

The firmware creates a Wi-Fi access point as descibed in the Setup section below. When you are connected to the access point you can select the Websocket connection type in PyPSADiag to connect to the V2C Bridge. By opening a Zone file you can telecode the retrofitted ECUs. I have contributed some zone descriptors in the project for some ECUs you might want to use with the V2C Bridge: RD4 (also valid for RD43), RD45, EMF-C, EMF-A, VTH to name a few. The project is very active and has a lot of zone files. I have successfully used it for telecoding NACs and MATTs, VTHs.

![display](./images/PyPSADiag.png)

Since firmware version 3.6.2, the device includes a built-in telecoding function, which can be accessed from the setup page.

It works with JSON files from PyPSADiag. These JSON files contain the zone information to be telecoded. I have not included any of these files, as they are maintained and frequently updated in the PyPSADiag repository.

![telecoding](./images/telecoding.png)

### Network monitor

Since firmware version 3.6.2, the device includes a built-in network monitoring function, which can be accessed from the setup page.

You can monitor both the source and destination networks, as well as both incoming and outgoing messages. Network captures can also be saved for further analysis and debugging.

![telecoding](./images/monitor.png)

### FAQ:

- Does the odometer from XY work?
    - Yes, it should. However, some functions are managed by the odometer itself (ESP deactivation button, door lock button, automatic door locking above 10 km/h, hazard lights, etc.). Because of this, you need to keep at least the printed circuit board from the original odometer, hidden somewhere behind the dashboard.
- Do SMEG, RT6, NAC, etc. work? Which one is the most reliable?
    - All of them should work the same. However, you may need to configure your head unit in the BSI to one that supports navigation. This will enable the additional data frames in your car that are required for navigation.
- Is it possible to use a head unit from one generation with a display from another generation? For example: RD4 (AEE2004) with a 6-pin display (AEE2010), or RD3 (AEE2001) with a 6-pin display (AEE2010) or a 12-pin display (AEE2004)?
    - No. Not even by chaining multiple devices together. The radio and display are tightly coupled and exchange a large number of messages during operation. While it would be theoretically possible to support such a mixed setup, it simply isn't worth the effort to implement.
- Is it possible to implement XY feature?
    - Read the following wiki page for a generic answer: [Feature implementation difficulties](./wiki/faq-adding-features.md)

### Removing the original display (AEE2001 - VAN)

Removing the original display disables the trip computer, door status messages, and the digital A/C system also might stop working. For instance, in the 307, the VAN wires for A/C are routed through the display, breaking the circuit when it's removed. To fix this, create two jumpers on the original connector (pins 4–5 for DATA, 17–18 for DATAB).

![display](./images/mfd_connector_shortcut_photo.jpg)

The reason behind the missing functionality is due to the fact that the display queries the BSI for the trip computer data, and the door statuses. There is an open issue regarding the replacement of the display I mentioned above, please read that.

### Head unit anti-theft protection

PSA head units store the vehicle's VIN. If there's a mismatch between the VIN in the head unit and the one sent on the CAN bus by the BSI, the head unit emits a periodic beep. To resolve this, configure the correct VIN in the device setup page - see the setup section below.

### Compatibility

The VAN-CAN part of the software was tested on a 2004 Peugeot 307 SW. It should work on most PSA cars with VAN bus, including (but not limited to):

- Peugeot 206 (multiplexed -MUX- versions from 2001.09 onward)
- Peugeot 206+
- Peugeot 307 (2001- early 2005)
- Peugeot 406 (from 2000)
- Peugeot 1007 (2005-2007)
- Peugeot Partner
- Citroen C2
- Citroen C3 (2001-2005)
- Citroen C5 (2001-2005)
- Citroen C8 (2001-2005)
- Citroen Berlingo
- Citroen Xsara / Picasso
- EuroVan2 (Peugeot 807,Citroen C8, Fiat Ulysse, Lancia Phedra)

### Installation
The easiest place to install the hardware is behind the head unit. Use a patch lead to convert ISO to Quadlock, exposing VAN and CAN pins to a JST XH6 connector for the bridge hardware. Below you can find the schematics.

⚠️ In board rev. 1.5 and later the DATA and the DATAB lines are swapped, so if you are upgrading your board, you need to swap these two lines.

#### Board rev. <= 1.4

![iso_quadlock_mfd_bridge_v14](./images/iso_quadlock_mfd_bridge_v14.png)

#### Board rev. >= 1.5

![iso_quadlock_mfd_bridge_v14](./images/iso_quadlock_mfd_bridge_v15.png)

## CAN-CAN (AEE2004 ⇒ AEE2010)

### Similar projects

There are a few projects like this which were intended to convert AEE2004 to AEE2010:
- https://github.com/kurkpitaine/stellantis-can-adapter
- https://github.com/ludwig-v/arduino-psa-comfort-can-adapter
- https://github.com/fmiglior/psa_can2004_to_can2010
- https://github.com/npioterczak/rcc_nac_adapter_T4
- https://github.com/V3nn3tj3/arduino-psa-nac-interface-public

They might be good, but I wanted my own version which I can easily modify whenever I want. They might have more features, but for me the goal isn't to replicate every possible use-case, just to have those which I mostly use. Of course I might implement some of the features they have, but that isn't the main goal.

### Components

Components vary depending on what you’re replacing. Common setups include:
- Head unit (RCC/NAC)
  - Quadlock-NAC/RCC/MRN adapter
  - GPS antenne
  - USB converter cable
  - AM/FM antenne converter
  - LVDS cable
  - NAC/RCC
  - Display
- Matrix display (MATT)
  - Adapter cable
  - MATT2010 matrix display
- Common
  - PSA CAN protocol bridge hardware
  - JST XH6 conversion cable ([see more info in the wiki](wiki/pinouts-and-patch-lead.md))

Regarding the cables for the headunit I recommend to search on Aliexpress or similar sites for "Peugeot RCC NAC MRN adapter cable". You can buy everything in one package, save yourself the hussle to hunt down everything one by one. Based on the [pinouts in the wiki](wiki/pinouts-and-patch-lead.md) you can also build your own cable if you want to.

![components](./images/components_aee2004_aee2010.jpg)

### Functionality

Basically the same as in the VAN-CAN section. Almost everything should work just as the peripheral was in a car which it was intended to. But to name a few:

 - Different VIN code support for the head unit (in case you can't modify it in the unit)
 - Show door status message when it isn't supported by default (like in the 5008)
 - Real-time clock support

I made two short videos to see the project in action. Click on the images to start playing the video.

 [![WATCH IT ON YOUTUBE](https://img.youtube.com/vi/Qk7EEoJt94w/0.jpg)](https://www.youtube.com/watch?v=Qk7EEoJt94w "Watch it on YouTube")

 [![WATCH IT ON YOUTUBE](https://img.youtube.com/vi/REh-MzDdc30/0.jpg)](https://www.youtube.com/watch?v=REh-MzDdc30 "Watch it on YouTube")

### NAC app

Since firmware version 3.10.0 the bridge's app can run on the NAC itself, in place of Connected Apps: live car data, trips, fuel history and the bridge's settings, right on the car's touchscreen. See [Installing the NAC app](wiki/install-nac-app.md) for the setup.

![NAC app dashboard](./images/wiki/nac-app/11.png)

### Compatibility

The software was tested on a Peugeot 5008 made in 2012 however most probably it is compatible with all of the cars with a AEE2004/2007 protocol made by the PSA group. Here is a short list about the cars which should be compatible:

- Peugeot 3008
- Peugeot 5008
- Peugeot 307 (2005-)
- Peugeot 407
- etc...

### Installation

Regarding the installation you are a bit on your own as the easiest place might be different across models.
For me the easiest was to connect the 4 wires (12V, GND, CAN High, CAN Low) at the original matrix connector. You might be luckier and can find a CAN+ (12V for the CAN peripherals) at an easier accessible location.

Below you can see the schematics of a patch lead which has the 6 pin connector of the MATT and it's socket, and a quadlock connector. The CAN lines are exposed to a JST XH 6 connector where you can connect the PSA CAN bridge hardware.

Take note that I left out the quadlock socket (only the plug is there) as it has straight wires, except the CAN wires, which I drawn. For this I just bought a quadlock extension cable and removed the CAN wires.

![matt_quadlock_bridge](./images/matt_quadlock_bridge.png)

![matt_quadlock_bridge_patch_lead](./images/matt_quadlock_bridge_patch.jpg)

![quadlock_nac_adapter](./images/quadlock_nac_adapter.jpg)

### Uploading the firmware

When the ESP32 is connected to your PC it is shown as a COM port in the device manager. You can use [esptool from espressiff](https://github.com/espressif/esptool) to upload the firmware from the release. The command used to upload:

```cmd
esptool.exe --chip esp32c6 --port COM10 --baud 921600 --before default_reset --after hard_reset write_flash -z --flash_mode keep --flash_freq keep --flash_size keep 0x0 bootloader.bin 0x8000 partitions.bin 0xe000 ota_data_initial.bin 0x10000 firmware.bin
```

Since firmware version 3.5.0 OTA update is supported from the Setup page, so you don't need to connect the board to a PC.

Newer firmware (>3.9.2) implemented a webapp, which isn't part of the firmware, but is installed on the device's file system. This gives two small inconveniences:
- When coming from an older firmware, the webapp needs to be installed once after the firmware update.
- When updating through USB, the webapp needs to be installed after the firmware.

After the webapp is installed, the firmware can be updated with a single step from a release zip file. So the first time you update from an older firmware, you need to do two steps: first install the webapp, then update the firmware. After that, all future updates are a single step as before.

See [update-firmware-from-a-release](wiki/update-firmware-from-a-release.md).

## Setup

The device creates a Wi-Fi access point (SSID: PSA VAN-CAN Bridge, password: 123456789) at startup for 120 seconds.

After connecting to the access point the setup page is available by opening the following address in a web browser: http://192.168.100.1/ (note that it is **http** and **not https** some browsers like trying to open webpages through https, but this won't work that way)

After setting up the board, a reboot is needed (there is a button on the setup page).

It is possible to configure an SSID and password that the device will attempt to connect to at startup. If the connection is successful, the device can be accessed at http://psavancanbridge.local/. If the stored Wi-Fi network is not found, the device will fall back to AP mode.

## Building the project

### From PlatformIO
This project uses PlatformIO. Set your board type in platformio.ini. The name format is:

MCU_BOARD_REV_OPTION

Selecting one of these will load the corresponding BoardConfig_*.h file. These contain the board specific pin settings. The default is the 1.6 version with ULP VAN bus writing (so no TSS463C is needed when used on a car with VAN bus).

Examples:
```ini
#default_envs = esp32_v14
#default_envs = esp32_v15_van_ulp
#default_envs = esp32_v15_van_tss463
#default_envs = esp32_v13_can
#default_envs = esp32_v15_can
default_envs = esp32c6_v16
```

The release builds use PlatformIO Core 6.1.19 and the platform/framework versions
already pinned in `platformio.ini`. To reproduce one CI build locally:

```bash
python -m pip install platformio==6.1.19
PLATFORMIO_BUILD_FLAGS='-D FIRMWARE_VERSION=\"1.2.3\"' pio run -e esp32c6_v16
python scripts/package_firmware.py --environment esp32c6_v16 --version 1.2.3
```

On Windows, `build.esp32c6_v16.bat v1.2.3` performs the same build and calls the
shared packaging script. The other target-specific batch files work the same way,
and `build.all.bat v1.2.3` builds every release target. The batch files are thin
compatibility wrappers around the cross-platform Python builder:

```bash
python scripts/build_firmware.py esp32c6_v16 1.2.3
python scripts/build_firmware.py --all 1.2.3
```

Running `python scripts/build_firmware.py` without arguments starts an interactive
target and version selection. The builder owns the supported-target list, invokes
PlatformIO with the version build flag, and then calls the shared packager.

The packaging script supports these release targets:

- `esp32_v13_can`
- `esp32_v14_can`
- `esp32_v15_can`
- `esp32_v15_van_ulp`
- `esp32c6_v16`

It reads the required binary names and flash offsets from each environment's
`upload_command`, validates the PlatformIO outputs, and writes the target ZIP to
`firmware/`. Run `python scripts/package_firmware.py --help` for all options.

### Creating a release

Pushing a semantic-version tag builds all five targets independently and publishes
their ZIP files plus `SHA256SUMS.txt` on the GitHub Releases page:

```bash
git tag -a v1.2.3 -m "Release v1.2.3"
git push origin v1.2.3
```

The tag must be `vMAJOR.MINOR.PATCH`. The workflow also accepts prerelease tags
such as `v1.2.3-alpha.1`, `v1.2.3-beta.1`, or `v1.2.3-rc.1` and marks their
GitHub Releases as prereleases. The version compiled into the firmware omits the
leading `v`.

The workflow can be run manually with an explicit version to produce downloadable
GitHub Actions artifacts for testing; manual runs never publish a GitHub Release.
Artifacts are retained for 14 days. Tag runs refuse to overwrite an existing
release for the same tag. Deleting or moving an already published release tag
should generally be avoided.

### From Arduino
This version uses the ESP-IDF framework. Arduino compilation is not supported.

[psavancanbridgehw]: https://github.com/morcibacsi/PSAVanCanBridgeHW
[pypsadiag]: https://github.com/Barracuda09/PyPSADiag
