'use strict';

// Run after a firmware build. Uses the jsdom installed in webapp/ (npm ci there)
// without rebuilding the app.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {createRequire} = require('node:module');
const root = path.resolve(__dirname, '../..');
const source = process.env.WEBAPP_DIR || path.resolve(root, 'webapp');
const {JSDOM} = createRequire(path.join(source, 'package.json'))('jsdom');
const header = fs.readFileSync(path.join(root, 'src/Helpers/WebServer/gzipped_webpage_data.h'), 'utf8');
function asset(name) {
    const match = header.match(new RegExp('const uint8_t ' + name + '\\[\\] = \\{([\\s\\S]*?)\\};'));
    assert.ok(match, 'Missing generated asset ' + name);
    return Buffer.from(Array.from(match[1].matchAll(/0x([0-9A-F]{2})/g), item => parseInt(item[1], 16)));
}
// The firmware inflates the gzip bundle and sends the JSON text.
const bundle = zlib.gunzipSync(asset('websocket_app_bundle_gz')).toString('utf8');
const bundleId = require('node:crypto').createHash('sha256').update(bundle, 'ascii').digest('hex').slice(0, 32);
assert.ok(header.includes('inline const char websocket_app_bundle_id[] = "' + bundleId + '";'));
assert.equal(JSON.parse(bundle).content,
    fs.readFileSync(path.join(root, 'data/app.js'), 'utf8').replace(/^\uFEFF/, ''));
const originalBootloader = fs.readFileSync(path.join(root, 'data/bootloader.js'), 'utf8');
const bootloader = asset('bootloader_js_raw').toString('utf8');
assert.equal(bootloader, originalBootloader);

async function main() {
    for (const entry of ['/']) {
        const html = zlib.gunzipSync(asset('wsloader_html')).toString('utf8');
        const dom = new JSDOM(html, {url: 'http://192.168.100.1' + entry, runScripts: 'outside-only'});
        const w = dom.window;
        const requests = [];
        const timers = new Set();
        let interrupted = false;
        try {
            const setTimer = w.setTimeout.bind(w);
            w.setTimeout = (fn, delay) => setTimer(fn, fn.name === 'connect' ? 0 : delay);
            w.fetch = w.XMLHttpRequest = function () { throw new Error('Unexpected HTTP request'); };
            w.WebSocket = function (url) {
                const parsed = new URL(url);
                assert.equal(parsed.hostname, '192.168.100.1');
                assert.equal(parsed.pathname, '/');
                requests.push(parsed);
                const socket = this;
                socket.url = parsed.href;
                socket.readyState = 1;
                socket.close = function () { socket.readyState = 3; };
                socket.send = function () { throw new Error('Unexpected report upload'); };
                const timer = setTimeout(function () {
                    timers.delete(timer);
                    assert.equal(typeof socket.onmessage, 'function');
                    if (parsed.searchParams.has('resource')) {
                        assert.match(bundle, /^[\x00-\x7f]*$/);
                        const start = Number(parsed.searchParams.get('offset') || 0);
                        if (start > 0) { assert.equal(parsed.searchParams.get('bundleId'), bundleId); }
                        socket.onmessage({data: JSON.stringify({ok: true, id: 'app-bundle', type: 'js',
                            transfer: 'chunks-v1', totalBytes: bundle.length, bundleId, offset: start})});
                        for (let offset = start; offset < bundle.length; offset += 8192) {
                            if (!interrupted && offset === 16384) {
                                interrupted = true;
                                socket.readyState = 3;
                                socket.onclose({code: 1006, reason: ''});
                                return;
                            }
                            socket.onmessage({data: bundle.slice(offset, offset + 8192)});
                        }
                    } else {
                        socket.onmessage({data: bootloader});
                    }
                }, 0);
                timers.add(timer);
            };
            for (const script of w.document.querySelectorAll('script')) w.eval(script.textContent);
            await new Promise(resolve => setTimeout(resolve, 150));
            assert.equal(requests.length, 3);
            assert.equal(requests[1].search, '?resource=app-bundle&transfer=chunks-v1');
            assert.equal(requests[2].searchParams.get('offset'), '16384');
            assert.equal(w.NacBoot.endpoint, 'ws://192.168.100.1' + entry);
            assert.ok(w.document.querySelector('.nac-app'), 'App did not mount');
            assert.ok(w.document.body.textContent.includes('Dashboard'));
            await new Promise((resolve, reject) => w.NacBoot.reload(error => error ? reject(error) : resolve()));
            assert.equal(requests.length, 4);
            assert.equal(w.document.querySelectorAll('.nac-app').length, 1);
            w.NacBoot.dispose();
        } finally {
            for (const timer of timers) clearTimeout(timer);
            w.close();
        }
    }
    console.log('Generated HTML -> bootloader -> NAC app startup and reload passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
