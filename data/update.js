// The bridge's update page (/update, update.html): installs a release zip, a firmware.bin
// or a web app file from a phone or computer. Built into the firmware, so it works when no
// web app is installed. The app goes first (POST /api/webapp, no restart), the firmware
// last (POST /api/update, which restarts the bridge): one restart, one reconnect.
//
// Plain JavaScript for ordinary browsers (not the NAC). No crypto.subtle (not available
// over plain http): SHA-256 and CRC-32 are computed here. Tested by
// test/update_page/test_update_page.mjs.
var BridgeUpdate = (function () {
    'use strict';

    var APP_PREFIX = '{"ok":true,"id":"app-bundle","type":"js","content":"';
    var IMAGE_MAGIC = 0xE9;
    // Same names as the firmware's FirmwareImage::ChipName (GET /api/version "chip").
    var CHIP_NAMES = {0: 'ESP32', 2: 'ESP32-S2', 5: 'ESP32-C3', 9: 'ESP32-S3', 12: 'ESP32-C2',
        13: 'ESP32-C6', 16: 'ESP32-H2', 18: 'ESP32-P4'};

    var crcTable = null;
    function crc32(bytes) {
        if (!crcTable) {
            crcTable = [];
            for (var n = 0; n < 256; n++) {
                var c = n;
                for (var k = 0; k < 8; k++) { c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; }
                crcTable[n] = c >>> 0;
            }
        }
        var crc = 0xFFFFFFFF;
        for (var i = 0; i < bytes.length; i++) { crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8); }
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    function sha256Hex(bytes) {
        var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
        var length = bytes.length;
        var padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
        padded.set(bytes);
        padded[length] = 0x80;
        var bits = length * 8;
        for (var b = 0; b < 8; b++) { padded[padded.length - 1 - b] = Math.floor(bits / Math.pow(2, 8 * b)) & 0xFF; }
        var w = new Array(64);
        for (var offset = 0; offset < padded.length; offset += 64) {
            for (var i = 0; i < 16; i++) {
                var p = offset + 4 * i;
                w[i] = ((padded[p] << 24) | (padded[p + 1] << 16) | (padded[p + 2] << 8) | padded[p + 3]) >>> 0;
            }
            for (i = 16; i < 64; i++) {
                var x = w[i - 15], y = w[i - 2];
                var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
                var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
            }
            var a = h[0], bb = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
            for (i = 0; i < 64; i++) {
                var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
                var ch = (e & f) ^ (~e & g);
                var t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
                var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
                var maj = (a & bb) ^ (a & c) ^ (bb & c);
                var t2 = (S0 + maj) >>> 0;
                hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
            }
            h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + bb) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
            h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
        }
        var hex = '';
        for (i = 0; i < 8; i++) { hex += ('00000000' + h[i].toString(16)).slice(-8); }
        return hex;
    }

    function u16(bytes, at) { return bytes[at] | (bytes[at + 1] << 8); }
    function u32(bytes, at) { return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0; }

    // The entries of a zip, from its central directory: [{name, method, crc, size, data}],
    // data being the stored or deflated bytes.
    function readZip(bytes) {
        var end = -1;
        for (var i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 65535; i--) {
            if (u32(bytes, i) === 0x06054b50) { end = i; break; }
        }
        if (end < 0) { throw new Error('This is not a zip file.'); }
        var count = u16(bytes, end + 10);
        var at = u32(bytes, end + 16);
        var entries = [];
        for (var n = 0; n < count; n++) {
            if (u32(bytes, at) !== 0x02014b50) { throw new Error('The zip file is damaged.'); }
            var method = u16(bytes, at + 10);
            var crc = u32(bytes, at + 16);
            var packed = u32(bytes, at + 20);
            var size = u32(bytes, at + 24);
            var nameLength = u16(bytes, at + 28);
            var extra = u16(bytes, at + 30);
            var comment = u16(bytes, at + 32);
            var local = u32(bytes, at + 42);
            var name = '';
            for (var c = 0; c < nameLength; c++) { name += String.fromCharCode(bytes[at + 46 + c]); }
            if (u32(bytes, local) !== 0x04034b50) { throw new Error('The zip file is damaged.'); }
            var dataStart = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
            entries.push({name: name, method: method, crc: crc, size: size,
                data: bytes.subarray(dataStart, dataStart + packed)});
            at += 46 + nameLength + extra + comment;
        }
        return entries;
    }

    // An entry's bytes, checked against its CRC-32. done(error, bytes).
    function unpack(entry, done) {
        function check(bytes) {
            if (bytes.length !== entry.size || crc32(bytes) !== entry.crc) {
                done(new Error(entry.name + ' in the zip is damaged (CRC mismatch).'));
            } else { done(null, bytes); }
        }
        if (entry.method === 0) { check(entry.data); return; }
        if (entry.method !== 8 || typeof DecompressionStream === 'undefined') {
            done(new Error('This browser cannot unpack ' + entry.name + ' from the zip. Unzip it and pick the file.'));
            return;
        }
        var stream = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        new Response(stream).arrayBuffer().then(function (buffer) { check(new Uint8Array(buffer)); },
            function () { done(new Error(entry.name + ' in the zip is damaged.')); });
    }

    function startsWith(bytes, text) {
        if (bytes.length < text.length) { return false; }
        for (var i = 0; i < text.length; i++) { if (bytes[i] !== text.charCodeAt(i)) { return false; } }
        return true;
    }
    function isZip(bytes) { return bytes.length > 4 && u32(bytes, 0) === 0x04034b50; }
    function isFirmware(bytes) { return bytes.length > 16 && bytes[0] === IMAGE_MAGIC; }
    function isApp(bytes) { return startsWith(bytes, APP_PREFIX) && bytes[bytes.length - 1] === 0x7D; }

    // What a picked file holds: done(error, {firmware, app}) (either may be null).
    function parts(name, bytes, done) {
        if (isFirmware(bytes)) { done(null, {firmware: bytes, app: null}); return; }
        if (isApp(bytes)) { done(null, {firmware: null, app: bytes}); return; }
        if (!isZip(bytes)) { done(new Error(name + ' is not a release zip, a firmware.bin or a web app file.')); return; }
        var entries;
        try { entries = readZip(bytes); } catch (error) { done(error); return; }
        var pick = function (test) { for (var i = 0; i < entries.length; i++) { if (test(entries[i].name)) { return entries[i]; } } return null; };
        var firmware = pick(function (n) { return /(^|\/)firmware\.bin$/.test(n); });
        var app = pick(function (n) { return /(^|\/)app-bundle\.json$/.test(n); });
        if (!firmware && !app) { done(new Error('The zip holds neither firmware.bin nor the web app.')); return; }
        var result = {firmware: null, app: null};
        var next = function (entry, key, then) {
            if (!entry) { then(); return; }
            unpack(entry, function (error, data) {
                if (error) { done(error); return; }
                result[key] = data;
                then();
            });
        };
        next(app, 'app', function () {
            next(firmware, 'firmware', function () {
                if (result.app && !isApp(result.app)) { done(new Error('The web app in the zip is not valid.')); return; }
                if (result.firmware && !isFirmware(result.firmware)) { done(new Error('firmware.bin in the zip is not a firmware image.')); return; }
                done(null, result);
            });
        });
    }

    // Why the firmware does not fit this bridge's chip, or ''.
    function firmwareProblem(bytes, chip) {
        if (!isFirmware(bytes)) { return 'This file is not a firmware image.'; }
        var target = CHIP_NAMES[bytes[12] | (bytes[13] << 8)] || 'an unknown chip';
        return chip && target !== chip ? 'This firmware is for ' + target + ', but this bridge is ' + chip + '.' : '';
    }

    // The steps for what was picked: [{kind: 'app'|'firmware', bytes, sha256?}], app first.
    // An app identical to the installed one (same bundle ID) is skipped.
    function plan(found, version) {
        var steps = [];
        if (found.app) {
            var sha = sha256Hex(found.app);
            var installed = version && version.app && version.app.installed ? version.app.id : '';
            if (sha.slice(0, 32) !== installed) { steps.push({kind: 'app', bytes: found.app, sha256: sha}); }
        }
        if (found.firmware) { steps.push({kind: 'firmware', bytes: found.firmware}); }
        return steps;
    }

    return {crc32: crc32, sha256Hex: sha256Hex, readZip: readZip, unpack: unpack, parts: parts,
        firmwareProblem: firmwareProblem, plan: plan, isApp: isApp, isFirmware: isFirmware};
}());

