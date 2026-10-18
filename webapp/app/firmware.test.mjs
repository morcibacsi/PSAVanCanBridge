// Unit tests for the firmware update upload (app/src/setup/firmwareUpdate.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import {updateUrl, uploadBlocker, uploadFirmware, imageProblem, UPLOAD_TIMEOUT} from './src/setup/firmwareUpdate.js';

const wait = () => new Promise(resolve => setTimeout(resolve, 0));
// ESP32 image header bytes: magic, then the chip ID in bytes 12-13 (ESP32-C6 = 13).
const header = (chip, high) => [0xE9, 5, 2, 0x20, 0, 0, 0, 0, 0xEE, 0, 0, 0, chip, high || 0, 0, 0];
const C6_IMAGE = header(13).concat([1, 2, 3, 4]);

// File-like object with the bytes the image check reads.
function file(bytes, name) {
    const data = Uint8Array.from(bytes);
    return {name: name || 'firmware.bin', size: data.length, data, slice: (start, end) => ({part: data.slice(start, end)})};
}

function fakeWindow() {
    const requests = [];
    function XMLHttpRequest() {
        this.upload = {};
        this.aborted = false;
        requests.push(this);
    }
    XMLHttpRequest.prototype.open = function (method, url) { this.method = method; this.url = url; };
    XMLHttpRequest.prototype.send = function (body) { this.body = body; };
    XMLHttpRequest.prototype.abort = function () { this.aborted = true; };
    function FileReader() {}
    FileReader.prototype.readAsArrayBuffer = function (blob) {
        setTimeout(() => {
            if (blob.fail) { this.onerror(); return; }
            this.result = blob.part.buffer.slice(blob.part.byteOffset, blob.part.byteOffset + blob.part.byteLength);
            this.onload();
        }, 0);
    };
    return {XMLHttpRequest, FileReader, Uint8Array, requests};
}

function start(win, image, chip) {
    const events = {progress: [], done: []};
    const cancel = uploadFirmware(win, 'http://192.168.100.1/api/update', image, chip === undefined ? 'ESP32-C6' : chip,
        fraction => events.progress.push(fraction), error => events.done.push(error));
    return {events, cancel};
}

test('The update URL is the app endpoint host over HTTP', () => {
    assert.equal(updateUrl('ws://192.168.100.1/'), 'http://192.168.100.1/api/update');
    assert.equal(updateUrl('ws://192.168.100.1'), 'http://192.168.100.1/api/update');
    assert.equal(updateUrl('WSS://bridge.local:8443/a?x=1'), 'https://bridge.local:8443/api/update');
    assert.equal(updateUrl('ws://0xc0a86401/a'), 'http://0xc0a86401/api/update');
    for (const bad of ['', null, undefined, 'http://bridge/', 'data:text/html,x']) { assert.equal(updateUrl(bad), null); }
});

test('The update is blocked on the NAC, in the demo and without upload support', () => {
    const win = fakeWindow();
    const bridge = {demo: false, endpoint: 'ws://192.168.100.1/'};
    assert.equal(uploadBlocker(win, bridge), '');
    assert.match(uploadBlocker(Object.assign({Device: {}}, win), bridge), /NAC cannot upload files/);
    assert.match(uploadBlocker(win, {demo: true}), /demo/);
    assert.match(uploadBlocker(Object.assign({}, win, {XMLHttpRequest: undefined}), bridge), /cannot upload/);
    assert.match(uploadBlocker(Object.assign({}, win, {FileReader: undefined}), bridge), /cannot upload/);
    assert.match(uploadBlocker(win, {demo: false, endpoint: 'about:blank'}), /cannot upload/);
});

