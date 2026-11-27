// Tests the update page's file handling (data/update.js): zip reading, CRC-32, SHA-256,
// the firmware chip check and the app-first plan. Run: node test/update_page/test_update_page.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, '../../data/update.js'), 'utf8');
const context = {Uint8Array, Blob, Response, DecompressionStream, Error, Math, String};
vm.createContext(context);
vm.runInContext(source + '\nthis.BridgeUpdate = BridgeUpdate;', context);
const U = context.BridgeUpdate;

const bytes = text => new Uint8Array(Buffer.from(text, 'latin1'));
const APP = bytes('{"ok":true,"id":"app-bundle","type":"js","content":"var NacApplication={};"}');
// ESP32 image header: magic, then the chip ID in bytes 12-13 (ESP32-C6 = 13).
const firmware = chip => new Uint8Array([0xE9, 5, 2, 0x20, 0, 0, 0, 0, 0xEE, 0, 0, 0, chip, 0, 0, 0, 1, 2, 3, 4]);

// A zip like scripts/package_firmware.py writes: entries {name, data, deflate}.
function zip(entries, damage) {
    const locals = [], centrals = [];
    let offset = 0;
    for (const e of entries) {
        const name = Buffer.from(e.name);
        const raw = Buffer.from(e.data);
        const packed = e.deflate ? zlib.deflateRawSync(raw) : raw;
        const crc = zlib.crc32 ? zlib.crc32(raw) : U.crc32(raw);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(e.deflate ? 8 : 0, 8);
        local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(name.length, 26);
        const data = Buffer.from(packed);
        if (damage === e.name) { data[data.length - 1] ^= 0xFF; }
        locals.push(local, name, data);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
        central.writeUInt16LE(e.deflate ? 8 : 0, 10); central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(raw.length, 24);
        central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
        centrals.push(central, name);
        offset += 30 + name.length + packed.length;
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
    return new Uint8Array(Buffer.concat([...locals, directory, end]));
}
const parts = (name, data) => new Promise(resolve => U.parts(name, data, (error, found) => resolve({error, found})));

test('CRC-32 and SHA-256 match the reference values', () => {
    assert.equal(U.crc32(bytes('123456789')), 0xCBF43926);
    for (const text of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'y'.repeat(64), 'z'.repeat(1000)]) {
        assert.equal(U.sha256Hex(bytes(text)), crypto.createHash('sha256').update(text, 'latin1').digest('hex'));
    }
});

test('A release zip yields the app and the firmware, stored or deflated', async () => {
    for (const deflate of [false, true]) {
        const file = zip([{name: 'FLASHING.txt', data: 'x'}, {name: 'esp32c6_v18/firmware.bin', data: firmware(13), deflate},
            {name: 'esp32c6_v18/app-bundle.json', data: APP, deflate}]);
        const {error, found} = await parts('release.zip', file);
        assert.equal(error, null);
        assert.deepEqual(Array.from(found.firmware), Array.from(firmware(13)));
        assert.deepEqual(Array.from(found.app), Array.from(APP));
    }
});

test('Damaged, foreign and empty zips are refused', async () => {
    let r = await parts('r.zip', zip([{name: 'firmware.bin', data: firmware(13)}, {name: 'app-bundle.json', data: APP}], 'app-bundle.json'));
    assert.match(r.error.message, /app-bundle\.json in the zip is damaged/);
    r = await parts('r.zip', zip([{name: 'readme.txt', data: 'hello'}]));
    assert.match(r.error.message, /neither firmware\.bin nor the web app/);
    r = await parts('r.zip', zip([{name: 'app-bundle.json', data: 'not an app'}]));
    assert.match(r.error.message, /web app in the zip is not valid/);
    r = await parts('notes.txt', bytes('hello'));
    assert.match(r.error.message, /not a release zip/);
});

test('A plain firmware.bin or app file is accepted on its own', async () => {
    let r = await parts('firmware.bin', firmware(13));
    assert.equal(r.found.app, null);
    assert.equal(r.found.firmware.length, 20);
    r = await parts('app-bundle.json', APP);
    assert.equal(r.found.firmware, null);
    assert.equal(r.found.app.length, APP.length);
});

test('The firmware must be built for the bridge chip', () => {
    assert.equal(U.firmwareProblem(firmware(13), 'ESP32-C6'), '');
    assert.equal(U.firmwareProblem(firmware(13), null), '');
    assert.equal(U.firmwareProblem(firmware(0), 'ESP32-C6'), 'This firmware is for ESP32, but this bridge is ESP32-C6.');
    assert.equal(U.firmwareProblem(APP, 'ESP32-C6'), 'This file is not a firmware image.');
});

test('The app goes first, the firmware last, and an installed app is skipped', () => {
    const sha = crypto.createHash('sha256').update(Buffer.from(APP)).digest('hex');
    let steps = U.plan({app: APP, firmware: firmware(13)}, {app: {installed: false, id: ''}});
    assert.deepEqual(Array.from(steps, s => s.kind), ['app', 'firmware']);
    assert.equal(steps[0].sha256, sha);
    steps = U.plan({app: APP, firmware: firmware(13)}, {app: {installed: true, id: sha.slice(0, 32)}});
    assert.deepEqual(Array.from(steps, s => s.kind), ['firmware']);
    assert.equal(U.plan({app: APP, firmware: null}, {app: {installed: true, id: sha.slice(0, 32)}}).length, 0);
    assert.equal(U.plan({app: APP, firmware: null}, null).map(s => s.kind).join(), 'app');
});
