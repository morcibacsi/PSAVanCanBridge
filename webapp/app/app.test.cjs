'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const loader = fs.readFileSync(path.join(__dirname, '../bootloader.js'), 'utf8');
const bundle = fs.readFileSync(path.join(__dirname, 'dist/app.js'), 'utf8');
// Allow Preact's timer-based rendering when Promise/rAF are unavailable.
const tick = () => new Promise(resolve => setTimeout(resolve, 60));

function browser() {
    const dom = new JSDOM('<body></body>', {url: 'http://192.168.100.3/a/', runScripts: 'outside-only'});
    const w = dom.window;
    const sockets = [];
    const reports = [];
    const timers = new Map();
    let timerId = 0;
    const state = {resource: 'success', report: 'success', source: bundle};
    // Preact must work without these modern runtime APIs or an HTTP fallback.
    ['Promise', 'Map', 'Set', 'Symbol', 'requestAnimationFrame'].forEach(name => { w[name] = undefined; });
    w.fetch = w.XMLHttpRequest = function () { throw new Error('HTTP requests are forbidden'); };
    const setTimer = w.setTimeout.bind(w);
    const clearTimer = w.clearTimeout.bind(w);
    w.setTimeout = (fn, delay) => {
        if (delay !== 15000) { return setTimer(fn, delay); }
        const id = ++timerId + 100000;
        timers.set(id, fn);
        return id;
    };
    w.clearTimeout = id => { if (!timers.delete(id)) { clearTimer(id); } };
    function deliver(socket, mode, content) {
        if (socket.readyState !== 1) { return; }
        if (mode === 'timeout') { return; }
        if (mode === 'error') { if (socket.onerror) { socket.onerror({}); } return; }
        if (mode === 'close') { socket.readyState = 3; if (socket.onclose) { socket.onclose({}); } return; }
        if (socket.onmessage) { socket.onmessage({data: mode === 'bad-json' ? '{' : content}); }
    }
    w.WebSocket = function (url) {
        this.url = url;
        this.readyState = 0;
        sockets.push(this);
        const socket = this;
        setTimeout(() => {
            if (socket.readyState !== 0) { return; }
            socket.readyState = 1;
            if (url.endsWith('?report=1')) {
                if (socket.onopen) { socket.onopen({}); }
            } else {
                assert.equal(url, 'ws://0xc0a86403/a?resource=app-bundle');
                deliver(socket, state.resource, JSON.stringify({ok: true, id: 'app-bundle', type: 'js', content: state.source}));
            }
        }, 0);
    };
    w.WebSocket.prototype.close = function () { this.readyState = 3; };
    w.WebSocket.prototype.send = function (text) {
        reports.push(JSON.parse(text));
        const socket = this;
        setTimeout(() => deliver(socket, state.report, JSON.stringify(state.report === 'bad-ack' ?
            {ok: false, error: 'Rejected'} : {ok: true, file: 'test-report.txt'})), 0);
    };
    function button(label) {
        const result = Array.from(w.document.querySelectorAll('button')).find(el => el.textContent === label);
        assert.ok(result, 'Missing button: ' + label);
        return result;
    }
    return {w, state, reports, sockets, timers, button,
        start: async () => { w.eval(loader); await tick(); },
        click: async label => { button(label).click(); await tick(); },
        text: id => w.document.querySelector('[data-testid="' + id + '"]').textContent,
        expire: async () => { Array.from(timers.values()).forEach(fn => fn()); await tick(); },
        close: () => { if (w.NacBoot) { w.NacBoot.dispose(); } dom.window.close(); }
    };
}

test('Home navigates to Preact pages and resets page state on returning', async () => {
    const b = browser();
    try {
        await b.start();
        assert.equal(b.w.NacApp, undefined);
        b.button('Reload app'); b.button('Diagnostics');
        await b.click('Diagnostics');
        assert.match(b.text('browser-details'), /WebSocket: function/);
        await b.click('Inspect');
        assert.match(b.text('report-status'), /Saved on PC: test-report.txt/);
        assert.equal(b.reports[0].kind, 'bridge-inspection');
        await b.click('Back to Home');
        await b.click('Diagnostics');
        assert.match(b.text('diagnostics-output'), /Choose a bridge/);
        assert.equal(b.timers.size, 0);
    } finally { b.close(); }
});

