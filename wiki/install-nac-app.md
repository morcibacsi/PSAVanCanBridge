## Installing the NAC App

From version 3.10.0 the setup page was rewritten to be more like a web application. When set up properly, the NAC shows it in place of the likely never-used "Connected Apps".

[![Connected Apps on the NAC](../images/wiki/nac-app/00.png)](../images/wiki/nac-app/00.png)

### Before you start

- Firmware 3.10.0 or newer, with the web app installed (installing a release zip through the bridge's `/update` page installs both).
- The destination protocol is AEE2010 (the NAC's CAN bus). With any other destination, the NAC app section is shown but its buttons stay disabled.
- The ignition is on for the whole setup: the bridge changes a setting in the NAC through diagnostics.
- No diagnostic tool is connected to the bridge at the same time.

### Setup

1. Connect the NAC to the bridge's Wi-Fi. On the NAC open Networks → **Wi-Fi network connection** and join **PSA VAN-CAN Bridge** (password `123456789`).

   [![The NAC's Networks menu](../images/wiki/nac-app/01.png)](../images/wiki/nac-app/01.png)

2. Connect your PC or phone to the same **PSA VAN-CAN Bridge** network and open the setup page in a browser: `http://192.168.100.1/`

   The screenshots below show `192.168.100.15`, because my bridge is also connected to my home network. Yours will be `192.168.100.1`.

3. Click **Setup**.

   [![The app's home page](../images/wiki/nac-app/02.png)](../images/wiki/nac-app/02.png)

4. Under **Protocol** select your protocols, set the radio type to **NAC**, then click **Save**. The NAC app menu only appears once the radio type is saved.

   [![The Protocol section with radio type NAC](../images/wiki/nac-app/03.png)](../images/wiki/nac-app/03.png)

5. Open the new **NAC app** menu on the left. There are several ways to set it up; the most straightforward is:
   - Start-up mode: **With loader**
   - Address: **Bridge Wi-Fi**
   - Click **Connect**, confirm with **Write**, then click **Restart NAC** and confirm.

   This replaces Connected Apps with our own app. The NAC screen turns off and restarts in about a minute.

   [![The NAC app section](../images/wiki/nac-app/04.png)](../images/wiki/nac-app/04.png)
   [![Confirming the write](../images/wiki/nac-app/05.png)](../images/wiki/nac-app/05.png)
   [![Confirming the NAC restart](../images/wiki/nac-app/06.png)](../images/wiki/nac-app/06.png)

6. When the NAC has restarted, open **Connected Apps**. This first time it shows a blank page. Don't worry: tap anywhere on the screen and it loads the app. If nothing happens, the NAC's Wi-Fi may not be connected yet; wait a few seconds and tap again.

   [![The blank page in Connected Apps](../images/wiki/nac-app/07.png)](../images/wiki/nac-app/07.png)

7. The app starts loading.

   [![The app loading on the NAC](../images/wiki/nac-app/08.png)](../images/wiki/nac-app/08.png)

8. The app opens on the NAC and finishes the setup by itself: it installs the loader, checks it and turns it on, then says *The loader is installed and active*. You don't need to touch the PC or phone any more. Tap **Restart NAC** to start using it now, or **Later** to use it after the next restart.

   [![The setup finished on the NAC](../images/wiki/nac-app/09.png)](../images/wiki/nac-app/09.png)

9. From the next restart, opening **Connected Apps** shows a short loading screen (three dots) and then the app. There is no blank page and no tap needed any more.

   [![The app's home page on the NAC](../images/wiki/nac-app/10.png)](../images/wiki/nac-app/10.png)
   [![The dashboard on the NAC](../images/wiki/nac-app/11.png)](../images/wiki/nac-app/11.png)

10. If you root your NAC, a small [NAC] button appears in the status bar. From there, if you use my other repository, you get additional features like full-screen Android Auto, directions from Android Auto, etc. More on that in the [PSA NAC toolbox](https://github.com/morcibacsi/psa-nac-toolbox).

### Undoing it

Open Setup → **NAC app**, click **Restore factory page**, then **Restart NAC**. Connected Apps goes back to the original page.

### If something goes wrong

- **The page stays blank after tapping:** the NAC's Wi-Fi wasn't connected yet. Wait a few seconds and tap again; no restart is needed.
- **The bridge restarted during the setup:** nothing is lost. Open Setup → **NAC app** again and continue; step 1 already shows as done.
- **"Another NAC job is running":** wait until it finishes, then try again.
- **"A diagnostic client is connected":** disconnect the diagnostic tool from the bridge and try again.
- **"The destination protocol must be AEE2010":** the NAC app only works when the NAC's CAN bus is the destination.
