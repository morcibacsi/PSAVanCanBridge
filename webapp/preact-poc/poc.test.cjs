'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');
const root = path.join(__dirname, '..');
const bootloader = fs.readFileSync(path.join(root, 'bootloader.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'resources.json'), 'utf8'));

function harness() {
    const dom = new JSDOM('<!doctype html><body></body>', {url: 'http://192.168.100.3/a/', runScripts: 'outside-only'});
    const w = dom.window;
    const env = {dom, w, sockets: [], requests: [], reports: [], timers: new Map(), intervals: new Map(), mode: 'success'};
    const nativeSetTimeout = w.setTimeout.bind(w);
    const nativeClearTimeout = w.clearTimeout.bind(w);
    const nativeSetInterval = w.setInterval.bind(w);
    const nativeClearInterval = w.clearInterval.bind(w);
    w.setTimeout = function (handler, delay) {
        const id = nativeSetTimeout(() => { env.timers.delete(id); handler(); }, delay);
        env.timers.set(id, {handler, delay});
        return id;
    };
    w.clearTimeout = function (id) { env.timers.delete(id); nativeClearTimeout(id); };
    w.setInterval = function (handler, delay) {
        const id = nativeSetInterval(handler, delay);
        env.intervals.set(id, handler);
        return id;
    };
    w.clearInterval = function (id) { env.intervals.delete(id); nativeClearInterval(id); };
    // Exercise the Preact fallback scheduler instead of relying on Promise/rAF.
    w.Promise = undefined;
    w.requestAnimationFrame = undefined;
    w.Map = undefined;
    w.Set = undefined;
    w.Symbol = undefined;
    w.fetch = function () { throw new Error('HTTP fetch is forbidden.'); };
    w.XMLHttpRequest = function () { throw new Error('XHR is forbidden.'); };
    w.WebSocket = function (url) {
        const socket = this;
        socket.url = url;
        socket.readyState = 0;
        env.sockets.push(socket);
        env.requests.push(url);
        nativeSetTimeout(() => {
            if (socket.readyState >= 2) { return; }
            socket.readyState = 1;
            if (url.endsWith('?report=1')) {
                if (env.mode === 'error') { if (socket.onerror) { socket.onerror(); } return; }
                if (env.mode === 'close') { if (socket.onclose) { socket.onclose(); } return; }
                if (socket.onopen) { socket.onopen(); }
                return;
            }
            const id = new URL(url).searchParams.get('resource');
            const entry = id && manifest[id];
            const response = id ? JSON.stringify(entry ? {ok: true, id, type: entry.type,
                content: fs.readFileSync(path.join(root, entry.file), 'utf8')} : {ok: false, id, error: 'Missing resource'}) : bootloader;
            if (socket.onmessage) { socket.onmessage({data: response}); }
        }, 0);
    };
    w.WebSocket.prototype.close = function () { this.readyState = 3; };
    w.WebSocket.prototype.send = function (text) {
        const socket = this;
        env.reports.push(JSON.parse(text));
        if (env.mode === 'timeout') { return; }
        nativeSetTimeout(() => {
            if (socket.readyState >= 2) { return; }
            const reply = env.mode === 'bad-ack' ? '{bad json' : JSON.stringify({ok: true, file: 'poc-test.txt'});
            if (socket.onmessage) { socket.onmessage({data: reply}); }
        }, 0);
    };
    env.start = function () { w.eval(bootloader); };
    env.text = function (id) {
        const element = w.document.querySelector('[data-testid="' + id + '"]');
        return element && element.textContent;
    };
    env.button = function (label) {
        return Array.from(w.document.querySelectorAll('button')).find(button => button.textContent === label);
    };
    env.click = function (label) {
        const button = env.button(label);
        assert(button && !button.disabled, 'Enabled button: ' + label);
        button.click();
    };
    env.close = function () {
        if (w.NacApp) { w.NacApp.dispose(); }
        dom.window.close();
    };
    return env;
}

async function waitFor(predicate, label) {
    for (let i = 0; i < 200; i += 1) {
        if (predicate()) { return; }
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('Timed out: ' + label);
}

async function openPoc(env) {
    env.start();
    await waitFor(() => env.button('Preact POC'), 'framework home');
    env.click('Preact POC');
    await waitFor(() => env.text('counter') === '0', 'compiled Preact mount');
}

test('compiled JSX works through the real bootloader with state, navigation, cleanup and reload', async () => {
    const env = harness();
    try {
        await openPoc(env);
        env.click('Add one'); env.click('Add one');
        await waitFor(() => env.text('counter') === '2', 'state update');
        const input = env.w.document.querySelector('input');
        input.value = 'Driver';
        input.dispatchEvent(new env.w.Event('input', {bubbles: true}));
        env.click('Open details');
        await waitFor(() => env.text('greeting') === 'Hello, Driver.', 'controlled input and parameters');
        await waitFor(() => env.intervals.size === 1, 'details effect');
        assert.match(env.w.document.body.textContent, /previous page: 2/);
        env.intervals.forEach(handler => handler());
        await waitFor(() => env.text('seconds') === 'Seconds on this page: 1', 'effect update');
        env.click('Back to counter');
        await waitFor(() => env.text('counter') === '2' && env.intervals.size === 0, 'Back and effect cleanup');
        env.click('Open details');
        await waitFor(() => env.text('seconds') === 'Seconds on this page: 0', 'fresh details instance');
        env.click('Save POC report on PC');
        await waitFor(() => env.text('report-status') === 'Saved on PC: poc-test.txt', 'WebSocket acknowledgement');
        assert.strictEqual(env.reports.length, 1);
        assert.strictEqual(env.reports[0].kind, 'bridge-inspection');
        assert.match(env.reports[0].text, /Name: Driver\nCounter: 2/);
        assert.strictEqual(env.requests.filter(url => url.endsWith('?resource=page-preact-poc')).length, 1);
        assert(env.requests.every(url => url.startsWith('ws://')));
        assert.strictEqual(env.w.document.querySelectorAll('script[src],link[href],img[src]').length, 0);
        env.click('Back');
        await waitFor(() => env.button('Preact POC') && env.intervals.size === 0, 'framework unmount');
        env.click('Preact POC');
        await waitFor(() => env.text('counter') === '0', 'fresh app instance');
        env.click('Open details');
        await waitFor(() => env.intervals.size === 1, 'details timer before reload');
        const previous = env.w.NacApp;
        env.click('Reload app');
        await waitFor(() => env.w.NacApp !== previous && env.button('Preact POC'), 'staged reload');
        assert.strictEqual(env.intervals.size, 0);
    } finally { env.close(); }
});

test('report errors, early close, malformed acknowledgement and timeout can be retried', async () => {
    for (const mode of ['error', 'close', 'bad-ack', 'timeout']) {
        const env = harness();
        try {
            await openPoc(env);
            env.click('Open details');
            await waitFor(() => env.button('Save POC report on PC'), 'details');
            env.mode = mode;
            env.click('Save POC report on PC');
            if (mode === 'timeout') {
                await waitFor(() => env.reports.length === 1, 'report sent');
                for (const [id, timer] of env.timers) {
                    if (timer.delay === 15000) { env.w.clearTimeout(id); timer.handler(); }
                }
            }
            await waitFor(() => env.button('Retry report'), mode + ' feedback');
            assert.notStrictEqual(env.text('report-status'), 'Saved on PC: poc-test.txt');
            env.mode = 'success'; env.click('Retry report');
            await waitFor(() => env.text('report-status') === 'Saved on PC: poc-test.txt', mode + ' recovery');
        } finally { env.close(); }
    }
});

test('leaving during a pending report closes sockets and cancels its timeout', async () => {
    const env = harness();
    try {
        await openPoc(env);
        env.click('Open details');
        await waitFor(() => env.button('Save POC report on PC'), 'details');
        env.mode = 'timeout'; env.click('Save POC report on PC');
        await waitFor(() => env.reports.length === 1, 'pending report');
        const reportSocket = env.sockets[env.sockets.length - 1];
        env.click('Back');
        await waitFor(() => env.button('Preact POC'), 'home');
        assert.strictEqual(reportSocket.readyState, 3);
        assert.strictEqual(reportSocket.onmessage, null);
        assert.strictEqual(env.intervals.size, 0);
        assert.strictEqual(Array.from(env.timers.values()).filter(timer => timer.delay === 15000).length, 0);
    } finally { env.close(); }
});