test('Diagnostics preserves getters, inspection, capabilities and wrapper export without HTTP', async () => {
    const b = browser();
    const calls = [];
    b.w.Device = {};
    ['GetCarBrand', 'GetHardwareRelease', 'GetSoftwareRelease'].forEach(name => {
        b.w.Device[name] = () => { calls.push(name); return name + '-value'; };
    });
    b.w.Navigation = {DangerousAction: function DangerousAction() { throw new Error('Must never run'); }};
    b.w.continentalGetPosition = function continentalGetPosition() { throw new Error('Must never run'); };
    try {
        await b.start(); await b.click('Diagnostics'); await b.click('Inspect');
        assert.equal(calls.length, 0);
        assert.match(b.text('diagnostics-output'), /GetCarBrand/);
        await b.click('Device info');
        assert.deepEqual(calls, ['GetCarBrand', 'GetHardwareRelease', 'GetSoftwareRelease']);
        assert.equal(b.reports.at(-1).kind, 'device-info');
        await b.click('Send bridges');
        assert.equal(calls.length, 6);
        assert.equal(b.reports.at(-1).kind, 'bridge-snapshot');
        assert.match(b.text('diagnostics-output'), /Navigation member names:\nDangerousAction/);
        await b.click('Capabilities');
        assert.equal(calls.length, 9);
        assert.match(b.text('diagnostics-output'), /Promise: undefined/);
        assert.match(b.text('diagnostics-output'), /arrow functions: parses/);
        await b.click('Export JS');
        assert.equal(calls.length, 9);
        const exported = b.reports.at(-1);
        assert.equal(exported.kind, 'javascript-files');
        assert.deepEqual(exported.files.map(file => file.name), ['navigation-wrappers.txt']);
        assert.match(exported.files[0].text, /DangerousAction/);
        assert.match(exported.files[0].text, /continentalGetPosition/);
        const select = b.w.document.querySelector('select');
        select.value = 'Navigation';
        select.dispatchEvent(new b.w.Event('change', {bubbles: true}));
        await tick();
        assert.equal(b.reports.at(-1).kind, 'bridge-inspection');
        assert.match(b.text('diagnostics-output'), /Navigation member names/);
    } finally { b.close(); }
});

test('Device info falls back to System and reports getter exceptions', async () => {
    const b = browser();
    b.w.System = {GetCarBrand: () => 'Brand', GetHardwareRelease: () => { throw new Error('Unavailable'); }};
    try {
        await b.start(); await b.click('Diagnostics'); await b.click('Device info');
        assert.match(b.text('diagnostics-output'), /System.GetCarBrand\(\): Brand/);
        assert.match(b.text('diagnostics-output'), /GetHardwareRelease: Unavailable/);
        assert.match(b.text('diagnostics-output'), /GetSoftwareRelease: not exposed/);
    } finally { b.close(); }
});

for (const mode of ['error', 'close', 'timeout', 'bad-json', 'bad-ack']) {
    test('Report ' + mode + ' permits retry of the same snapshot', async () => {
        const b = browser();
        let calls = 0;
        b.w.Device = {GetCarBrand: () => ++calls};
        try {
            await b.start(); await b.click('Diagnostics');
            b.state.report = mode;
            await b.click('Device info');
            if (mode === 'timeout') { await b.expire(); }
            assert.match(b.text('report-status'), /retry/i);
            assert.equal(calls, 1);
            b.state.report = 'success';
            await b.click('Retry report');
            assert.deepEqual(b.reports[0], b.reports[1]);
            assert.equal(calls, 1);
            assert.match(b.text('report-status'), /Saved on PC/);
            assert.equal(b.timers.size, 0);
        } finally { b.close(); }
    });
}

test('Leaving Diagnostics cancels a pending report and closes its socket', async () => {
    const b = browser();
    try {
        await b.start(); await b.click('Diagnostics'); b.state.report = 'timeout';
        await b.click('Inspect');
        assert.equal(b.button('Inspect').disabled, true);
        const socket = b.sockets.at(-1);
        await b.click('Back to Home');
        assert.equal(socket.readyState, 3);
        assert.equal(socket.onmessage, null);
        assert.equal(b.timers.size, 0);
        await b.click('Diagnostics'); await b.click('Inspect');
        assert.equal(b.timers.size, 1);
    } finally { b.close(); }
});

const failures = [
    ['error', bundle], ['close', bundle], ['timeout', bundle], ['bad-json', bundle],
    ['success', 'invalid javascript !'], ['success', 'var NacApplication = {};'],
    ['success', 'var NacApplication = {mount: function () { throw new Error("Mount failed"); }};'],
    ['success', 'var NacApplication = {mount: function () {}};']
];
failures.forEach(([mode, source], index) => {
    test('Reload failure ' + index + ' keeps current app usable and supports recovery', async () => {
        const b = browser();
        try {
            await b.start(); await b.click('Reload app');
            const root = b.w.document.body.firstChild;
            b.state.resource = mode; b.state.source = source;
            await b.click('Load latest app');
            if (mode === 'timeout') {
                assert.equal(b.button('Back to Home').disabled, true);
                await b.expire();
            }
            assert.equal(b.w.document.body.firstChild, root);
            assert.match(b.text('reload-status'), /Reload failed/);
            assert.equal(b.button('Back to Home').disabled, false);
            b.state.resource = 'success'; b.state.source = bundle;
            await b.click('Retry reload');
            assert.notEqual(b.w.document.body.firstChild, root);
            b.button('Diagnostics'); b.button('Reload app');
            assert.equal(b.timers.size, 0);
        } finally { b.close(); }
    });
});

test('Initial load failure displays Retry and recovers', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start(); await b.expire();
        assert.match(b.w.document.body.textContent, /App loading failed/);
        b.state.resource = 'success'; await b.click('Retry'); b.button('Diagnostics');
    } finally { b.close(); }
});

test('Loader rejects overlapping reloads and disposal cancels pending transfers', async () => {
    const b = browser();
    try {
        await b.start(); b.state.resource = 'timeout';
        b.w.NacBoot.reload();
        let error;
        b.w.NacBoot.reload(value => { error = value; });
        assert.match(error.message, /already in progress/);
        await tick();
        const socket = b.sockets.at(-1);
        b.w.NacBoot.dispose();
        assert.equal(socket.readyState, 3);
        assert.equal(b.timers.size, 0);
        assert.equal(b.w.document.querySelector('.nac-app'), null);
    } finally { b.close(); }
});