// The page (update.html); not in the tests.
(function () {
    if (typeof document === 'undefined' || !document.getElementById('update-file')) { return; }
    var $ = function (id) { return document.getElementById(id); };
    var state = $('update-state'), status = $('update-status'), bar = $('update-bar'), button = $('update-start');
    var version = null;

    function say(text, kind) { status.textContent = text; status.className = kind || ''; }
    function progress(fraction) { bar.style.width = Math.round(fraction * 100) + '%'; }
    function getVersion(done) {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', '/api/version');
        xhr.timeout = 5000;
        xhr.onload = function () {
            try { done(xhr.status === 200 ? JSON.parse(xhr.responseText) : null); } catch (e) { done(null); }
        };
        xhr.onerror = xhr.ontimeout = function () { done(null); };
        xhr.send();
    }
    function showVersion(v) {
        version = v;
        state.textContent = !v ? 'Cannot read the bridge\'s version.' :
            'Firmware ' + v.firmware + ' on ' + v.chip + ' · web app: ' +
            (v.app && v.app.installed ? 'installed (' + v.app.id.slice(0, 8) + ')' : 'not installed');
    }
    function upload(url, bytes, label, done) {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        xhr.timeout = 180000;
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        if (xhr.upload) { xhr.upload.onprogress = function (e) { if (e.lengthComputable) { progress(e.loaded / e.total); } }; }
        xhr.onload = function () {
            done(xhr.status === 200 ? null : new Error(label + ' refused: ' +
                ((xhr.responseText || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'HTTP ' + xhr.status)));
        };
        xhr.onerror = function () { done(new Error('The connection to the bridge broke during the ' + label.toLowerCase() + '.')); };
        xhr.ontimeout = function () { done(new Error('The bridge did not answer the ' + label.toLowerCase() + ' in time.')); };
        say('Uploading the ' + label.toLowerCase() + '...');
        progress(0);
        xhr.send(bytes);
    }
    function waitForRestart(started) {
        getVersion(function (v) {
            if (v && v.ok) {
                showVersion(v);
                say('Done. The bridge restarted with firmware ' + v.firmware + '.', 'ok');
                button.disabled = false;
            } else if (Date.now() - started > 120000) {
                say('The bridge restarts with the new firmware. Reconnect to its Wi-Fi if needed, then reload this page.', 'ok');
                button.disabled = false;
            } else { setTimeout(function () { waitForRestart(started); }, 3000); }
        });
    }
    function run(steps) {
        var step = steps.shift();
        if (!step) {
            say('Done. The web app is installed.', 'ok');
            button.disabled = false;
            getVersion(showVersion);
            return;
        }
        if (step.kind === 'app') {
            upload('/api/webapp?sha256=' + step.sha256, step.bytes, 'Web app', function (error) {
                if (error) { say(error.message + ' Nothing else was changed.', 'bad'); button.disabled = false; return; }
                run(steps);
            });
        } else {
            upload('/api/update', step.bytes, 'Firmware', function (error) {
                if (error) { say(error.message, 'bad'); button.disabled = false; return; }
                say('Firmware written. The bridge is restarting...');
                setTimeout(function () { waitForRestart(Date.now()); }, 5000);
            });
        }
    }
    button.onclick = function () {
        var file = $('update-file').files && $('update-file').files[0];
        if (!file) { say('Pick the release zip first.', 'bad'); return; }
        button.disabled = true;
        say('Reading ' + file.name + '...');
        var reader = new FileReader();
        reader.onerror = function () { say('Cannot read ' + file.name + '.', 'bad'); button.disabled = false; };
        reader.onload = function () {
            BridgeUpdate.parts(file.name, new Uint8Array(reader.result), function (error, found) {
                if (error) { say(error.message, 'bad'); button.disabled = false; return; }
                var problem = found.firmware ? BridgeUpdate.firmwareProblem(found.firmware, version && version.chip) : '';
                if (problem) { say(problem + ' Nothing was changed.', 'bad'); button.disabled = false; return; }
                var steps = BridgeUpdate.plan(found, version);
                if (!steps.length) { say('The web app in this file is already installed.', 'ok'); button.disabled = false; return; }
                run(steps);
            });
        };
        reader.readAsArrayBuffer(file);
    };
    getVersion(showVersion);
}());