test('The image header is checked against the bridge chip', () => {
    assert.equal(imageProblem(Uint8Array.from(header(13)), 'ESP32-C6'), '');
    assert.equal(imageProblem(Uint8Array.from(header(0)), 'ESP32-C6'), 'This firmware is for ESP32, but this bridge is ESP32-C6.');
    assert.equal(imageProblem(Uint8Array.from(header(5)), 'ESP32'), 'This firmware is for ESP32-C3, but this bridge is ESP32.');
    assert.equal(imageProblem(Uint8Array.from(header(0x34, 0x12)), 'ESP32-C6'),
        'This firmware is for an unknown chip, but this bridge is ESP32-C6.');
    // Without a known bridge chip only the magic is checked; the bridge checks the chip.
    assert.equal(imageProblem(Uint8Array.from(header(0)), null), '');
    assert.equal(imageProblem(Uint8Array.from(header(0)), 'an unknown chip'), '');
    assert.equal(imageProblem(Uint8Array.from([0x7B, 0x22]), null), 'This file is not a firmware image.');
    assert.equal(imageProblem(Uint8Array.from(header(13).slice(0, 15)), 'ESP32-C6'), 'This file is not a firmware image.');
});

test('A firmware image is posted as the raw body with progress, and 200 completes it', async () => {
    const win = fakeWindow();
    const image = file(C6_IMAGE);
    const {events} = start(win, image);
    assert.equal(win.requests.length, 0); // The header is checked first.
    await wait();
    const xhr = win.requests[0];
    assert.equal(xhr.method, 'POST');
    assert.equal(xhr.url, 'http://192.168.100.1/api/update');
    assert.equal(xhr.body, image);
    assert.equal(xhr.timeout, UPLOAD_TIMEOUT);
    xhr.upload.onprogress({lengthComputable: true, loaded: 5, total: 20});
    xhr.upload.onprogress({lengthComputable: false, loaded: 2, total: 0});
    xhr.upload.onprogress({lengthComputable: true, loaded: 20, total: 20});
    xhr.status = 200; xhr.responseText = 'Update successful, rebooting...';
    xhr.onload();
    assert.deepEqual(events.progress, [0.25, 1]);
    assert.deepEqual(events.done, [null]);
});

test('The bridge error text is reported, and other failures have their own messages', async () => {
    const cases = [
        [xhr => { xhr.status = 400; xhr.responseText = 'This file is not a firmware image.\n'; xhr.onload(); },
            'This file is not a firmware image.'],
        [xhr => { xhr.status = 500; xhr.responseText = ''; xhr.onload(); }, 'HTTP 500'],
        [xhr => xhr.onerror(), 'The connection to the bridge was lost.'],
        [xhr => xhr.ontimeout(), 'The bridge did not finish in time.']
    ];
    for (const [act, text] of cases) {
        const win = fakeWindow();
        const {events} = start(win, file(C6_IMAGE));
        await wait();
        act(win.requests[0]);
        assert.equal(events.done.length, 1);
        assert.equal(events.done[0].message, text);
    }
});

test('Empty, unreadable and non-image files are refused before uploading', async () => {
    for (const [image, text] of [
        [file([]), 'The file is empty.'],
        [file([0x7B, 0x22]), 'This file is not a firmware image.'],
        [file(header(0)), 'This firmware is for ESP32, but this bridge is ESP32-C6.'],
        [Object.assign(file(C6_IMAGE), {slice: () => ({fail: true})}), 'Could not read the file.']
    ]) {
        const win = fakeWindow();
        const {events} = start(win, image);
        await wait(); await wait();
        assert.equal(win.requests.length, 0);
        assert.deepEqual(events.done.map(error => error.message), [text]);
    }
});

test('Cancelling aborts the upload without a callback', async () => {
    const win = fakeWindow();
    const {events, cancel} = start(win, file(C6_IMAGE));
    await wait();
    cancel();
    assert.equal(win.requests[0].aborted, true);
    assert.equal(win.requests[0].onload, null);
    assert.deepEqual(events.done, []);
    // Cancelling while the header is read sends nothing.
    const early = fakeWindow();
    const second = start(early, file(C6_IMAGE));
    second.cancel();
    await wait();
    assert.equal(early.requests.length, 0);
    assert.deepEqual(second.events.done, []);
});
