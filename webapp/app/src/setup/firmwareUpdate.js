// Firmware update from a phone or computer that opened the bridge's page. This is the
// one exception to the app's WebSocket-only rule: the firmware takes the image as a raw
// HTTP body (POST /api/update) and restarts after a successful write. The NAC cannot
// pick files and has no working XHR, so there the update stays unavailable.
export const UPDATE_PATH = '/api/update';
export const UPLOAD_TIMEOUT = 180000;
// ESP32 application image header (esp_image_header_t): byte 0 is the magic and
// bytes 12-13 the chip the image was built for (little endian ESP_CHIP_ID_*).
export const IMAGE_MAGIC = 0xE9;
export const HEADER_BYTES = 16;
// Same names as the firmware's FirmwareImage::ChipName (src/Helpers/FirmwareImage.hpp),
// which the bridge reports as `chip` in GET time.
export const CHIP_NAMES = {0: 'ESP32', 2: 'ESP32-S2', 5: 'ESP32-C3', 9: 'ESP32-S3', 12: 'ESP32-C2',
    13: 'ESP32-C6', 16: 'ESP32-H2', 18: 'ESP32-P4'};

// Why the image header does not fit this bridge, or ''. Without a known bridge chip
// only the magic is checked; the bridge checks the chip itself.
export function imageProblem(bytes, chip) {
    if (bytes.length < HEADER_BYTES || bytes[0] !== IMAGE_MAGIC) { return 'This file is not a firmware image.'; }
    if (!chip || chip === 'an unknown chip') { return ''; }
    const id = bytes[12] | (bytes[13] << 8);
    const target = CHIP_NAMES[id] || 'an unknown chip';
    return target === chip ? '' : 'This firmware is for ' + target + ', but this bridge is ' + chip + '.';
}

// http(s)://host[:port]/api/update for the app's ws(s)://host[:port]/path endpoint.
export function updateUrl(endpoint) {
    const match = /^ws(s?):\/\/([^/?#]+)/i.exec(endpoint || '');
    return match ? 'http' + match[1].toLowerCase() + '://' + match[2] + UPDATE_PATH : null;
}

// Why the update cannot run here, or '' when it can.
export function uploadBlocker(win, bridge) {
    if (bridge.demo) { return 'Not available in the demo preview.'; }
    if (win.Device) { return 'Use a phone or computer on the bridge\'s network: the NAC cannot upload files.'; }
    if (!win.XMLHttpRequest || !win.FileReader || !updateUrl(bridge.endpoint)) { return 'This browser cannot upload files.'; }
    return '';
}

function message(xhr) {
    const text = typeof xhr.responseText === 'string' ? xhr.responseText.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    return text || 'HTTP ' + xhr.status;
}

// Checks the image header against the bridge's chip (null when unknown), then posts
// the file. onProgress(fraction) follows the upload; done(error) ends it once.
// Returns a function that cancels the upload.
export function uploadFirmware(win, url, file, chip, onProgress, done) {
    let xhr = null;
    let finished = false;
    function finish(error, notify) {
        if (finished) { return; }
        finished = true;
        if (xhr) {
            xhr.onload = xhr.onerror = xhr.ontimeout = null;
            if (xhr.upload) { xhr.upload.onprogress = null; }
            if (notify === false) { try { xhr.abort(); } catch (problem) { /* already done */ } }
        }
        if (notify !== false) { done(error); }
    }
    function send() {
        try {
            xhr = new win.XMLHttpRequest();
            xhr.open('POST', url);
            xhr.timeout = UPLOAD_TIMEOUT;
            if (xhr.upload) {
                xhr.upload.onprogress = event => {
                    if (event.lengthComputable && event.total > 0) { onProgress(event.loaded / event.total); }
                };
            }
            xhr.onload = () => finish(xhr.status === 200 ? null : new Error(message(xhr)));
            xhr.onerror = () => finish(new Error('The connection to the bridge was lost.'));
            xhr.ontimeout = () => finish(new Error('The bridge did not finish in time.'));
            xhr.send(file);
        } catch (error) { finish(new Error('This browser cannot upload files.')); }
    }
    if (!file || !file.size) {
        setTimeout(() => finish(new Error('The file is empty.')), 0);
        return () => finish(null, false);
    }
    const reader = new win.FileReader();
    reader.onload = () => {
        if (finished) { return; }
        const problem = imageProblem(new win.Uint8Array(reader.result), chip);
        if (problem) { finish(new Error(problem)); return; }
        send();
    };
    reader.onerror = () => finish(new Error('Could not read the file.'));
    reader.readAsArrayBuffer(file.slice(0, HEADER_BYTES));
    return () => finish(null, false);
}
