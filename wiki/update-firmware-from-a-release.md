In the releases section there are binaries which can be installed with the Flash download tool from Espressif. Follow these steps to install them:

1. Download the Flash Download Tools (ESP8266 & ESP32 & ESP32-S2) from here: [https://www.espressif.com/en/support/download/other-tools](https://www.espressif.com/en/support/download/other-tools)
2. Extract, and run flash_download_tool_3.8.5.exe
3. Select developer mode:

![components](../images/wiki/fw_install_01.png)

4. Select ESP32 DownloadTool

![components](../images/wiki/fw_install_02.png)

5. Connect you ESP32 to the computer using an USB cable

6. Extract the archive you downloaded from the releases section

7. Open `FLASHING.txt` from the extracted archive. It lists the exact files and
addresses for that hardware target. Select all four supplied binaries in the
download tool using those addresses. In particular, the bootloader address is
`0x1000` on the ESP32 v1.3/v1.5 targets and `0x0` on the ESP32-C3/C6 targets.
The remaining addresses are `0x8000` for `partitions.bin`, `0xe000` for
`ota_data_initial.bin`, and `0x10000` for `firmware.bin`.

`app-bundle.json` in the archive is the web app. It is not flashed: install it
over Wi-Fi after the USB flash (see [Installing the web app](#installing-the-web-app) below).

![components](../images/wiki/fw_install_03.png)

8. Press Start button

When you see the following in the command line, you should press (and hold) the Boot button on your board for 2-3 seconds, until it starts writing the data.

![components](../images/wiki/fw_install_04.png)

## [Installing the web app](#installing-the-web-app)

The web app is stored on the bridge's file system, not in the firmware. After a
USB flash (or on a bridge updated from an older firmware) the opening the setup page just shows "The web
app is not installed on the bridge". To install it:

1. Connect a phone or computer to the bridge's Wi-Fi.
2. Open `http://<bridge address>/update` (for example `http://192.168.100.1/update`).
3. Pick the release zip for your board (the same archive you flashed from) or the plain `app-bundle.json` file and press Update. The page installs only the web app; nothing restarts.
4. Now the webapp is available at `http://<bridge address>/` (for example `http://192.168.100.1/`).

Your settings are kept.

<table>
    <tr>
        <td>
            <img align="left" width="300" src="../images/wiki/ota_update/ota_update_3100_1.jpg"/>
        </td>
        <td>
            <img align="left" width="300" src="../images/wiki/ota_update/ota_update_3100_2.jpg"/>
        </td>
    </tr>
</table>

## [Updating over Wi-Fi on firmware v3.9.2 or newer](#ota-update-v392-or-newer)

* Open Setup > Device > Firmware update on a phone or computer (it opens
`http://<bridge address>/update`), pick the release zip for your board and
press Update.
* The page installs the web app and the firmware at the same time.
* The bridge restarts once; reconnect to its Wi-Fi if needed.
* You can also pick a
plain `firmware.bin` or `app-bundle.json`.

### [Bridges with a firmware v3.9.2 or older](#ota-update-v392-or-older)

* Extract `firmware.bin` from the zip and upload it from the Setup page as before.

<table>
    <tr>
        <td>
            <img align="left" width="300" src="../images/wiki/ota_update/ota_update_392.jpg"/>
        </td>
    </tr>
</table>

* After the restart the setup page says the web app is not installed: follow [Installing the web app](#installing-the-web-app) to install it.
