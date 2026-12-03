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
// The demo bridge answers after a short delay, like a device would.
// Car status and Diagnostics are not on Home: they open from the Reload app page.
const RELOAD_TOOLS = ['Car status', 'Diagnostics'];
// Home tools are titled list items: match their title, other buttons by their text.
function buttonLabel(button) {
    const title = button.querySelector('.st-ititle');
    return title ? title.textContent : button.textContent || button.getAttribute('aria-label');
}
async function until(check, label) {
    for (let step = 0; step < 100; step += 1) {
        if (check()) { return; }
        await tick();
    }
    assert.fail('Timed out waiting for ' + label);
}

test('index.html opens the full PC preview with navigation and no network or native mocks', async () => {
    const htmlPath = path.join(__dirname, '../index.html');
    const dom = new JSDOM(fs.readFileSync(htmlPath, 'utf8'), {url: 'file:///' + htmlPath.replace(/\\/g, '/'),
        runScripts: 'outside-only'});
    const w = dom.window;
    let requests = 0;
    w.WebSocket = w.XMLHttpRequest = w.fetch = function () { requests += 1; throw new Error('Unexpected request'); };
    const label = buttonLabel;
    const find = name => Array.from(w.document.querySelectorAll('button')).find(e => label(e) === name);
    const click = async name => {
        if (!find(name) && RELOAD_TOOLS.indexOf(name) !== -1) { await click('Reload app'); }
        const button = find(name);
        assert.ok(button, 'Missing preview button: ' + name);
        button.click();
        await tick();
    };
    try {
        const scripts = Array.from(w.document.querySelectorAll('script'));
        assert.equal(scripts.length, 2);
        assert.equal(scripts[0].getAttribute('src'), 'app/dist/app.js');
        w.eval(fs.readFileSync(path.resolve(path.dirname(htmlPath), scripts[0].getAttribute('src')), 'utf8'));
        w.eval(scripts[1].textContent);
        await tick();
        assert.match(w.document.querySelector('.st-bar').textContent, /PC preview/);
        assert.equal(w.NacBoot, undefined);
        assert.equal(w.Car, undefined);
        await click('Setup');
        await until(() => w.document.querySelector('.st-row'), 'demo settings');
        assert.match(w.document.querySelector('[data-testid="setup-status"]').textContent, /Demo bridge/);
        w.document.querySelector('.st-back').click(); await tick();
        await click('Car status'); await click('Refresh status');
        assert.equal(w.document.querySelector('[data-testid="car-vin"]').textContent, 'Not exposed');
        await click('Back'); await click('Diagnostics'); await click('Inspect');
        assert.match(w.document.querySelector('[data-testid="diagnostics-output"]').textContent, /Device member names/);
        assert.match(w.document.querySelector('[data-testid="report-status"]').textContent, /Local preview/);
        assert.doesNotMatch(w.document.querySelector('[data-testid="report-status"]').textContent, /Saved on PC/);
        await click('Back'); // Back from Diagnostics returns to Reload app.
        assert.match(w.document.querySelector('.st-bar').textContent, /Reload local app/);
        assert.match(w.document.querySelector('.st-main').textContent, /Rebuild the bundle/);
        w.document.querySelector('.st-back').click(); await tick();
        assert.ok(w.document.querySelector('.hm'));
        assert.equal(requests, 0);
    } finally { w.close(); }
});

test('carstate.html mounts only Car status from the bundle without bootloader, mocks or sockets', async () => {
    const htmlPath = path.join(__dirname, '../carstate.html');
    const dom = new JSDOM(fs.readFileSync(htmlPath, 'utf8'), {url: 'file:///' + htmlPath.replace(/\\/g, '/'),
        runScripts: 'outside-only'});
    const w = dom.window;
    w.WebSocket = w.XMLHttpRequest = w.fetch = () => { throw new Error('Unexpected network request'); };
    try {
        const scripts = Array.from(w.document.querySelectorAll('script'));
        assert.equal(scripts.length, 2);
        assert.equal(scripts[0].getAttribute('src'), 'app/dist/app.js');
        w.eval(fs.readFileSync(path.resolve(path.dirname(htmlPath), scripts[0].getAttribute('src')), 'utf8'));
        w.eval(scripts[1].textContent);
        await tick();
        assert.ok(w.document.querySelector('[aria-label="Car status page"]'));
        assert.equal(w.document.querySelector('header'), null);
        assert.deepEqual(Array.from(w.document.querySelectorAll('button')).map(e => e.textContent), ['Refresh status']);
        assert.equal(w.NacBoot, undefined);
        assert.equal(w.Car, undefined);
        w.document.querySelector('button').click();
        await tick();
        assert.equal(w.document.querySelector('[data-testid="car-vin"]').textContent, 'Not exposed');
        assert.match(w.document.querySelector('[data-testid="status-updated"]').textContent, /Last read:/);
    } finally { w.close(); }
});

// ES module source under app/src, compiled for the CommonJS tests (no imports).
function loadSource(relative) {
    const filename = path.join(__dirname, relative);
    const code = require('@babel/core').transformSync(fs.readFileSync(filename, 'utf8'), {
        presets: [['@babel/preset-env', {targets: {ie: '9'}, modules: 'commonjs'}]], filename
    }).code;
    const module = {exports: {}};
    require('node:vm').runInNewContext(code, {exports: module.exports});
    return module.exports;
}
// Like loadSource, but with a require map for imports and host timers for modules that schedule.
function loadSourceWith(relative, deps) {
    const filename = path.join(__dirname, relative);
    const code = require('@babel/core').transformSync(fs.readFileSync(filename, 'utf8'), {
        presets: [['@babel/preset-env', {targets: {ie: '9'}, modules: 'commonjs'}]], filename
    }).code;
    const module = {exports: {}};
    require('node:vm').runInNewContext(code, {exports: module.exports, require: name => deps[name], setTimeout, clearTimeout});
    return module.exports;
}
const dashboardSample = loadSource('src/dashboard/sample.js');

// Fake firmware app API, answering like the ESP32 /a?api=1 handler.
function fakeFirmware() {
    const schema = JSON.parse(fs.readFileSync(path.join(__dirname, 'src/setup/schema.json'), 'utf8'));
    let config = JSON.parse(JSON.stringify(schema.sample));
    let offset = 0;
    const requests = [];
    const firmware = {requests, carstate: JSON.parse(JSON.stringify(dashboardSample.car)),
        multimedia: JSON.parse(fs.readFileSync(path.join(__dirname, '../data/api/multimedia.json'), 'utf8')),
        fuel: JSON.parse(JSON.stringify(dashboardSample.fuel)), handle, config: () => config,
        // NAC start-up URL jobs: each GET advances one step; `fail` ends the job with that error,
        // `refuse` rejects the start.
        nac: {steps: 2, fail: null, refuse: null, staIp: '192.168.1.50', job: null, wizard: null,
            current: {kind: 'factory', url: 'file:///usr/share/brw/local/index.html'}}};
    function clock() {
        const d = new Date(Date.now() + offset);
        return {year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(),
            minute: d.getMinutes(), second: d.getSeconds(), firmware_version: 'test', chip: 'ESP32-C6'};
    }
    return firmware;
    function handle(request) {
        requests.push(request);
        const data = request.data;
        // The NAC app service answers this itself, also while the bridge is offline (state
        // firmware.nacPage: {info, text}; info null: no page).
        if (request.method === 'GET' && request.path === 'nacpage.json' && firmware.nacPage) {
            return firmware.nacPage.info ? {ok: true, data: firmware.nacPage.info} : {ok: false, error: 'no NAC page'};
        }
        // As the NAC app service answers while it can't reach the bridge.
        if (firmware.offline) { return {ok: false, error: 'bridge-offline'}; }
        switch (request.method + ' ' + request.path) {
        case 'POST multimediaControl':
            if (firmware.mediaError) { return {ok: false, error: firmware.mediaError}; }
            return {ok: true, data: {accepted: true}};
        case 'GET multimedia':
            if (firmware.multimediaError) { return {ok: false, error: firmware.multimediaError}; }
            return {ok: true, data: JSON.parse(JSON.stringify(firmware.multimedia))};
        case 'GET config.json': return {ok: true, data: config};
        case 'POST config': config = JSON.parse(JSON.stringify(data)); return {ok: true, data: null};
        case 'GET time': return {ok: true, data: clock()};
        case 'POST time':
            offset = new Date(data.year, data.month - 1, data.day, data.hour, data.minute, data.second).getTime() - Date.now();
            return {ok: true, data: null};
        case 'GET reboot': return {ok: true, data: null};
        case 'GET getVin':
            // A synthetic VIN as if read from the radio; never a real vehicle identifier.
            config.VIN = 'VF3DEMVNX00000042'.split('').map(c => c.charCodeAt(0));
            return {ok: true, data: null};
        case 'GET carstate.json': return {ok: true, data: firmware.carstate};
        case 'GET fuel_tracker.json': return {ok: true, data: firmware.fuel};
        case 'POST nacUrl': {
            const nac = firmware.nac;
            if (data.action === 'wizardClear') { nac.wizard = null; return {ok: true, data: null}; }
            if (nac.refuse) { return {ok: false, error: nac.refuse}; }
            if (nac.job && nac.job.state === 'running') { return {ok: false, error: 'Another NAC job is running.'}; }
            if (config.DESTINATION_PROTOCOL !== 3) { return {ok: false, error: 'The destination protocol must be AEE2010.'}; }
            if (data.action === 'set' && data.mode !== undefined && data.mode !== 'direct' && data.mode !== 'loader') {
                return {ok: false, error: 'Unknown mode.'};
            }
            // The loader-wizard hint: set by step 1 (Connect, wizard: true), cleared by any other write.
            if (data.action === 'set') { nac.wizard = data.wizard ? {ip: data.ip} : null; }
            if (data.action === 'restore') { nac.wizard = null; }
            nac.job = {state: 'running', action: data.action, ip: data.ip,
                mode: data.mode === 'loader' ? 'loader' : 'direct', step: 0, steps: nac.steps};
            return {ok: true, data: null};
        }
        case 'GET nacUrl': {
            const nac = firmware.nac;
            const job = nac.job || {state: 'idle', action: null, step: 0, steps: 0};
            if (job.state === 'running' && ++job.step >= job.steps) {
                if (nac.fail) { job.state = 'failed'; job.error = nac.fail; }
                else {
                    job.state = 'done';
                    if (job.action === 'set') {
                        const host = '0x' + job.ip.split('.').map(n => ('0' + Number(n).toString(16)).slice(-2)).join('');
                        nac.current = job.mode === 'loader' ?
                            {kind: 'loader', ip: job.ip, url: "data:text/html,<body onload=H='" + host + "';eval(System.Settings.Value('L'))>"} :
                            {kind: 'bridge', ip: job.ip,
                                url: "data:text/html,<body onclick=new(WebSocket)('ws://" + host + "').onmessage=function(e){eval(e.data)}>"};
                    }
                    if (job.action === 'restore') { nac.current = {kind: 'factory', url: 'file:///usr/share/brw/local/index.html'}; }
                    job.result = job.action === 'restart' ? {restartRequested: true} : nac.current;
                }
            }
            // While running only the counter is given.
            const status = {state: job.state, action: job.action, step: job.step, steps: job.steps, apIp: '192.168.100.1'};
            if (job.error) { status.error = job.error; }
            if (job.state === 'done') { status.result = job.result; }
            if (nac.staIp) { status.staIp = nac.staIp; }
            if (nac.wizard) { status.wizard = nac.wizard; }
            return {ok: true, data: JSON.parse(JSON.stringify(status))};
        }
        case 'DELETE fuel_tracker.json': {
            const deleted = firmware.fuel !== null;
            firmware.fuel = null;
            return {ok: true, data: {deleted}};
        }
        default: return {ok: false, error: 'Unknown command.'};
        }
    }
}

// `page` is start-up page HTML whose inline handlers run (the NAC start-up URL's content).
function browser(endpoint = 'ws://0xc0a86403/a', page) {
    const dom = new JSDOM(page || '<body></body>', {url: 'http://192.168.100.3/a/', runScripts: page ? 'dangerously' : 'outside-only'});
    const w = dom.window;
    const sockets = [];
    const reports = [];
    const timers = new Map();
    const reconnectTimers = new Map();
    let timerId = 0;
    const state = {resource: 'success', report: 'success', source: bundle, firmware: fakeFirmware()};
    // Preact must work without these modern runtime APIs or an HTTP fallback.
    ['Promise', 'Map', 'Set', 'Symbol', 'requestAnimationFrame'].forEach(name => { w[name] = undefined; });
    w.fetch = w.XMLHttpRequest = function () { throw new Error('HTTP requests are forbidden'); };
    const setTimer = w.setTimeout.bind(w);
    const clearTimer = w.clearTimeout.bind(w);
    w.setTimeout = (fn, delay) => {
        if (fn.name === 'connect' && [1000, 2000, 4000, 8000].includes(delay)) {
            const id = ++timerId + 100000;
            reconnectTimers.set(id, {fn, delay});
            return id;
        }
        // 15 s (transfer and request timeouts) and 30 s (the NAC app service status) run on b.expire().
        if (delay !== 15000 && delay !== 30000) { return setTimer(fn, delay); }
        const id = ++timerId + 100000;
        timers.set(id, fn);
        return id;
    };
    w.clearTimeout = id => { if (!timers.delete(id) && !reconnectTimers.delete(id)) { clearTimer(id); } };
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
            if (state.ecu && /\/ws$/.test(url)) {
                // Fake bridge diagnostic socket: state.ecu(command) returns the reply text.
                socket.ecu = true;
                if (socket.onopen) { socket.onopen({}); }
            } else if (url.endsWith('?report=1')) {
                if (socket.onopen) { socket.onopen({}); }
            } else if (/\?nacpage=1(&|$)/.test(url)) {
                // The NAC app service's page transfer: chunks-v1 metadata, 8192-byte chunks, close.
                // nacPage.cut: the first transfer breaks off after that many bytes; nacPage.meta
                // replaces the metadata.
                const nac = state.firmware.nacPage;
                const resume = /&offset=(\d+)&bundleId=([0-9a-f]{32})$/.exec(url);
                const offset = resume ? Number(resume[1]) : 0;
                nac.urls = (nac.urls || []).concat(url);
                if (socket.onopen) { socket.onopen({}); }
                setTimeout(() => {
                    deliver(socket, 'success', JSON.stringify(nac.meta || {ok: true, id: 'nac-page', type: 'js',
                        transfer: 'chunks-v1', totalBytes: nac.text.length, offset, bundleId: nac.info.id}));
                    let sent = 0;
                    for (let at = offset; at < nac.text.length; at += 8192) {
                        if (nac.cut && nac.urls.length === 1 && sent >= nac.cut) { break; }
                        deliver(socket, 'success', nac.text.slice(at, at + 8192));
                        sent += Math.min(8192, nac.text.length - at);
                    }
                    deliver(socket, 'close');
                }, 0);
            } else if (url.endsWith('?status=1')) {
                state.statuses = (state.statuses || 0) + 1;
                if (socket.onopen) { socket.onopen({}); }
                const reply = state.refreshReply || {ok: true, result: 'app is up to date', copy: 'a1', served: 'a1'};
                setTimeout(() => deliver(socket, 'success', JSON.stringify({ok: true, copy: reply.copy, served: reply.served})), 0);
            } else if (url.endsWith('?refresh=1&wait=1')) {
                // The NAC app service: answers once its check of the bridge has run.
                state.refreshes = (state.refreshes || 0) + 1;
                if (socket.onopen) { socket.onopen({}); }
                setTimeout(() => deliver(socket, 'success', JSON.stringify(state.refreshReply ||
                    {ok: true, result: 'app is up to date', copy: 'a1', served: 'a1'})), 300);
            } else if (url.endsWith('?api=1')) {
                assert.equal(url, endpoint.replace(/[?#].*$/, '') + '?api=1');
                socket.api = true;
                if (socket.onopen) { socket.onopen({}); }
            } else if (url === endpoint && state.startup) {
                // Start-up socket: sends the bootloader, as the bridge does.
                deliver(socket, state.startup, loader);
            } else {
                assert.ok(url.startsWith(endpoint.replace(/[?#].*$/, '') + '?resource=app-bundle&transfer=chunks-v1'));
                deliver(socket, state.resource, JSON.stringify(state.bundleReply ||
                    {ok: true, id: 'app-bundle', type: 'js', content: state.source}));
            }
        }, 0);
    };
    w.WebSocket.prototype.close = function () { this.readyState = 3; };
    w.WebSocket.prototype.send = function (text) {
        if (this.api) {
            // One request, one reply, then the server closes the socket.
            const socket = this;
            const reply = state.firmware.handle(JSON.parse(text));
            setTimeout(() => {
                deliver(socket, 'success', JSON.stringify(reply));
                deliver(socket, 'close');
            }, 150); // Answer after a short delay, like the device.
            return;
        }
        if (this.ecu) {
            const socket = this;
            const reply = state.ecu(text);
            if (reply !== undefined) { setTimeout(() => deliver(socket, 'success', reply + '\r\n'), 0); }
            return;
        }
        reports.push(JSON.parse(text));
        const socket = this;
        setTimeout(() => deliver(socket, state.report, JSON.stringify(state.report === 'bad-ack' ?
            {ok: false, error: 'Rejected'} : {ok: true, file: 'test-report.txt'})), 0);
    };
    function button(label) {
        const result = Array.from(w.document.querySelectorAll('button')).find(el => buttonLabel(el) === label);
        assert.ok(result, 'Missing button: ' + label);
        return result;
    }
    async function reconnect() {
        const [id, item] = reconnectTimers.entries().next().value;
        reconnectTimers.delete(id); item.fn(); await tick();
    }
    return {w, state, reports, sockets, timers, reconnectTimers, reconnect, button,
        exhaust: async () => {
            for (let count = 0; count < 16 && (timers.size || reconnectTimers.size); count += 1) {
                if (reconnectTimers.size) { await reconnect(); }
                else { Array.from(timers.values()).forEach(fn => fn()); await tick(); }
            }
        },
        start: async () => {
            // Same direct-eval handler and receiver as the calibration URL.
            const onmessage = w.Function('e', 'eval(e.data);');
            onmessage.call({url: endpoint}, {data: loader});
            await tick();
        },
        click: async label => {
            const visible = Array.from(w.document.querySelectorAll('button')).some(el => buttonLabel(el) === label);
            if (!visible && RELOAD_TOOLS.indexOf(label) !== -1) { button('Reload app').click(); await tick(); }
            button(label).click(); await tick();
        },
        text: id => w.document.querySelector('[data-testid="' + id + '"]').textContent,
        expire: async () => { Array.from(timers.values()).forEach(fn => fn()); await tick(); },
        close: () => { if (w.NacBoot) { w.NacBoot.dispose(); } dom.window.close(); }
    };
}

test('NAC ambience themes the app from the Device getters and follows themeSet', async () => {
    const b = browser();
    const calls = [];
    let themeId = 2;
    const listeners = [];
    b.w.Device = {
        GetCarBrand() { calls.push('GetCarBrand'); return 0; },
        GetHMITheme() { calls.push('GetHMITheme'); return themeId; }
    };
    b.w.HMI = {Settings: {
        addEventListener(name, fn) { listeners.push([name, fn]); },
        removeEventListener(name, fn) { listeners.splice(listeners.findIndex(entry => entry[1] === fn), 1); }
    }};
    const root = () => b.w.document.querySelector('.nac-app');
    const style = () => root().querySelector('style').textContent;
    try {
        await b.start();
        // Peugeot ambience 2 (red): the blue accent family is gone from the stylesheet.
        assert.equal(root().getAttribute('data-theme'), 'ap-2');
        assert.match(style(), /#d31324/);
        assert.doesNotMatch(style(), /#2f7fc4|#4aa3f0/);
        assert.deepEqual(calls, ['GetCarBrand', 'GetHMITheme']);
        await until(() => listeners.length === 1, 'themeSet listener');
        assert.deepEqual(listeners.map(entry => entry[0]), ['themeSet']);
        // The driver picks another ambience: the app recolours without a reload.
        themeId = 9;
        listeners[0][1](); await tick();
        assert.equal(root().getAttribute('data-theme'), 'ap-9');
        assert.match(style(), /#8a7468/);
        // Replacing the app removes the old listener.
        await b.click('Reload app'); await b.click('Load latest app');
        await until(() => listeners.length === 1 && root() && root().getAttribute('data-theme') === 'ap-9', 'reloaded app');
    } finally { b.close(); }
});

test('Without the Device bridge the app keeps its default blue theme', async () => {
    const b = browser();
    try {
        await b.start();
        const root = b.w.document.querySelector('.nac-app');
        assert.equal(root.getAttribute('data-theme'), 'default');
        assert.match(root.querySelector('style').textContent, /#2f7fc4/);
    } finally { b.close(); }
});

test('Home navigates to Preact pages and resets page state on returning', async () => {
    const b = browser();
    try {
        await b.start();
        assert.equal(b.w.NacApp, undefined);
        assert.deepEqual(Array.from(b.w.document.querySelectorAll('.hm .hm-tile .st-ititle')).map(e => e.textContent),
            ['Dashboard', 'Multimedia', 'Setup', 'Telecoding']);
        assert.equal(b.w.document.querySelector('.hm .st-acts button').textContent, 'Reload app');
        assert.equal(b.w.document.querySelector('.app-header'), null);
        await b.click('Diagnostics');
        assert.match(b.text('browser-details'), /WebSocket: function/);
        await b.click('Inspect');
        assert.match(b.text('report-status'), /Saved on PC: test-report.txt/);
        assert.equal(b.reports[0].kind, 'bridge-inspection');
        // Diagnostics and Car status are listed on Reload app, and back returns there.
        await b.click('Back');
        assert.equal(b.w.document.querySelector('.st-title').textContent, 'Reload app');
        assert.deepEqual(Array.from(b.w.document.querySelectorAll('.st-item .st-ititle')).map(e => e.textContent),
            ['Car status', 'Diagnostics']);
        await b.click('Diagnostics');
        assert.match(b.text('diagnostics-output'), /Choose a bridge/);
        await b.click('Back'); await b.click('Car status');
        assert.ok(b.w.document.querySelector('[aria-label="Car status page"]'));
        await b.click('Back'); await b.click('Back');
        assert.ok(b.w.document.querySelector('.hm'));
        // nothing keeps running (Home's bridge check on return settles first)
        await until(() => b.timers.size === 0, 'no timers left');
    } finally { b.close(); }
});

for (const endpoint of ['ws://localhost:18765/custom/path/', 'wss://nac.example:9443/tools?startup=1']) {
    test('Startup socket selects the endpoint for bundle, reports and reload: ' + endpoint, async () => {
        const b = browser(endpoint);
        const base = endpoint.replace(/[?#].*$/, '');
        try {
            await b.start();
            assert.equal(b.w.NacBoot.endpoint, base);
            await b.click('Diagnostics'); await b.click('Inspect');
            assert.equal(b.sockets.at(-1).url, base + '?report=1');
            assert.match(b.text('report-status'), /Saved on PC/);
            await b.click('Back'); await b.click('Load latest app');
            assert.equal(b.sockets.at(-1).url, base + '?resource=app-bundle&transfer=chunks-v1');
            b.button('Dashboard');
        } finally { b.close(); }
    });
}

test('Bootloader reports missing startup context without connecting to a default host', () => {
    const b = browser();
    try {
        assert.throws(() => b.w.eval(loader), /startup WebSocket message handler/);
        assert.equal(b.sockets.length, 0);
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
        b.w.document.querySelector('[aria-label="Native bridge: Device"]').click(); await tick();
        await b.click('Navigation');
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

test('Telecoding imports local JSON, edits drafts, handles replacement and never contacts an ECU', async () => {
    const b = browser();
    const larger = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/demo-ecu.json'), 'utf8'));
    larger._comment = ' '.repeat(600000); // Regression: NAC definitions exceed the old 512 KiB picker limit.
    const source = JSON.stringify(larger);
    const q = selector => b.w.document.querySelector(selector);
    const item = name => Array.from(b.w.document.querySelectorAll('.st-item'))
        .find(e => e.querySelector('.st-ititle').firstChild.textContent === name);
    const press = async element => { assert.ok(element, 'Missing element'); element.click(); await tick(); };
    const back = () => press(q('.st-back'));
    const raw = () => q('#telecoding-raw').value;
    async function upload(text, name = 'demo.json') {
        const input = q('#telecoding-file');
        Object.defineProperty(input, 'files', {configurable: true, value: [new b.w.File([text], name, {type: 'application/json'})]});
        input.dispatchEvent(new b.w.Event('change', {bubbles: true})); await tick();
    }
    async function type(selector, value) {
        const node = q(selector); node.value = value;
        node.dispatchEvent(new b.w.Event('input', {bubbles: true})); await tick();
    }
    try {
        Object.defineProperty(b.w, 'innerWidth', {value: 800, configurable: true, writable: true});
        await b.start(); const sockets = b.sockets.length;
        await b.click('Telecoding');
        assert.match(b.text('telecoding-status'), /Local drafts only/);
        assert.equal(q('.st-title').textContent, 'ECU definition');
        assert.equal(q('.app-header'), null);
        await upload(source);
        assert.match(b.text('telecoding-status'), /zero-filled until read/);
        // Narrow: ECU definition plus one entry per definition tab.
        assert.deepEqual(Array.from(b.w.document.querySelectorAll('.st-item .st-ititle')).map(e => e.firstChild.textContent),
            ['ECU definition', 'Comfort', 'Identity']);
        await press(item('ECU definition'));
        assert.equal(b.button('Read').disabled, true);
        assert.equal(b.button('Write').disabled, true);
        await back(); await press(item('Comfort')); await press(q('[data-key="2100"]'));
        assert.equal(q('.st-title').textContent, 'Demonstration options');
        await press(q('#telecoding-field-0'));
        assert.equal(q('#telecoding-field-0').getAttribute('aria-checked'), 'true');
        assert.ok(q('[data-path="f0"]').className.indexOf('st-changed') !== -1);
        await b.click('Edit');
        assert.equal(raw(), '01 00 00 00 00 00 00 00');
        await type('#telecoding-raw', '80414243DEAD1180'); await b.click('Set local baseline');
        assert.equal(q('.st-title').textContent, 'Demonstration options');
        assert.equal(q('#telecoding-field-1').getAttribute('aria-checked'), 'true'); // Active-low: bit clear means on.
        await press(q('#telecoding-field-1'));
        await b.click('Edit');
        assert.equal(raw(), '82 41 42 43 DE AD 11 80');
        await type('#telecoding-raw', 'NOT HEX'); await b.click('Apply draft');
        assert.match(b.text('telecoding-status'), /hexadecimal byte pairs/);
        assert.match(q('[role="alert"]').textContent, /hexadecimal/);
        await back(); await b.click('Reset'); await b.click('Edit');
        assert.equal(raw(), '80 41 42 43 DE AD 11 80');
        await back();
        // Positioned choices and ASCII text edits keep neighbouring bits and bytes.
        await b.click('Mode C');
        await type('#telecoding-field-3', 'XY');
        await b.click('Edit');
        assert.equal(raw(), '88 58 59 00 DE AD 11 80');
        await back();
        await type('#telecoding-field-4', 'ABCDEF');
        assert.match(q('[data-path="f4"] .st-bad').textContent, /exactly 2 bytes/);
        assert.equal(b.button('1 edited').textContent, '1 edited');
        // Find jumps to a setting in another zone and group.
        await b.click('Find');
        await type('.tc-find', 'identifier');
        assert.match(b.text('telecoding-hits'), /1 match/);
        await press(q('[data-path="hit0"]'));
        assert.equal(q('.st-title').textContent, 'Object-style zone');
        assert.ok(q('.tc-hit'));
        await b.click('1 edited');
        assert.ok(q('[data-path="z2100"]'));
        await back(); await back(); await back();
        await press(item('ECU definition'));
        await upload('{bad');
        assert.match(b.text('telecoding-status'), /Definition not loaded/);
        await upload(source); await b.click('Keep current');
        assert.match(b.text('telecoding-status'), /Kept the current draft/);
        await upload(source); await b.click('Replace draft');
        assert.match(b.text('telecoding-status'), /zero-filled until read/);
        assert.equal(b.w.document.querySelectorAll('.st-chip').length, 1); // Find only: no edits after replacing.
        b.w.FileReader = undefined;
        await press(item('ECU definition'));
        assert.equal(q('#telecoding-file').disabled, true);
        // Leaving with edits asks first; reopening starts empty.
        b.w.FileReader = function () {};
        await back(); await press(item('Comfort')); await press(q('[data-key="2100"]'));
        await press(q('#telecoding-field-0'));
        await back(); await back(); await back();
        await b.click('Discard and leave');
        assert.equal(b.sockets.length, sockets); assert.equal(b.reports.length, 0);
        await b.click('Telecoding');
        assert.match(q('.st-main').textContent, /No definition loaded/);
    } finally { b.close(); }
});

test('Telecoding loads built-in definitions without a file picker', async () => {
    const builtin = JSON.parse(fs.readFileSync(path.join(__dirname, 'src/telecoding/builtinDefinitions.json'), 'utf8'));
    assert.ok(Array.isArray(builtin) && builtin.length > 0, 'Run build_telecoding_builtin.bat to generate built-in definitions.');
    const b = browser();
    const q = selector => b.w.document.querySelector(selector);
    try {
        b.w.FileReader = undefined; // As on the NAC: no file selection.
        await b.start(); const sockets = b.sockets.length;
        await b.click('Telecoding');
        assert.equal(q('#telecoding-file').disabled, true);
        assert.match(q('[data-path="@builtin0"]').textContent, new RegExp('Built-in: ' + builtin[0].name));
        await b.click('Load');
        assert.match(b.text('telecoding-status'), /zero-filled until read/);
        assert.match(q('.st-main').textContent, new RegExp(builtin[0].name));
        assert.equal(b.sockets.length, sockets);
    } finally { b.close(); }
});

test('Telecoding reads and writes zones through the bridge diagnostic socket', async () => {
    const b = browser();
    const q = selector => b.w.document.querySelector(selector);
    const item = name => Array.from(b.w.document.querySelectorAll('.st-item'))
        .find(e => e.querySelector('.st-ititle').firstChild.textContent === name);
    const press = async element => { assert.ok(element, 'Missing element'); element.click(); await tick(); };
    const sent = [];
    const ecu = {'2100': '8041424300000000', '2200': '4142'};
    b.state.ecu = command => {
        sent.push(command);
        if (command === '>700:708') { return 'OK'; }
        if (command === '1003') { return '5003'; }
        if (command === 'S' || command === '1001') { return 'OK'; }
        if (command === '2703') { return '670311223344'; }
        if (/^2704/.test(command)) { return '6704'; }
        if (/^22/.test(command)) { const id = command.slice(2); return ecu[id] ? '62' + id + ecu[id] : '7F2231'; }
        if (command === '2E2901FD000000010101') { return '6E2901'; }
        if (/^2E/.test(command)) { ecu[command.slice(2, 6)] = command.slice(6); return '6E' + command.slice(2, 6); }
        return '7F0011';
    };
    try {
        Object.defineProperty(b.w, 'innerWidth', {value: 800, configurable: true, writable: true});
        await b.start(); await b.click('Telecoding');
        const input = q('#telecoding-file');
        Object.defineProperty(input, 'files', {configurable: true, value: [new b.w.File([fs.readFileSync(path.join(__dirname,
            'fixtures/demo-ecu.json'), 'utf8')], 'demo.json', {type: 'application/json'})]});
        input.dispatchEvent(new b.w.Event('change', {bubbles: true})); await tick();
        await press(item('ECU definition'));
        assert.equal(b.button('Read').disabled, true);
        assert.equal(q('#telecoding-url').value, 'ws://0xc0a86403/ws');
        await b.click('Connect');
        await until(() => /Connected/.test(b.text('telecoding-status')), 'bridge connection');
        assert.equal(b.sockets.at(-1).url, 'ws://0xc0a86403/ws');
        assert.equal(b.button('Write').disabled, true);
        await b.click('Read');
        await until(() => /^Read 2 zones; 1 failed: 2300/.test(b.text('telecoding-status')), 'zone reads');
        assert.deepEqual(sent, ['>700:708', '1003', 'S', '222100', '222200', '222300', 'S', '1001']);
        // Read bytes become the baseline: the active-high bit of 0x80 is off.
        b.w.document.querySelector('.st-back').click(); await tick();
        await press(item('Comfort')); await press(q('[data-key="2100"]'));
        assert.match(q('.st-main').textContent, /read from the ECU/);
        assert.equal(q('#telecoding-field-0').getAttribute('aria-checked'), 'false');
        await press(q('#telecoding-field-0'));
        sent.length = 0;
        await b.click('Write');
        assert.match(q('.st-main').textContent, /unlocked with key "Demo placeholder"/);
        await b.click('Write to ECU');
        await until(() => /^Wrote 1 zone\. Traceability written\./.test(b.text('telecoding-status')), 'zone write');
        assert.deepEqual(sent.filter(command => !/^2704/.test(command)), ['>700:708', '1003', 'S', '2703', '222100',
            '2E21008141424300000000', '2E2901FD000000010101', 'S', '1001']);
        assert.equal(ecu['2100'], '8141424300000000');
        assert.equal(b.button('Write').disabled, true); // Written bytes are the new baseline.
        // A changed ECU is not overwritten.
        await press(q('#telecoding-field-0'));
        ecu['2100'] = '0041424300000000';
        await b.click('Write'); await b.click('Write to ECU');
        await until(() => /^Wrote 0 zones; 1 failed/.test(b.text('telecoding-status')), 'refused write');
        assert.equal(ecu['2100'], '0041424300000000');
        // The log shows commands but not the unlock response.
        b.w.document.querySelector('.st-back').click(); await tick();
        b.w.document.querySelector('.st-back').click(); await tick();
        await press(item('ECU definition')); await b.click('Show');
        assert.match(b.text('telecoding-log'), /> 2704 <unlock response>/);
        assert.match(b.text('telecoding-log'), /The ECU data changed since it was read/);
        // Leaving the page closes the bridge socket.
        const socket = b.sockets.at(-1);
        const leave = () => Array.from(b.w.document.querySelectorAll('button')).some(e => e.textContent === 'Discard and leave');
        for (let n = 0; n < 4 && !leave(); n += 1) { q('.st-back').click(); await tick(); }
        await b.click('Discard and leave');
        assert.equal(socket.readyState, 3);
        assert.equal(b.reports.length, 0);
    } finally { b.close(); }
});

test('Telecoding groups large definitions by tab and caps Find results', async () => {
    const b = browser();
    const zones = {};
    for (let index = 0; index < 120; index += 1) {
        zones[(0x2100 + index).toString(16).toUpperCase()] = {name: 'Telecoding_Fct_Z' + index, tab: ['a', 'b', 'c'][index % 3],
            params: [{name: 'Option ' + index, byte: 0, mask: '00000001', form_type: 'checkbox'},
                {name: 'Level ' + index, byte: 1, mask: '00001111', form_type: 'string', scale: 0.5, decimals: 1}]};
    }
    const definition = {name: 'Generated', protocol: 'uds', tx_id: '700', rx_id: '708', tabs: {a: 'Alpha', b: 'Beta', c: 'Gamma'}, zones};
    const q = selector => b.w.document.querySelector(selector);
    try {
        Object.defineProperty(b.w, 'innerWidth', {value: 1280, configurable: true, writable: true});
        await b.start(); await b.click('Telecoding');
        const input = q('#telecoding-file');
        Object.defineProperty(input, 'files', {configurable: true,
            value: [new b.w.File([JSON.stringify(definition)], 'big.json', {type: 'application/json'})]});
        input.dispatchEvent(new b.w.Event('change', {bubbles: true})); await tick();
        // Wide: sidebar of groups next to the selected view.
        assert.ok(q('.st-wide .st-side'));
        assert.equal(b.w.document.querySelectorAll('.st-side .st-item').length, 4);
        Array.from(b.w.document.querySelectorAll('.st-side .st-item')).find(e => /^Beta/.test(e.textContent)).click(); await tick();
        assert.equal(b.w.document.querySelectorAll('[aria-label="Zones"] .st-item').length, 40);
        assert.match(q('[data-key="2101"]').textContent, /Z1.*2 settings/);
        q('[data-key="2101"]').click(); await tick();
        assert.equal(q('#telecoding-field-1').value, '0.0');
        await b.click('+');
        assert.equal(q('#telecoding-field-1').value, '0.5');
        assert.equal(b.button('-').disabled, false);
        await b.click('Find');
        const find = q('.tc-find'); find.value = 'option'; find.dispatchEvent(new b.w.Event('input', {bubbles: true})); await tick();
        assert.match(b.text('telecoding-hits'), /120 matches · showing 40/);
        assert.equal(b.w.document.querySelectorAll('[data-path^="hit"]').length, 40);
    } finally { b.close(); }
});

test('Telecoding validates definitions and preserves masks, offsets, tails and local baselines', () => {
    const filename = path.join(__dirname, 'src/telecoding/model.js');
    const transformed = require('@babel/core').transformSync(fs.readFileSync(filename, 'utf8'), {
        presets: [['@babel/preset-env', {targets: {ie: '9'}, modules: 'commonjs'}]], filename
    }).code;
    const model = {exports: {}};
    require('node:vm').runInNewContext(transformed, {exports: model.exports});
    const m = model.exports;
    const source = fs.readFileSync(path.join(__dirname, 'fixtures/demo-ecu.json'), 'utf8');
    const definition = m.parseDefinition(source);
    assert.equal(definition.zones.length, 3);
    assert.equal(definition.zones[0].length, 8);
    assert.equal(definition.zones[1].length, 2);
    assert.equal(definition.zones[2].length, 2);
    const controls = definition.zones[0].controls;
    let draft = m.bytes('80414243DEAD1180');
    draft = m.editField(controls[1], draft, false);
    draft = m.editField(controls[0], draft, true);
    draft = m.editField(controls[2], draft, 8);
    draft = m.editField(controls[3], draft, 'X');
    draft = m.editField(controls[4], draft, 'CAFE');
    assert.equal(m.hex(draft), '8B580000CAFE1180');
    assert.equal(m.visibleFields(definition.zones[0], m.bytes('0000')).length, 3);
    assert.throws(() => m.editField(controls[3], draft, 'TOO LONG'));
    assert.throws(() => m.editField(controls[4], draft, 'GG'));
    for (const value of ['A', '', '0xAA', 'ZZ']) { assert.throws(() => m.bytes(value)); }
    const bad = JSON.parse(source); bad.zones['2100'].params[0].mask = '00000000';
    assert.throws(() => m.parseDefinition(JSON.stringify(bad)), /mask/i);
    assert.throws(() => m.parseDefinition(source.replace('"byte": 0', '"byte": -1')), /offset/);
    assert.throws(() => m.parseDefinition('{"__proto__": {}}'), /property/);
    const states = m.initialZones(definition);
    states[0].draft[0] = 255;
    assert.equal(states[0].baseline[0], 0);
    assert.equal(m.hex(states[1].draft), '0000');
    const nac = m.parseDefinition(JSON.stringify({name: 'NAC-style regression', protocol: 'uds', tx_id: '764', rx_id: '664',
        include_zone_object: './unloaded.json', enums: {SOURCE: [{name: 'None', value: '00'}, {name: 'Source', value: '03'}]},
        zones: {
            '010E': {form_type: 'multi', params: [
                {name: 'Enum', byte: 0, mask: '11111111', form_type: 'combobox', params_ref: 'SOURCE'},
                {name: 'Signed coordinate', byte: 1, mask: '1111111111111111', form_type: 'string', signed: true, zoneLength: 6},
                {name: 'Scaled threshold', byte: 3, mask: '1111111111111111', form_type: 'string', scale: 0.01, decimals: 2, min: 0, max: 655.35},
                {name: 'Packed number', byte: 5, mask: '00111110', form_type: 'string'}]},
            '0120': {form_type: 'multi', Colour_1: {name: 'Colour', byte: 0, mask: '111111111111111111111111', form_type: 'combobox',
                params: [{name: 'Red', value: 'FF0000'}, {name: 'Blue', value: '0000FF'}]}},
            '0110': {name: 'URL', byte: 0, byte_range: 5, padding_byte: '20', type: 'string_ascii', form_type: 'string'},
            F190: {name: 'VIN', byte: 0, type: 'string_ascii', form_type: 'string'}
        }}));
    assert.equal(nac.external, true);
    assert.equal(nac.zones.find(z => z.id === 'F190').length, 17);
    const group = nac.zones.find(z => z.id === '010E');
    let packed = m.bytes('80FFFF0000C1');
    assert.equal(m.fieldValue(group.controls[1], packed), '-1');
    packed = m.editField(group.controls[0], packed, 3);
    packed = m.editField(group.controls[1], packed, '-2');
    packed = m.editField(group.controls[2], packed, '12.34');
    packed = m.editField(group.controls[3], packed, '7');
    assert.equal(m.hex(packed), '03FFFE04D2CF');
    assert.equal(m.fieldValue(group.controls[2], packed), '12.34');
    assert.throws(() => m.editField(group.controls[1], packed, '-32769'));
    assert.throws(() => m.editField(group.controls[2], packed, '12.345'));
    const colour = nac.zones.find(z => z.id === '0120');
    assert.equal(colour.length, 3);
    assert.equal(m.hex(m.editField(colour.controls[0], m.bytes('000000AA'), 16711680)), 'FF0000AA');
    const ascii = nac.zones.find(z => z.id === '0110').controls[0];
    const padded = m.editField(ascii, m.bytes('0000000000AA'), 'X.');
    assert.equal(m.hex(padded), '582E202020AA');
    assert.equal(m.fieldValue(ascii, padded), 'X.');
});

test('Bridge dashboard reads the bridge, navigates every section, goes live and deletes fuel history', async () => {
    const b = browser();
    b.w.Car = b.w.Device = new Proxy({}, {get() { throw new Error('Unexpected native API'); }});
    const q = selector => b.w.document.querySelector(selector);
    const item = name => Array.from(b.w.document.querySelectorAll('.st-item'))
        .find(e => e.querySelector('.st-ititle').firstChild.textContent === name);
    const press = async element => { assert.ok(element, 'Missing element'); element.click(); await tick(); };
    const resize = async value => {
        Object.defineProperty(b.w, 'innerWidth', {value, configurable: true, writable: true});
        b.w.dispatchEvent(new b.w.Event('resize')); await tick();
    };
    const commands = () => b.state.firmware.requests.map(r => r.method + ' ' + r.path);
    try {
        await resize(800);
        await b.start();
        const sockets = b.sockets.length;
        await b.click('Dashboard');
        // Narrow: the section list with live summaries comes first; values arrive from the bridge.
        assert.equal(q('.st-title').textContent, 'Dashboard');
        assert.match(b.text('dashboard-status'), /Reading/);
        await until(() => /Read at/.test(b.text('dashboard-status')), 'dashboard read');
        assert.match(b.text('dashboard-status'), /Live every 2 s/); // Live is on by default.
        assert.doesNotMatch(b.text('dashboard-status'), /SAMPLE/);
        assert.deepEqual(commands(), ['GET carstate.json', 'GET fuel_tracker.json']);
        assert.equal(q('.app-header'), null);
        assert.equal(b.w.document.querySelectorAll('.st-item').length, 5);
        assert.match(item('Drive').textContent, /0 km\/h · P · Fuel 64 %/);
        assert.match(item('Car').textContent, /1 open · 2 lamps on/);
        assert.equal(item('Alerts').querySelector('.st-dot').textContent, '1');
        await press(item('Drive'));
        assert.equal(q('.st-title').textContent, 'Drive');
        assert.match(b.text('dashboard-Speed'), /0.*km\/h/);
        assert.match(b.text('dashboard-gearbox'), /^P$/);
        assert.match(b.text('dashboard-Rpm'), /800/);
        assert.match(b.text('dashboard-InstantConsumption'), /Unavailable/);
        assert.match(b.text('dashboard-ConsumptionForCMB'), /Unavailable/);
        assert.match(b.text('dashboard-cruise-function'), /Off/);
        assert.match(b.text('dashboard-maintenance'), /6000/);
        assert.match(b.text('dashboard-CoolantTemperature'), /88/);
        assert.equal(q('.db-hd'), null);
        await press(q('.st-back')); await press(item('Trips'));
        assert.match(b.text('dashboard-Trip1Consumption'), /6.5/);
        assert.match(b.text('dashboard-TotalRange'), /800/);
        await press(q('.st-back')); await press(item('Car'));
        assert.match(b.text('dashboard-front_left_door_open'), /Open/);
        assert.match(b.text('dashboard-parking-fl'), /Inactive/);
        assert.equal(b.w.document.querySelectorAll('.db-open').length, 1);
        assert.match(b.text('dashboard-light-low_beam_on'), /On/);
        assert.equal(b.w.document.querySelectorAll('.db-lamp').length, 9); // No warning lamp is on.
        assert.equal(b.w.document.querySelectorAll('.db-lamp.db-on').length, 2);
        assert.equal(q('[data-testid="dashboard-light-handbrake_signal"]'), null);
        assert.equal(b.w.document.querySelectorAll('.db-hl.on').length, 2);
        await press(q('.st-back')); await press(item('Alerts'));
        assert.match(b.text('dashboard-washer_low'), /Warning/);
        // Live reads the car state again every 2 s, and stops when switched off.
        await press(q('.st-back'));
        b.state.firmware.carstate = Object.assign({}, b.state.firmware.carstate, {Speed: 5000});
        await until(() => /50/.test(item('Drive').textContent), 'live read');
        assert.equal(q('[aria-label="Live update"]').getAttribute('aria-checked'), 'true');
        await press(q('[aria-label="Live update"]'));
        assert.equal(q('[aria-label="Live update"]').getAttribute('aria-checked'), 'false');
        assert.doesNotMatch(b.text('dashboard-status'), /Live every/);
        const reads = commands().filter(c => c === 'GET carstate.json').length;
        await new Promise(resolve => setTimeout(resolve, 2300));
        assert.equal(commands().filter(c => c === 'GET carstate.json').length, reads);
        // Fuel history: Delete asks first, sends one DELETE, then reads the (now empty) history.
        await press(item('Fuel tracker'));
        assert.match(b.text('dashboard-refill-change'), /20% to 90%/);
        await b.click('Delete');
        assert.equal(q('.st-title').textContent, 'Delete fuel history');
        await b.click('Cancel');
        assert.equal(q('.st-title').textContent, 'Fuel tracker');
        assert.equal(commands().indexOf('DELETE fuel_tracker.json'), -1);
        await b.click('Delete'); await b.click('Delete history');
        await until(() => /Fuel history deleted/.test(b.text('dashboard-status')), 'delete');
        await until(() => /Unavailable/.test(b.text('dashboard-refill-change')), 'empty history');
        assert.equal(commands().filter(c => c === 'DELETE fuel_tracker.json').length, 1);
        assert.equal(b.button('Delete').disabled, true);
        // Missing data stays Unavailable rather than zero or "no alerts"; errors are shown.
        await press(q('.st-back'));
        b.state.firmware.carstate = {};
        assert.ok(q('[aria-label="Refresh"] .st-i-refresh')); // The same icon Refresh as Multimedia.
        await b.click('Refresh');
        await until(() => /Read at/.test(b.text('dashboard-status')) &&
            /Unavailable/.test(item('Alerts').querySelector('.st-isum').textContent), 'empty car state');
        await press(item('Alerts'));
        assert.match(b.text('dashboard-alerts-unknown-0'), /Unavailable/);
        assert.equal(q('[data-testid="dashboard-no-alerts"]'), null);
        b.state.firmware.carstate = JSON.parse(JSON.stringify(dashboardSample.car));
        b.state.firmware.handle = request => ({ok: false, error: 'Car state is not available.'});
        await b.click('Refresh');
        await until(() => /not read: Car state is not available/.test(b.text('dashboard-status')), 'read error');
        b.state.firmware = fakeFirmware();
        await b.click('Refresh');
        await until(() => /Read at/.test(b.text('dashboard-status')), 'recovered read');
        // Wide: sidebar plus detail, keeping the selected section.
        await press(q('.st-back')); await press(item('Drive'));
        await resize(1280);
        assert.ok(q('.st-wide .st-side .st-nav'));
        assert.equal(q('.st-title').textContent, 'Drive');
        assert.ok(q('.db-hd .db-hero'));
        assert.match(b.text('dashboard-Speed'), /0/);
        await press(item('Car'));
        assert.equal(q('.st-item.on').textContent.indexOf('Car'), 0);
        // Every read used its own closed ?api=1 socket; nothing was uploaded.
        assert.ok(b.sockets.slice(sockets).every(socket => /\?api=1$/.test(socket.url) && socket.readyState === 3));
        assert.equal(b.reports.length, 0);
        // Back from the wide view returns Home; reopening resets the page.
        await press(q('.st-back'));
        await b.click('Dashboard');
        assert.equal(q('.st-title').textContent, 'Drive');
        await until(() => /Read at/.test(b.text('dashboard-status')), 'reopened read');
        assert.match(b.text('dashboard-status'), /Live every 2 s/); // Reopening turns Live on again.
        assert.match(b.text('dashboard-Speed'), /0/);
    } finally { b.close(); }
});

test('Dashboard decodes exact 64-bit decimal strings and distinguishes missing readings from zeros', () => {
    const filename = path.join(__dirname, 'src/dashboard/model.js');
    const transformed = require('@babel/core').transformSync(fs.readFileSync(filename, 'utf8'), {
        presets: [['@babel/preset-env', {targets: {ie: '9'}, modules: 'commonjs'}]], filename
    }).code;
    const model = {exports: {}};
    require('node:vm').runInNewContext(transformed, {exports: model.exports,
        require: () => JSON.parse(fs.readFileSync(path.join(__dirname, 'src/dashboard/metadata.json'), 'utf8'))});
    const m = model.exports;
    assert.equal(m.bits('18446744073709551615').join(''), '1'.repeat(64));
    for (const invalid of ['18446744073709551616', 'oops', '', null, -1, 9007199254740992]) { assert.equal(m.bits(invalid), null); }
    assert.equal(m.alerts({AlertHistory1: '0', AlertHistory2: '0', AlertHistory3: '9223372036854775808'})[0].label,
        'Right rear tyre under-inflated — reinitialise');
    assert.equal(m.lights({CarSignalLights: '8589934592'}).find(item => item.key === 'light-warning_active').value, 'On');
    const parking = m.parking(String((1n << 49n) + (2n << 24n)));
    assert.equal(parking.find(item => item.key === 'parking-fl').value, '2 / 3');
    assert.equal(parking.find(item => item.key === 'parking-rc').value, '4 / 4');
    assert.equal(m.parking('0')[0].value, 'Inactive');
    assert.equal(m.parking(null), null);
    assert.equal(m.reading(0, 65535), '0');
    for (const invalid of [undefined, null, '12', NaN, Infinity, 65535]) { assert.equal(m.reading(invalid, 65535), 'Unavailable'); }
    const state = m.dashboard({Ignition: 1, ExternalTemperature: 144, CoolantTemperature: 160, EngineOilTemperature: 255,
        Odometer: 123456, MaintenanceSignKm: 1, MaintenanceKilometers: 65535});
    const overview = state.sections[0].cards;
    assert.equal(state.sections.map(section => section.key).join(), 'drive,trips,car,alerts,fuel');
    assert.equal(overview.find(item => item.key === 'ExternalTemperature').value, '32');
    assert.equal(overview.find(item => item.key === 'CoolantTemperature').state, 'critical');
    assert.equal(overview.find(item => item.key === 'EngineOilTemperature').value, 'Unavailable');
    assert.equal(overview.find(item => item.key === 'Odometer').value, '12345.6');
    assert.equal(overview.find(item => item.key === 'maintenance').value, 'Unavailable');
    assert.equal(m.dashboard({}).sections[2].cards[0].value, 'Unavailable');
    const cruise = (status, selected) => m.dashboard({CruiseControlStatusOfSelectedFunction: status,
        CruiseControlSelectedFunction: selected}).sections[0].cards.find(item => item.key === 'cruise-status').value;
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, undefined].map(status => cruise(status, 1)), ['Standby', 'Active', 'Active',
        'Over set speed', 'Over set speed (pedal)', 'Reserved (5)', 'Not available', 'Fault', 'Unavailable', 'Unavailable']);
    assert.deepEqual([1, 2].map(status => cruise(status, 2)), ['Active', 'Limiting']); // Speed limiter.
    assert.equal(cruise(2, 3), 'Active'); // ACC.
    const selected = value => m.dashboard({CruiseControlSelectedFunction: value}).sections[0].cards
        .find(item => item.key === 'cruise-function').value;
    assert.deepEqual([0, 1, 2, 3, 4].map(selected), ['Off', 'Cruise control', 'Speed limiter', 'ACC', 'Unavailable']);
    const gear = data => m.dashboard(Object.assign({Ignition: 1, GearBoxSelection: 1}, data)).sections[0].cards
        .find(item => item.key === 'gearbox').value;
    assert.equal(gear({GearPositionCmb: 7}), 'Manual 3');
    assert.equal(gear({GearPositionCmb: 1}), 'Manual R');
    assert.equal(gear({GearPositionCmb: 11}), 'Manual');
    assert.equal(gear({GearPositionCmb: 15}), 'Manual');
    // The gear calculated for a manual gearbox is reported as an automatic gearbox in manual mode.
    assert.equal(gear({GearBoxSelection: 0, GearBoxMode: 4, GearPositionCmb: 7}), 'M3');
    assert.equal(gear({GearBoxSelection: 0, GearBoxMode: 4, GearPositionCmb: 1}), 'R');
    assert.equal(gear({GearBoxSelection: 0, GearBoxMode: 4, GearPositionCmb: 11}), '-');
    assert.equal(gear({GearBoxSelection: 0, GearPositionCmb: 7}), '3');
    assert.equal(gear({GearBoxSelection: 0, GearPositionCmb: 3, GearPositionInDriving: 3}), 'D3');
    assert.equal(gear({GearBoxSelection: 0, GearBoxMode: 2, GearPositionCmb: 3, GearPositionInDriving: 2}), 'D2 S');
    assert.equal(gear({GearBoxSelection: 0, GearBoxMode: 6, GearPositionCmb: 3, GearPositionInDriving: 3}), 'D3 *');
    assert.equal(gear({GearBoxSelection: 0, GearPositionCmb: 15}), 'Unavailable');
});
// Setup helpers. Width comes from the window in jsdom (elements have no layout).
function setup(b, width) {
    const doc = () => b.w.document;
    const all = selector => Array.from(doc().querySelectorAll(selector));
    const q = selector => doc().querySelector(selector);
    const resize = async value => {
        Object.defineProperty(b.w, 'innerWidth', {value, configurable: true, writable: true});
        b.w.dispatchEvent(new b.w.Event('resize')); await tick();
    };
    const h = {
        q, all, resize,
        title: () => q('.st-title').textContent,
        status: () => b.text('setup-status'),
        row: path => q('[data-path="' + path + '"]'),
        item: name => all('.st-item').find(e => e.querySelector('.st-ititle').firstChild.textContent === name),
        press: async element => { assert.ok(element, 'Missing element'); element.click(); await tick(); },
        buttonIn: (element, text) => Array.from(element.querySelectorAll('button')).find(e => e.textContent === text),
        type: async (element, value) => {
            element.value = value; element.dispatchEvent(new b.w.Event('input', {bubbles: true})); await tick();
        },
        start: async () => {
            await resize(width || 1024);
            await b.start(); await b.click('Setup');
            await until(() => q('.st-item') && !/Loading/.test(b.text('setup-status')), 'settings');
        },
        open: async name => {
            if (!h.item(name)) { await h.back(); }
            await h.press(h.item(name));
            assert.equal(h.title(), name);
        },
        back: () => h.press(q('.st-back')),
        choose: async (path, text) => h.press(h.buttonIn(h.row(path), text)),
        idle: () => until(() => !/\.\.\.$/.test(b.text('setup-status')), 'bridge reply')
    };
    return h;
}

test('Setup loads from the bridge, applies firmware visibility rules and saves through the bridge', async () => {
    const b = browser();
    const s = setup(b);
    try {
        await s.start();
        const sockets = b.sockets.length;
        // Wide screens show the section sidebar and open the first section.
        assert.ok(s.q('.st-side'));
        assert.equal(s.title(), 'Protocol');
        assert.doesNotMatch(s.status(), /Demo bridge/);
        assert.deepEqual(b.state.firmware.requests.slice(0, 2).map(r => r.method + ' ' + r.path), ['GET config.json', 'GET time']);
        assert.equal(s.item('AEE2010 display'), undefined);
        assert.equal(s.row('SOURCE_PROTOCOL').querySelector('[aria-pressed="true"]').textContent, 'AEE2001');
        await s.choose('DESTINATION_PROTOCOL', 'AEE2010');
        assert.ok(s.row('DESTINATION_PROTOCOL').classList.contains('st-changed'));
        assert.equal(s.q('.st-chip').textContent, '1 unsaved');
        assert.equal(s.item('Protocol').querySelector('.st-dot').textContent, '1');
        await s.open('Bridge behavior');
        assert.ok(s.row('GENERATE_POPUP_FOR_DOOR_STATUS'));
        assert.equal(s.row('SEND_AC_CHANGES_TO_DISPLAY'), null);
        // The whole row toggles a switch; the switch itself toggles exactly once.
        const toggle = () => s.row('ENABLE_REVERSE_CAMERA_ON_RTX').querySelector('[role="switch"]');
        assert.equal(toggle().getAttribute('aria-checked'), 'false');
        await s.press(s.row('ENABLE_REVERSE_CAMERA_ON_RTX'));
        assert.equal(toggle().getAttribute('aria-checked'), 'true');
        await s.press(toggle());
        assert.equal(toggle().getAttribute('aria-checked'), 'false');
        await s.open('AEE2010 display');
        // Long option lists open a picker with every option as a tap target.
        await s.press(s.row('AEE2010.LANGUAGE').querySelector('.st-pick'));
        assert.equal(s.title(), 'Language in the vehicle');
        assert.equal(s.all('.st-opt').length, 32);
        assert.equal(s.q('.st-opt.on').textContent, 'English');
        await s.press(s.all('.st-opt').find(e => e.textContent === 'Hungarian'));
        assert.equal(s.title(), 'AEE2010 display');
        assert.equal(s.row('AEE2010.LANGUAGE').querySelector('.st-pick').textContent, 'Hungarian');
        assert.equal(s.q('.st-chip').textContent, '2 unsaved');
        await s.press(s.buttonIn(s.q('.st-acts'), 'Save'));
        assert.match(s.status(), /Saving/);
        await s.idle();
        assert.match(s.status(), /Saved/);
        assert.equal(s.q('.st-chip'), null);
        assert.equal(s.q('.st-changed'), null);
        // Saved values come back from the bridge after a reload and after reopening Setup.
        await s.open('Device');
        await s.press(s.buttonIn(s.row('@reload'), 'Reload'));
        await s.idle();
        await s.back();
        await b.click('Setup');
        await until(() => s.q('.st-row'), 'settings');
        await s.open('AEE2010 display');
        assert.equal(s.row('AEE2010.LANGUAGE').querySelector('.st-pick').textContent, 'Hungarian');
        // Every Setup command used its own short-lived ?api=1 socket.
        assert.ok(b.sockets.length > sockets);
        assert.ok(b.sockets.slice(sockets).every(socket => /\?api=1$/.test(socket.url) && socket.readyState === 3));
        assert.ok(b.state.firmware.requests.some(r => r.method === 'POST' && r.path === 'config' && r.data.AEE2010));
        assert.equal(b.reports.length, 0);
    } finally { b.close(); }
});

test('Setup uses list-detail on narrow screens, a sidebar on wide ones, and guards unsaved changes', async () => {
    const b = browser();
    const s = setup(b, 800);
    try {
        await s.start();
        assert.equal(s.q('.st-side'), null);
        assert.equal(s.title(), 'Bridge setup');
        assert.ok(s.q('.st-nav.st-grid'));
        assert.match(s.item('Protocol').textContent, /AEE2001 → AEE2004/);
        await s.open('Protocol');
        await s.choose('PARKING_AID_TYPE', 'PSA VAN');
        await s.back();
        assert.equal(s.title(), 'Bridge setup');
        assert.equal(s.item('Protocol').querySelector('.st-dot').textContent, '1');
        await s.open('Parking distances');
        const threshold = s.row('AAS_REAR_DISTANCES.0');
        assert.equal(threshold.querySelector('input').value, '145');
        await s.press(threshold.querySelector('[aria-label="Increase Rear distances 1"]'));
        assert.equal(s.row('AAS_REAR_DISTANCES.0').querySelector('input').value, '146');
        // Widening keeps the draft and shows the sidebar; narrowing returns to the list.
        await s.resize(1280);
        assert.ok(s.q('.st-side'));
        assert.equal(s.title(), 'Parking distances');
        await s.resize(800);
        assert.equal(s.q('.st-side'), null);
        await s.back();
        assert.equal(s.q('.st-chip').textContent, '2 unsaved');
        await s.back();
        assert.equal(s.title(), 'Unsaved changes');
        await s.press(s.buttonIn(s.q('.st-main'), 'Keep editing'));
        assert.equal(s.title(), 'Bridge setup');
        await s.back();
        await s.press(s.buttonIn(s.q('.st-main'), 'Discard and leave'));
        b.button('Dashboard');
        await b.click('Setup');
        await until(() => s.item('Protocol'), 'settings');
        assert.equal(s.item('Parking distances'), undefined);
        assert.equal(s.q('.st-chip'), null);
    } finally { b.close(); }
});

test('Setup validates inline, reviews changes and restores backups without losing unknown settings', async () => {
    const b = browser();
    const s = setup(b);
    try {
        await s.start();
        await s.open('Vehicle');
        await s.type(s.row('VIN').querySelector('input'), 'short');
        assert.equal(s.row('VIN').querySelector('input').value, 'SHORT');
        assert.match(s.row('VIN').querySelector('.st-tip').textContent, /17 letters/);
        assert.equal(s.q('.st-chip').textContent, '1 to fix');
        const tank = () => s.row('FUEL_TANK_CAPACITY_IN_LITERS');
        await s.type(tank().querySelector('input'), '126');
        await s.press(tank().querySelector('[aria-label^="Increase"]'));
        assert.equal(tank().querySelector('input').value, '127');
        assert.equal(tank().querySelector('[aria-label^="Increase"]').disabled, true);
        await s.type(tank().querySelector('input'), '');
        assert.match(tank().querySelector('.st-tip').textContent, /needs a value/);
        // Saving with problems opens the review instead of contacting the bridge.
        await s.press(s.buttonIn(s.q('.st-acts'), 'Save'));
        assert.equal(s.title(), 'Review changes');
        assert.equal(s.all('.st-main .st-bad').length, 3);
        await s.press(s.row('issue0'));
        assert.equal(s.title(), 'Vehicle');
        await s.type(s.row('VIN').querySelector('input'), 'VF7BBBBBB00000002');
        await s.type(tank().querySelector('input'), '55');
        assert.equal(s.q('.st-chip').textContent, '2 unsaved');
        await s.press(s.q('.st-chip'));
        assert.match(s.row('VIN').textContent, /VF7AAAAAA00000001 → VF7BBBBBB00000002/);
        assert.match(s.row('FUEL_TANK_CAPACITY_IN_LITERS').textContent, /60 l → 55 l/);
        // Backup text keeps byte arrays compact and round-trips unknown settings.
        await s.open('Device');
        await s.press(s.buttonIn(s.row('@backup'), 'Open'));
        const text = () => s.q('textarea');
        assert.match(text().value, /"VIN": \[86, 70, 55, 66/);
        const backup = JSON.parse(text().value);
        backup.FUTURE_FLAG = true;
        backup.SUPPORTED_SOURCE_PROTOCOLS = [99];
        await s.type(text(), '{');
        await s.press(s.buttonIn(s.q('.st-main'), 'Apply'));
        assert.match(s.q('[role="alert"]').textContent, /Not applied/);
        await s.type(text(), JSON.stringify({...backup, SOURCE_PROTOCOL: 'wrong'}));
        await s.press(s.buttonIn(s.q('.st-main'), 'Apply'));
        assert.match(s.q('[role="alert"]').textContent, /Invalid type/);
        await s.type(text(), JSON.stringify(backup));
        await s.press(s.buttonIn(s.q('.st-main'), 'Apply'));
        assert.match(s.status(), /Backup applied/);
        await s.open('Other settings');
        assert.equal(s.row('FUTURE_FLAG').querySelector('[role="switch"]').getAttribute('aria-checked'), 'true');
        await s.open('Device');
        await s.press(s.buttonIn(s.row('@backup'), 'Open'));
        assert.deepEqual(JSON.parse(text().value).SUPPORTED_SOURCE_PROTOCOLS, [1, 2]);
        await s.open('Wi-Fi');
        assert.equal(s.row('STA_WIFI_PASSWORD').querySelector('input').type, 'password');
        // Discard asks first and returns to the review on cancel.
        await s.press(s.q('.st-chip'));
        await s.press(s.buttonIn(s.q('.st-main'), 'Discard changes'));
        await s.press(s.buttonIn(s.q('.st-main'), 'Cancel'));
        assert.equal(s.title(), 'Review changes');
        await s.press(s.buttonIn(s.q('.st-main'), 'Discard changes'));
        await s.press(s.buttonIn(s.q('.st-main'), 'Discard'));
        assert.equal(s.q('.st-chip'), null);
        assert.equal(s.item('Other settings'), undefined);
    } finally { b.close(); }
});

test('Setup clock, VIN and restart actions confirm first and use the bridge commands', async () => {
    const b = browser();
    const s = setup(b);
    try {
        await s.start();
        await s.open('Clock');
        assert.match(s.row('@rtc').querySelector('.st-val').textContent, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
        await s.press(s.buttonIn(s.row('@syncTime'), 'Sync now'));
        await s.idle();
        assert.match(s.status(), /Bridge clock set to/);
        await s.type(s.row('@manualTime').querySelector('input'), '2026-02-30 08:30');
        await s.press(s.buttonIn(s.row('@manualTime'), 'Set'));
        assert.match(s.status(), /YYYY-MM-DD/);
        await s.type(s.row('@manualTime').querySelector('input'), '2026-01-31 08:30');
        await s.press(s.buttonIn(s.row('@manualTime'), 'Set'));
        await s.idle();
        assert.match(s.status(), /2026-01-31 08:30:00/);
        await until(() => /^2026-01-31 08:3/.test(s.row('@rtc').querySelector('.st-val').textContent), 'new RTC time');
        // Reading the VIN saves pending changes first, like the firmware page.
        await s.open('Vehicle');
        await s.press(s.row('FUEL_TANK_CAPACITY_IN_LITERS').querySelector('[aria-label^="Increase"]'));
        await s.press(s.buttonIn(s.row('@readVin'), 'Read VIN'));
        assert.equal(s.title(), 'Read VIN');
        assert.match(s.q('.st-main .st-msg').textContent, /saved first/);
        await s.press(s.buttonIn(s.q('.st-main'), 'Cancel'));
        assert.equal(s.title(), 'Vehicle');
        await s.press(s.buttonIn(s.row('@readVin'), 'Read VIN'));
        await s.press(s.buttonIn(s.q('.st-main'), 'Read VIN'));
        await until(() => /VIN read/.test(s.status()), 'VIN read');
        assert.equal(s.row('VIN').querySelector('input').value, 'VF3DEMVNX00000042');
        assert.equal(s.row('FUEL_TANK_CAPACITY_IN_LITERS').querySelector('input').value, '61');
        assert.equal(s.q('.st-chip'), null);
        await s.open('Device');
        await s.press(s.buttonIn(s.row('@restart'), 'Restart'));
        await s.press(s.buttonIn(s.q('.st-main'), 'Restart'));
        await s.idle();
        assert.match(s.status(), /Restart requested/);
        // A phone or computer browser can open the update page.
        assert.equal(s.buttonIn(s.row('@update'), 'Update').disabled, false);
        assert.match(s.row('@update').textContent, /update page of the bridge: pick the release zip/);
    } finally { b.close(); }
});

test('Setup learns manual gear ratios from one car state read per tap', async () => {
    const b = browser();
    const s = setup(b);
    try {
        await s.start();
        await s.open('Manual gearbox');
        assert.equal(s.row('MANUAL_GEAR_RATIOS.0'), null);
        await s.press(s.row('ENABLE_MANUAL_GEARBOX_DISPLAY'));
        assert.equal(s.row('MANUAL_GEAR_RATIOS.1').querySelector('.st-lbl').textContent, 'Gear 2');
        const reads = () => b.state.firmware.requests.filter(r => r.method === 'GET' && r.path === 'carstate.json').length;
        const before = reads();
        await s.press(s.buttonIn(s.row('MANUAL_GEAR_RATIOS.1'), 'Learn'));
        await s.idle();
        assert.equal(reads(), before + 1);
        assert.match(s.status(), /Gear 2 learned: 14\.0 km\/h per 1000 rpm/);
        assert.equal(s.row('MANUAL_GEAR_RATIOS.1').querySelector('input').value, '140');
        assert.ok(s.row('MANUAL_GEAR_RATIOS.1').classList.contains('st-changed'));
        // Without a steady reading nothing changes and the page explains how to retry.
        b.state.firmware.carstate.ManualGearRatio = 0;
        await s.press(s.buttonIn(s.row('MANUAL_GEAR_RATIOS.2'), 'Learn'));
        await s.idle();
        assert.match(s.status(), /No steady reading\. Drive in gear 3/);
        assert.equal(s.row('MANUAL_GEAR_RATIOS.2').querySelector('input').value, '0');
        await s.press(s.buttonIn(s.q('.st-acts'), 'Save'));
        await s.idle();
        const saved = b.state.firmware.requests.filter(r => r.method === 'POST' && r.path === 'config').pop().data;
        assert.equal(saved.ENABLE_MANUAL_GEARBOX_DISPLAY, true);
        assert.deepEqual(saved.MANUAL_GEAR_RATIOS, [0, 140, 0, 0, 0, 0]);
    } finally { b.close(); }
});

test('Firmware update opens the bridge update page on the bridge host', async () => {
    const b = browser('ws://0xc0a86401/');
    const s = setup(b);
    const opened = [];
    b.w.open = (url, target) => { opened.push([url, target]); return {}; };
    try {
        await s.start();
        await s.open('Device');
        await s.press(s.buttonIn(s.row('@update'), 'Update'));
        assert.deepEqual(opened, [['http://192.168.100.1/update', '_blank']]);
        assert.equal(s.row('@update').querySelector('input[type="file"]'), null);
    } finally { b.close(); }
});

test('On the NAC the firmware update stays unavailable', async () => {
    const b = browser();
    const s = setup(b);
    b.w.Device = {};
    try {
        await s.start();
        await s.open('Device');
        assert.equal(s.buttonIn(s.row('@update'), 'Update').disabled, true);
        assert.match(s.row('@update').textContent, /The NAC cannot pick files\. On a phone or computer .* open http:\/\/.*\/update\./);
    } finally { b.close(); }
});

test('NAC start-up URL builder matches the firmware format and validates addresses', () => {
    const m = loadSource('src/setup/nacUrl.js');
    const url = m.startUrl('192.168.100.1');
    assert.equal(url, "data:text/html,<body onclick=new(WebSocket)('ws://0xc0a86401').onmessage=function(e){eval(e.data)}>");
    assert.equal(m.byteLength(url), 99);
    assert.ok(m.byteLength(url) <= m.URL_LIMIT);
    // Leading zeros keep every host at eight hex digits, so every URL is 99 bytes.
    assert.equal(m.hexHost('10.0.0.5'), '0x0a000005');
    assert.equal(m.byteLength(m.startUrl('10.0.0.5')), 99);
    assert.equal(m.hexHost('255.255.255.254'), '0xfffffffe');
    assert.equal(m.startUrl(' 192.168.1.50 '), m.startUrl('192.168.1.50'));
    ['', '192.168.1', '192.168.1.256', '192.168.01.5', '1.2.3.4.5', 'a.b.c.d', '0.1.2.3', '127.0.0.1', '224.0.0.1']
        .forEach(text => assert.notEqual(m.ipError(text), '', text));
    assert.equal(m.ipError('192.168.1.50'), '');
    assert.equal(m.startUrl('300.1.1.1'), null);
    assert.equal(m.FACTORY_URL, 'file:///usr/share/brw/local/index.html');
    // The loader bootstrap mirrors the firmware's BuildLoaderUrl byte for byte (76 bytes).
    const loader = m.loaderUrl('192.168.100.1');
    assert.equal(loader, "data:text/html,<body onload=H='0xc0a86401';eval(System.Settings.Value('L'))>");
    assert.equal(m.byteLength(loader), 76);
    assert.ok(m.byteLength(loader) <= m.URL_LIMIT);
    assert.equal(m.byteLength(m.loaderUrl('10.0.0.5')), 76);
    assert.equal(m.loaderUrl('300.1.1.1'), null);
});

test('NAC loader marker and settings store install, verify and remove the stored loader', () => {
    const loaderModule = loadSource('src/setup/loader.js');
    const store = loadSourceWith('src/setup/nacSettings.js', {'./loader': loaderModule});
    const {LOADER_TEXT, LOADER_VERSION, LOADER_KEY, loaderVersion} = loaderModule;
    // The version marker opens the loader text and round-trips.
    assert.equal(LOADER_KEY, 'L');
    assert.equal(loaderVersion(LOADER_TEXT), LOADER_VERSION);
    assert.equal(loaderVersion('/* NACL v0 */\n...'), 0);
    assert.equal(loaderVersion(''), null);
    assert.equal(loaderVersion('random text'), null);
    // The loader keeps the bootloader contract: a direct eval in a regular function(e) handler.
    assert.match(LOADER_TEXT, /ws\.onmessage = function \(e\) \{[\s\S]*?eval\(e\.data\);/);
    assert.doesNotMatch(LOADER_TEXT, /`/); // No backticks for Qt5 WebKit 5.5.

    // A fake System.Settings whose Save is debounced: a read before the settle sees the old value.
    function fakeSettings() {
        const kv = {};
        let flushed = {};
        return {
            SetValue(key, value) { kv[key] = String(value); },
            Remove(key) { delete kv[key]; },
            Value(key) { return Object.prototype.hasOwnProperty.call(flushed, key) ? flushed[key] : ''; },
            Save() { flushed = JSON.parse(JSON.stringify(kv)); },
            _peek: key => kv[key]
        };
    }
    const results = [];
    // Values created inside the VM context have a different Object prototype; normalise for deepEqual.
    const done = (error, info) => results.push(error ? {error: error.message} : JSON.parse(JSON.stringify(info)));

    // read: empty store is missing.
    const empty = fakeSettings();
    store.createLoaderStore(empty).read(done);
    assert.deepEqual(results.pop(), {status: 'missing', version: null, length: 0});

    // install: writes, saves, and after the settle verifies by reading back the exact text.
    const settings = fakeSettings();
    const api = store.createLoaderStore(settings, {settle: 5});
    api.install(done);
    assert.equal(results.length, 0, 'install waits for the save to settle');
    assert.equal(settings._peek(LOADER_KEY), LOADER_TEXT);
    return new Promise(resolve => setTimeout(resolve, 20)).then(() => {
        assert.deepEqual(results.pop(), {status: 'installed', version: LOADER_VERSION, length: LOADER_TEXT.length});
        // read now reports the installed current version.
        api.read(done);
        assert.equal(results.pop().status, 'installed');
        // An older stored version reads as outdated.
        settings.SetValue(LOADER_KEY, '/* NACL v0 */ old'); settings.Save();
        api.read(done);
        assert.equal(results.pop().status, 'outdated');
        // remove: deletes, saves, and after the settle confirms it is gone.
        api.remove(done);
        assert.equal(results.length, 0, 'remove waits for the save to settle');
        return new Promise(resolve => setTimeout(resolve, 20));
    }).then(() => {
        assert.deepEqual(results.pop(), {status: 'missing', version: null, length: 0});
    });
});

test('NAC loader retries failed, closed, silent and throwing attempts until the bootloader runs', () => {
    const {LOADER_TEXT} = loadSource('src/setup/loader.js');
    // Manual timers and fake sockets, so a 10 s silence is a step rather than a wait.
    let now = 0;
    let timers = [];
    const sockets = [];
    const style = {};
    const context = {
        H: '0xc0a86401',
        document: {documentElement: {style}, body: {style: {}, innerHTML: ''}},
        setTimeout(fn, ms) { const t = {fn, at: now + ms}; timers.push(t); return t; },
        clearTimeout(t) { timers = timers.filter(item => item !== t); },
        WebSocket: function (url) {
            this.url = url;
            this.closed = false;
            this.close = () => { this.closed = true; };
            sockets.push(this);
        },
        ran: []
    };
    const advance = ms => {
        const end = now + ms;
        for (;;) {
            const due = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
            if (!due) { break; }
            timers = timers.filter(t => t !== due);
            now = due.at;
            due.fn();
        }
        now = end;
    };
    const LOCAL = 'ws://127.0.0.1:18300';
    const BRIDGE = 'ws://0xc0a86401';
    require('node:vm').runInNewContext(LOADER_TEXT, context);
    assert.equal(sockets.length, 1);
    assert.equal(sockets[0].url, LOCAL, 'the local app service is tried first');
    assert.match(context.document.body.innerHTML, /<div id=s><i><\/i><i><\/i><i><\/i><\/div>/);

    // Nothing listens locally (a stock NAC): the bridge is tried at once, without a delay.
    // The error and the following close count once.
    sockets[0].onerror();
    assert.equal(sockets[0].onclose, null);
    assert.equal(sockets.length, 2);
    assert.equal(sockets[1].url, BRIDGE);

    // The bridge fails too: the round starts again with the local service 2 s later.
    sockets[1].onerror();
    advance(1999);
    assert.equal(sockets.length, 2);
    advance(1);
    assert.equal(sockets.length, 3);
    assert.equal(sockets[2].url, LOCAL);

    // A local service with no app copy closes without a message: on to the bridge.
    sockets[2].onclose();
    assert.equal(sockets.length, 4);
    assert.equal(sockets[3].url, BRIDGE);

    // A half-open bridge socket never fires anything: it is dropped after 10 s, 2 s later the
    // round starts again.
    sockets[3].onopen && sockets[3].onopen();
    advance(9999);
    assert.equal(sockets[3].closed, false);
    advance(1);
    assert.equal(sockets[3].closed, true);
    assert.equal(sockets[3].onmessage, null);
    advance(1999);
    assert.equal(sockets.length, 4);
    advance(1);
    assert.equal(sockets.length, 5);
    assert.equal(sockets[4].url, LOCAL);

    // A silent local service is given up after 2 s, and the bridge follows at once.
    advance(1999);
    assert.equal(sockets[4].closed, false);
    advance(1);
    assert.equal(sockets[4].closed, true);
    assert.equal(sockets.length, 6);
    assert.equal(sockets[5].url, BRIDGE);

    // A first message that throws is retried instead of leaving the dots up.
    sockets[5].onmessage({data: 'throw new Error("broken bootloader");'});
    assert.equal(sockets[5].closed, true);
    advance(2000);
    assert.equal(sockets.length, 7);
    assert.equal(sockets[6].url, LOCAL);

    // The bootloader runs with the socket as `this`, after which nothing retries.
    sockets[6].onmessage({data: 'ran.push(this.url);'});
    assert.deepEqual(Array.from(context.ran), [LOCAL]);
    sockets[6].onclose();
    advance(60000);
    assert.equal(sockets.length, 7);
    assert.equal(timers.length, 0);
});

test('NAC loader without a bridge host keeps trying the local service', () => {
    const {LOADER_TEXT} = loadSource('src/setup/loader.js');
    let timers = [];
    const sockets = [];
    const context = {
        document: {documentElement: {style: {}}, body: {style: {}, innerHTML: ''}},
        setTimeout(fn, ms) { const t = {fn, ms}; timers.push(t); return t; },
        clearTimeout(t) { timers = timers.filter(item => item !== t); },
        WebSocket: function (url) {
            if (url === 'ws://') { throw new SyntaxError('invalid url'); }
            this.url = url;
            this.close = () => {};
            sockets.push(this);
        }
    };
    require('node:vm').runInNewContext(LOADER_TEXT, context);
    sockets[0].onerror();
    // The bridge attempt throws (no H); the next round is scheduled instead of failing.
    assert.equal(sockets.length, 1);
    const next = timers.find(t => t.ms === 2000);
    assert.ok(next, 'a new round is scheduled');
    timers = timers.filter(t => t !== next);
    next.fn();
    assert.equal(sockets.length, 2);
    assert.equal(sockets[1].url, 'ws://127.0.0.1:18300');
});

test('NAC start-up page loads the bootloader on a tap, tries again on later taps and then leaves taps to the app', async () => {
    const m = loadSource('src/setup/nacUrl.js');
    const page = m.startUrl('192.168.100.1').slice('data:text/html,'.length);
    const b = browser('ws://0xc0a86401', page);
    try {
        await tick();
        assert.equal(b.sockets.length, 0, 'nothing connects before a tap');
        // Wi-Fi not up yet: the tap's socket fails and the page stays as it is.
        b.state.startup = 'error';
        b.w.document.body.click(); await tick();
        assert.equal(b.sockets.length, 1);
        assert.equal(b.w.NacBoot, undefined);
        b.state.startup = 'success';
        b.w.document.body.click(); await tick();
        assert.deepEqual(b.sockets.map(socket => socket.url),
            ['ws://0xc0a86401', 'ws://0xc0a86401', 'ws://0xc0a86401?resource=app-bundle&transfer=chunks-v1']);
        b.button('Dashboard');
        assert.equal(b.w.document.body.onclick, null);
        b.w.document.body.click(); await tick();
        assert.equal(b.sockets.length, 3, 'taps in the app open no start-up socket');
    } finally { b.close(); }
});

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function nacHelpers(b, s) {
    const requests = (method) => b.state.firmware.requests.filter(r => r.method === method && r.path === 'nacUrl');
    return {
        posts: () => requests('POST'),
        gets: () => requests('GET').length,
        view: () => s.q('.st-main'),
        finished: label => until(() => !s.q('[data-testid="nac-progress"]'), label),
        confirm: text => s.press(s.buttonIn(s.q('.st-main'), text))
    };
}

test('Setup NAC app section follows the saved settings, reads on open, writes, restores and restarts', async () => {
    const plain = browser();
    try {
        // Hidden unless the saved radio type is NAC.
        const p = setup(plain);
        await p.start();
        assert.equal(p.item('NAC app'), undefined);
    } finally { plain.close(); }
    const b = browser();
    const s = setup(b);
    const n = nacHelpers(b, s);
    try {
        b.state.firmware.config().RADIO_TYPE = 5;
        await s.start();
        // Shown with a saved NAC radio, but disabled without a saved AEE2010 destination; nothing is sent.
        assert.match(s.item('NAC app').textContent, /Needs the AEE2010/);
        assert.equal(s.all('.st-item').map(e => e.querySelector('.st-ititle').firstChild.textContent).slice(-2).join(), 'NAC app,Device');
        await s.choose('DESTINATION_PROTOCOL', 'AEE2010');
        await s.open('NAC app');
        assert.match(b.text('nac-reason'), /must be AEE2010/);
        assert.equal(s.buttonIn(n.view(), 'Write to NAC').disabled, true);
        assert.equal(s.buttonIn(n.view(), 'Restore factory page').disabled, true);
        assert.equal(s.buttonIn(s.row('nac.current'), 'Read').disabled, true);
        assert.equal(n.posts().length, 0);
        // Saving makes the section usable; it reads automatically once when opened.
        await s.press(s.buttonIn(s.q('.st-acts'), 'Save'));
        await s.idle();
        await s.open('Protocol');
        await s.open('NAC app');
        assert.equal(s.q('[data-testid="nac-reason"]'), null);
        // Effects run after paint (about 100 ms without requestAnimationFrame).
        await until(() => n.posts().length, 'automatic read');
        assert.deepEqual(n.posts().map(r => r.data), [{action: 'read'}]);
        assert.ok(s.q('[data-testid="nac-progress"]'));
        assert.equal(s.q('.st-back').disabled, true);
        await until(() => /Step 1 of 2/.test(b.text('nac-step')), 'first step');
        assert.match(s.status(), /Reading the NAC · step 1 of 2/);
        assert.match(s.item('NAC app').textContent, /step 1 of 2/);
        await n.finished('read');
        assert.equal(s.q('.st-back').disabled, false);
        assert.equal(b.text('nac-current'), 'Factory page');
        assert.match(s.row('nac.current').textContent, /file:\/\/\/usr\/share\/brw\/local\/index\.html/);
        // Reopening the section does not read again, and polling stopped with the job.
        await s.open('Device');
        await s.open('NAC app');
        const polled = n.gets();
        await pause(2300);
        assert.equal(n.gets(), polled);
        assert.equal(n.posts().length, 1);
        // Restart NAC is always available, not only after a write.
        assert.equal(s.buttonIn(n.view(), 'Restart NAC').disabled, false);
        // Address choice and preview.
        const segment = text => s.buttonIn(s.row('nac.address'), text);
        assert.equal(segment('Bridge Wi-Fi').getAttribute('aria-pressed'), 'true');
        assert.match(b.text('nac-preview'), /'ws:\/\/0xc0a86401'/);
        assert.equal(b.text('nac-bytes'), '99/100 bytes');
        await s.press(segment('Home network'));
        assert.match(s.row('nac.address').textContent, /192\.168\.1\.50.*fixed address in the router/);
        assert.match(b.text('nac-preview'), /0xc0a80132/);
        await s.press(segment('Custom'));
        const input = () => s.row('nac.custom').querySelector('input');
        await s.type(input(), '300.1.1.1');
        assert.ok(s.row('nac.custom').querySelector('.st-tip.st-bad'));
        assert.equal(b.text('nac-bytes'), '');
        assert.equal(s.buttonIn(n.view(), 'Write to NAC').disabled, true);
        await s.type(input(), '10.0.0.5');
        assert.equal(s.row('nac.custom').querySelector('.st-bad'), null);
        assert.match(b.text('nac-preview'), /0x0a000005/);
        assert.equal(b.text('nac-bytes'), '99/100 bytes');
        // Write confirms in the page first; Cancel sends nothing.
        await s.press(s.buttonIn(n.view(), 'Write to NAC'));
        assert.equal(s.title(), 'Write to NAC');
        assert.match(n.view().textContent, /10\.0\.0\.5 \(0x0a000005\).*ignition on/);
        await n.confirm('Cancel');
        assert.equal(s.title(), 'NAC app');
        assert.equal(n.posts().length, 1);
        await s.press(s.buttonIn(n.view(), 'Write to NAC'));
        await n.confirm('Write');
        assert.deepEqual(n.posts()[1].data, {action: 'set', ip: '10.0.0.5'});
        await n.finished('set');
        assert.equal(b.text('nac-current'), 'This bridge (10.0.0.5)');
        assert.match(b.text('nac-offer'), /Written and verified\. The NAC uses the new page after a restart/);
        assert.equal(s.buttonIn(n.view(), 'Later'), undefined);
        // Restore, then restart through its own confirmation.
        await s.press(s.buttonIn(n.view(), 'Restore factory page'));
        assert.match(n.view().textContent, /factory start-up page.*ignition on/);
        await n.confirm('Restore');
        assert.deepEqual(n.posts()[2].data, {action: 'restore'});
        await n.finished('restore');
        assert.equal(b.text('nac-current'), 'Factory page');
        await s.press(s.buttonIn(n.view(), 'Restart NAC'));
        assert.equal(s.title(), 'Restart NAC');
        assert.match(n.view().textContent, /turns off and restarts in about a minute.*closes/);
        await n.confirm('Restart NAC');
        assert.deepEqual(n.posts()[3].data, {action: 'restart'});
        await n.finished('restart');
        assert.match(b.text('nac-restarted'), /Restart requested/);
        // A failed job shows the firmware's error; a refused start is shown and not retried.
        b.state.firmware.nac.fail = 'The NAC did not answer.';
        await s.press(s.buttonIn(s.row('nac.current'), 'Read'));
        await n.finished('failed read');
        assert.equal(b.text('nac-error'), 'Reading the NAC failed: The NAC did not answer.');
        assert.equal(b.text('nac-current'), 'Unavailable');
        b.state.firmware.nac.refuse = 'A diagnostic client is connected.';
        const before = n.gets();
        await s.press(s.buttonIn(n.view(), 'Restore factory page'));
        await n.confirm('Restore');
        await n.finished('refusal');
        assert.equal(b.text('nac-error'), 'Restoring the factory page failed: A diagnostic client is connected.');
        await pause(1300);
        assert.equal(n.posts().length, 6);
        assert.equal(n.gets(), before);
        assert.equal(b.reports.length, 0);
    } finally { b.close(); }
});

test('Setup NAC app keeps back disabled during a job and stops polling when the app closes', async () => {
    const b = browser();
    const s = setup(b, 800);
    const n = nacHelpers(b, s);
    try {
        const config = b.state.firmware.config();
        config.RADIO_TYPE = 5;
        config.DESTINATION_PROTOCOL = 3;
        b.state.firmware.nac.steps = 50;
        await s.start();
        assert.match(s.item('NAC app').textContent, /Not read yet/);
        await s.open('NAC app');
        await until(() => n.gets() > 0, 'first poll');
        assert.equal(s.q('.st-back').disabled, true);
        assert.equal(s.title(), 'NAC app');
        b.w.NacBoot.dispose();
        const polled = n.gets();
        await pause(2300);
        assert.equal(n.gets(), polled);
    } finally { b.close(); }
});

test('Setup NAC app With loader guides install, activate and remove on the NAC', async () => {
    const b = browser();
    const s = setup(b);
    const n = nacHelpers(b, s);
    const kv = {};
    // The native System.Settings store, as on the NAC.
    b.w.System = {Settings: {
        SetValue(key, value) { kv[key] = String(value); },
        Remove(key) { delete kv[key]; },
        Value(key) { return Object.prototype.hasOwnProperty.call(kv, key) ? kv[key] : ''; },
        Save() {}
    }};
    const step = nth => s.q('[data-testid="nac-step-' + nth + '"]');
    try {
        const config = b.state.firmware.config();
        config.RADIO_TYPE = 5;
        config.DESTINATION_PROTOCOL = 3;
        await s.start();
        await s.open('NAC app');
        await until(() => n.posts().length, 'automatic read');
        await n.finished('read');
        // On the NAC the address is preselected from the connection the app was loaded from
        // (ws://0xc0a86403 -> 192.168.100.3), not the AP default.
        assert.equal(s.buttonIn(s.row('nac.address'), 'Custom').getAttribute('aria-pressed'), 'true');
        assert.equal(s.row('nac.custom').querySelector('input').value, '192.168.100.3');
        // Switch to With loader: the preview shows the 76-byte bootstrap, not the tap-to-load URL.
        await s.press(s.buttonIn(s.row('nac.mode'), 'With loader'));
        assert.match(b.text('nac-preview'), /onload=H='0xc0a86403';eval\(System\.Settings\.Value\('L'\)\)>/);
        assert.equal(b.text('nac-bytes'), '76/100 bytes');
        // On the NAC: step 1 is done, step 2 offers Install, step 3 waits for step 2.
        assert.match(step(1).textContent, /done/);
        assert.equal(s.buttonIn(step(2), 'Install loader').disabled, false);
        assert.equal(s.buttonIn(n.view(), 'Activate'), undefined);
        // Install -> confirm -> stored, saved, verified by reading it back.
        await s.press(s.buttonIn(step(2), 'Install loader'));
        assert.equal(s.title(), 'Install the loader');
        await n.confirm('Install');
        await until(() => /Installed \(v4\)/.test(b.text('nac-step-2-state')), 'installed loader');
        assert.match(kv.L, /^\/\* NACL v4 \*\//);
        // Activate -> writes the loader bootstrap with mode loader; the current URL becomes the loader.
        await s.press(s.buttonIn(step(3), 'Activate'));
        assert.equal(s.title(), 'Activate the loader');
        await n.confirm('Activate');
        await n.finished('set');
        assert.deepEqual(n.posts().at(-1).data, {action: 'set', ip: '192.168.100.3', mode: 'loader'});
        assert.match(b.text('nac-current'), /Loader · this bridge \(192\.168\.100\.3\)/);
        assert.match(step(3).textContent, /Loader active/);
        assert.match(step(3).textContent, /Verified after restart/);
        // Remove -> deletes the stored loader; step 2 returns to Install.
        await s.press(s.buttonIn(step(2), 'Remove'));
        assert.equal(s.title(), 'Remove the loader');
        await n.confirm('Remove');
        await until(() => s.buttonIn(step(2), 'Install loader'), 'removed loader');
        assert.equal(kv.L, undefined);
    } finally { b.close(); }
});

test('Setup NAC app With loader is gated off the NAC and offers Connect', async () => {
    const b = browser();
    const s = setup(b);
    const n = nacHelpers(b, s);
    const step = nth => s.q('[data-testid="nac-step-' + nth + '"]');
    try {
        const config = b.state.firmware.config();
        config.RADIO_TYPE = 5;
        config.DESTINATION_PROTOCOL = 3;
        await s.start();
        await s.open('NAC app');
        await until(() => n.posts().length, 'automatic read');
        await n.finished('read');
        await s.press(s.buttonIn(s.row('nac.mode'), 'With loader'));
        // Not on the NAC (no System bridge): step 1 offers Connect, step 2 is disabled with a reason.
        assert.equal(s.buttonIn(step(1), 'Connect').disabled, false);
        assert.match(step(2).textContent, /Open this page on the NAC/);
        assert.equal(s.buttonIn(step(2), 'Install loader').disabled, true);
        assert.equal(s.buttonIn(n.view(), 'Activate'), undefined);
        // Connect writes the Direct tap-to-load URL and flags the loader wizard so the NAC resumes.
        await s.press(s.buttonIn(step(1), 'Connect'));
        assert.equal(s.title(), 'Connect the NAC to the bridge');
        await n.confirm('Write');
        await n.finished('set');
        assert.deepEqual(n.posts().at(-1).data, {action: 'set', ip: '192.168.100.1', wizard: true});
        assert.match(b.text('nac-current'), /This bridge/);
        // The bridge now remembers the wizard for the NAC to resume.
        assert.deepEqual(b.state.firmware.nac.wizard, {ip: '192.168.100.1'});
    } finally { b.close(); }
});

test('On the NAC the app resumes the loader wizard from the bridge hint and completes it hands-off', async () => {
    const b = browser();
    const kv = {};
    b.w.System = {Settings: {
        SetValue(key, value) { kv[key] = String(value); },
        Remove(key) { delete kv[key]; },
        Value(key) { return Object.prototype.hasOwnProperty.call(kv, key) ? kv[key] : ''; },
        Save() {}
    }};
    const q = selector => b.w.document.querySelector(selector);
    try {
        const config = b.state.firmware.config();
        config.RADIO_TYPE = 5;
        config.DESTINATION_PROTOCOL = 3;
        // As if the PC did step 1: the bridge remembers the wizard and the step's address.
        b.state.firmware.nac.wizard = {ip: '192.168.100.3'};
        const posts = () => b.state.firmware.requests.filter(r => r.method === 'POST' && r.path === 'nacUrl');
        await b.start();
        // The app opens Setup on the NAC app section (With loader), not Home, and runs itself.
        await until(() => q('.st-title') && q('.st-title').textContent === 'NAC app', 'NAC app section opens');
        // It installs the loader into System.Settings without a tap.
        await until(() => Object.prototype.hasOwnProperty.call(kv, 'L'), 'loader installed');
        assert.match(kv.L, /^\/\* NACL v4 \*\//);
        // Then it activates it (set with mode loader) for the step-1 address.
        await until(() => posts().some(r => r.data && r.data.mode === 'loader'), 'loader activated');
        assert.deepEqual(posts().find(r => r.data && r.data.mode === 'loader').data,
            {action: 'set', ip: '192.168.100.3', mode: 'loader'});
        // The completion panel offers the final restart or Later; the hint is cleared.
        await until(() => q('[data-testid="nac-auto-done"]'), 'completion panel');
        assert.match(b.text('nac-auto-done'), /installed and active/);
        assert.equal(b.state.firmware.nac.wizard, null);
        // Later returns to Home.
        Array.from(q('.st-main').querySelectorAll('button')).find(e => e.textContent === 'Later').click();
        await until(() => q('.hm'), 'home after Later');
    } finally { b.close(); }
});

test('On the NAC an outdated stored loader is updated in place at start-up', async () => {
    const b = browser();
    const loaderModule = loadSource('src/setup/loader.js');
    const kv = {L: '/* NACL v1 */ previous loader body'};
    b.w.System = {Settings: {
        SetValue(key, value) { kv[key] = String(value); },
        Remove(key) { delete kv[key]; },
        Value(key) { return Object.prototype.hasOwnProperty.call(kv, key) ? kv[key] : ''; },
        Save() {}
    }};
    const q = selector => b.w.document.querySelector(selector);
    try {
        await b.start();
        // Without a tap, the app replaces the older loader with the current one and says so.
        await until(() => q('[data-testid="loader-updated"]'), 'loader update notice');
        assert.equal(kv.L, loaderModule.LOADER_TEXT);
        assert.match(b.text('loader-updated'), new RegExp('updated to v' + loaderModule.LOADER_VERSION));
        assert.ok(q('.hm'), 'stays on Home');
        // The notice is dismissible.
        Array.from(q('[data-testid="loader-updated"]').querySelectorAll('button')).find(e => e.textContent === 'Dismiss').click();
        await tick();
        assert.equal(q('[data-testid="loader-updated"]'), null);
    } finally { b.close(); }
});

const currentLoaderText = () => loadSource('src/setup/loader.js').LOADER_TEXT;
for (const label of ['current', 'foreign']) {
    test('On the NAC a ' + label + ' stored loader is left untouched at start-up', async () => {
        const b = browser();
        const kv = {L: label === 'current' ? currentLoaderText() : 'window.somethingElse=1'};
        let wroteL = false;
        b.w.System = {Settings: {
            SetValue(key, value) { if (key === 'L') { wroteL = true; } kv[key] = String(value); },
            Remove(key) { delete kv[key]; },
            Value(key) { return Object.prototype.hasOwnProperty.call(kv, key) ? kv[key] : ''; },
            Save() {}
        }};
        try {
            await b.start();
            await new Promise(resolve => setTimeout(resolve, 1800));
            assert.equal(wroteL, false, 'did not rewrite the stored loader');
            assert.equal(b.w.document.querySelector('[data-testid="loader-updated"]'), null);
        } finally { b.close(); }
    });
}

test('Setup model keeps firmware-owned values, hidden settings and option indexes', () => {
    const filename = path.join(__dirname, 'src/setup/model.js');
    const transformed = require('@babel/core').transformSync(fs.readFileSync(filename, 'utf8'), {
        presets: [['@babel/preset-env', {targets: {ie: '9'}, modules: 'commonjs'}]], filename
    }).code;
    const model = {exports: {}};
    const schema = JSON.parse(fs.readFileSync(path.join(__dirname, 'src/setup/schema.json'), 'utf8'));
    require('node:vm').runInNewContext(transformed, {exports: model.exports, require: name => {
        assert.equal(name, './schema.json');
        return schema;
    }});
    const m = model.exports;
    // Values created inside the VM context have different Array prototypes.
    const plain = value => JSON.parse(JSON.stringify(value));
    const base = m.initialConfig();
    const keys = config => m.sections(config).map(section => section.key);
    // Clock and Device always exist (device actions); protocol rules hide the rest.
    assert.deepEqual(plain(keys(base)), ['protocol', 'vehicle', 'behavior', 'manual-gearbox', 'clock', 'wifi', 'device']);
    // Gear ratios show once the manual gear display is on and must increase from 1st gear upwards.
    const gearFields = config => plain(m.sections(config).filter(section => section.key === 'manual-gearbox')[0].fields);
    assert.deepEqual(gearFields(base), ['ENABLE_MANUAL_GEARBOX_DISPLAY']);
    const manual = m.setValue(m.setValue(base, 'ENABLE_MANUAL_GEARBOX_DISPLAY', true), 'MANUAL_GEAR_RATIOS', [79, 140, 205, 0, 0, 0]);
    assert.deepEqual(gearFields(manual), ['ENABLE_MANUAL_GEARBOX_DISPLAY', 'MANUAL_GEAR_RATIOS']);
    assert.deepEqual(plain(m.validate(manual)), []);
    assert.equal(m.itemLabel('MANUAL_GEAR_RATIOS', 1), 'Gear 2');
    assert.equal(m.itemLabel('AAS_REAR_DISTANCES', 0), 'Threshold 1');
    assert.deepEqual(plain(m.validate(m.setValue(manual, 'MANUAL_GEAR_RATIOS.2', 120)).map(issue => issue.message)),
        ['Gear ratios must increase from 1st gear upwards.']);
    assert.deepEqual(plain(m.validate(m.setValue(manual, 'MANUAL_GEAR_RATIOS.5', 1000)).map(issue => issue.path)),
        ['MANUAL_GEAR_RATIOS']);
    assert.deepEqual(plain(m.sections(base).filter(section => section.key === 'clock')[0].fields),
        ['@rtc', '@syncTime', '@manualTime']);
    const nac = m.setValue(m.setValue(base, 'DESTINATION_PROTOCOL', 3), 'PARKING_AID_TYPE', 1);
    assert.deepEqual(plain(keys(nac)), ['protocol', 'vehicle', 'behavior', 'manual-gearbox', 'parking-distances', 'aee2010-display', 'clock', 'wifi', 'device']);
    assert.ok(m.sections(nac).filter(section => section.key === 'clock')[0].fields.indexOf('HAS_RTC') !== -1);
    const unknown = Object.assign(m.initialConfig(), {FUTURE_FLAG: true});
    assert.deepEqual(plain(keys(unknown).slice(-2)), ['additional', 'device']);
    assert.deepEqual(plain(m.options(base, 'AEE2010.DISTANCE_UNIT').map(o => [o.value, o.label])), [[0, 'km'], [1, 'miles']]);
    assert.deepEqual(plain(m.options(base, 'SOURCE_PROTOCOL').map(o => o.label)), ['AEE2001', 'AEE2004']);
    assert.equal(m.display(base, 'FUEL_TANK_CAPACITY_IN_LITERS'), '60 l');
    assert.equal(m.display(base, 'STA_WIFI_PASSWORD'), 'Not set');
    assert.equal(m.display(m.setValue(base, 'STA_WIFI_PASSWORD', 'secret'), 'STA_WIFI_PASSWORD'), '********');
    assert.deepEqual(plain(m.changes(base, m.setValue(base, 'AAS_REAR_DISTANCES.1', 99))), ['AAS_REAR_DISTANCES']);
    assert.deepEqual(plain(m.validate(base)), []);
    const broken = m.setValue(m.setValue(m.setValue(base, 'FUEL_TANK_CAPACITY_IN_LITERS', 128), 'AAS_REAR_DISTANCES.0', -1),
        'VIN', [65]);
    assert.deepEqual(plain(m.validate(broken).map(issue => issue.path).sort()),
        ['AAS_REAR_DISTANCES', 'FUEL_TANK_CAPACITY_IN_LITERS', 'VIN']);
    // Imports keep firmware capabilities and fill omitted read-only values.
    const text = JSON.stringify(Object.assign(m.initialConfig(), {SUPPORTED_SOURCE_PROTOCOLS: [9], DATETIME: undefined}));
    const parsed = m.parseDraft(text, base);
    assert.deepEqual(plain(parsed.SUPPORTED_SOURCE_PROTOCOLS), [1, 2]);
    assert.equal(parsed.DATETIME, base.DATETIME);
    assert.throws(() => m.parseDraft('{"__proto__": {"x": 1}}', base), /Unsupported setting name|Missing setting/);
    assert.throws(() => m.parseDraft('[]', base), /configuration object/);
});

test('Scroller rail reaches both ends and disappears when content fits', async () => {
    const b = browser();
    const s = setup(b, 800);
    try {
        await s.start();
        await s.open('Bridge behavior');
        const body = s.q('.st-main .sc-body');
        let height = 200;
        Object.defineProperty(body, 'clientHeight', {get: () => height});
        Object.defineProperty(body, 'scrollHeight', {get: () => Math.max(560, height)});
        await s.resize(800);
        const up = () => s.q('[aria-label="Scroll content up"]');
        const down = () => s.q('[aria-label="Scroll content down"]');
        assert.equal(up().disabled, true);
        for (let step = 0; step < 12 && !down().disabled; step += 1) { await s.press(down()); }
        assert.equal(down().disabled, true);
        assert.equal(body.scrollTop + body.clientHeight, body.scrollHeight);
        for (let step = 0; step < 12 && !up().disabled; step += 1) { await s.press(up()); }
        assert.equal(body.scrollTop, 0);
        // A new view starts at the top.
        await s.press(down());
        await s.back(); await s.open('Vehicle');
        assert.equal(s.q('.st-main .sc-body').scrollTop, 0);
        height = 800;
        await s.resize(800);
        assert.equal(s.q('.sc-rail'), null);
    } finally { b.close(); }
});

test('Car status reads only the selected APIs on refresh and keeps values on the device', async () => {
    const b = browser();
    const calls = [];
    const values = {GetFuelLevel: 0, GetBatteryLevel: 70, GetFuelAutonomy: 420,
        GetBatteryAutonomy: 55, GetMileage: 12345, GetVINCode: 'VF7AAAAAA00000001'};
    b.w.Car = {};
    Object.keys(values).forEach(method => {
        b.w.Car[method] = function () {
            assert.equal(this, b.w.Car);
            calls.push(method);
            return values[method];
        };
    });
    b.w.Car.GetSpeed = b.w.Car.LaunchGuidance = () => {
        throw new Error('Unrequested native call');
    };
    b.w.Device = {GetDistanceUnit: function () {
        assert.equal(this, b.w.Device);
        calls.push('GetDistanceUnit');
        return 'miles';
    }};
    try {
        await b.start(); await b.click('Car status');
        assert.equal(calls.length, 0);
        assert.equal(b.text('car-fuelLevel'), 'Not read yet');
        const socketCount = b.sockets.length;
        await b.click('Refresh status');
        assert.deepEqual(calls, Object.keys(values).concat('GetDistanceUnit'));
        assert.equal(b.text('car-fuelLevel'), '0 %');
        assert.equal(b.text('car-batteryLevel'), '70 %');
        assert.equal(b.text('car-fuelRange'), '420 km');
        assert.equal(b.text('car-batteryRange'), '55 km');
        assert.equal(b.text('car-mileage'), '12345 km');
        assert.equal(b.text('car-vin'), 'VF7AAAAAA00000001');
        assert.equal(b.text('car-distanceUnit'), 'miles');
        assert.match(b.text('status-updated'), /Last read:/);
        values.GetFuelLevel = 25;
        await b.click('Refresh status');
        assert.equal(b.text('car-fuelLevel'), '25 %');
        assert.equal(calls.length, 14);
        assert.equal(b.sockets.length, socketCount);
        assert.equal(b.reports.length, 0);
        await b.click('Back'); await b.click('Car status');
        assert.equal(b.text('car-fuelLevel'), 'Not read yet');
        assert.equal(calls.length, 14);
    } finally { b.close(); }
});

test('Multimedia on the NAC adds the DAB ensemble and tuner state from a current bridge tuner reading', async () => {
    const b = browser();
    const getters = (values) => {
        const result = {};
        Object.keys(values).forEach(method => { result[method] = function () { return values[method]; }; });
        return result;
    };
    b.w.Media = getters({GetMediaState: 2, GetTypeName: 11, GetTrackName: '', GetArtistName: '', GetAlbumName: '',
        GetFolderName: '', GetCurrentTrack: 0, GetTotalTracks: 0});
    b.w.Radio = getters({GetBand: 'DaB', GetFrequency: 12, GetPreset: 0, PSName: 'DEMO DAB', Text: '', RDS: false, TA: false, PTY: 0});
    const firmware = b.state.firmware;
    firmware.multimedia.source = 'tuner';
    Object.assign(firmware.multimedia.radio, {band: 'DAB', name: 'DEMO DAB', ensemble: 'Demo ensemble', tunerState: 'seeking',
        frequencyKhz: null});
    try {
        await b.start(); await b.click('Multimedia');
        await until(() => /Demo ensemble/.test(b.text('mm-now')), 'ensemble from the bridge');
        assert.match(b.text('mm-now'), /DaB.*Searching.*DEMO DAB.*Demo ensemble/);
        // Another bridge source: the native channel is shown instead, and no tuner tag.
        firmware.multimedia.source = 'usb';
        await until(() => /Channel 12/.test(b.text('mm-now')), 'native channel');
        assert.doesNotMatch(b.text('mm-now'), /Demo ensemble|Searching/);
        // A silent head unit: old bus data is not mixed in either.
        Object.assign(firmware.multimedia, {source: 'tuner', ageMs: 9000});
        await new Promise(resolve => setTimeout(resolve, 1300));
        assert.doesNotMatch(b.text('mm-now'), /Demo ensemble|Searching/);
        assert.match(b.text('mm-now'), /DEMO DAB.*Channel 12/);
    } finally { b.close(); }
});

test('Multimedia on the NAC reads only the documented Media and Radio getters and keeps values on the device', async () => {
    const b = browser();
    const calls = [];
    const media = {GetMediaState: 2, GetTypeName: 3, GetTrackName: ' Demo track ', GetArtistName: 'Demo artist',
        GetAlbumName: '', GetFolderName: 'Music', GetCurrentTrack: 3, GetTotalTracks: 12};
    const radio = {GetBand: 'FM', GetFrequency: 89850, GetPreset: 2, PSName: 'DEMO FM', Text: 'Demo radio text',
        RDS: true, TA: false, PTY: 10};
    function bridge(name, values) {
        const result = {};
        Object.keys(values).forEach(method => {
            result[method] = function () {
                assert.equal(this, result);
                calls.push(name + '.' + method);
                if (values[method] instanceof Error) { throw values[method]; }
                return values[method];
            };
        });
        return result;
    }
    b.w.Media = bridge('Media', media);
    b.w.Media.Audio = {configure() { throw new Error('Unrequested audio routing'); }};
    b.w.Radio = bridge('Radio', radio);
    const q = selector => b.w.document.querySelector(selector);
    try {
        await b.start();
        assert.equal(calls.length, 0); // Nothing is read while the app mounts.
        const sockets = b.sockets.length;
        await b.click('Multimedia');
        await until(() => calls.length === 16, 'first read'); // Effects run after paint.
        await tick();
        assert.match(b.text('mm-status'), /Read at .* · Live every 1 s · Active source: Media/);
        assert.match(b.text('mm-now'), /Bluetooth streaming.*Playing.*Demo track.*Demo artist.*Music.*Track 3 of 12/);
        assert.ok(q('.mm-play'));
        assert.ok(b.button('Play/pause')); // Mute pauses media, so the centre key follows the active source.
        assert.match(b.text('mm-now'), /Track 3 of 12/); // An empty album is omitted, not shown as a zero.
        await b.click('Radio');
        assert.match(b.text('mm-now'), /FM.*Preset 2.*RDS.*PTY 10.*89\.85 MHz.*DEMO FM.*Demo radio text/);
        assert.doesNotMatch(b.text('mm-now'), /TA/); // TA off is not tagged.
        assert.equal(calls.length, 16); // Switching the view does not read again.
        // The tuner as the active media source selects Radio; failures stay isolated.
        media.GetTypeName = 11; media.GetTrackName = new Error('Native failure'); media.GetCurrentTrack = -1;
        radio.GetBand = 'MW'; radio.GetFrequency = 1008; radio.PTY = false;
        b.w.Radio.GetPreset = undefined;
        b.w.document.querySelector('.st-back').click(); await tick(); await b.click('Multimedia');
        await until(() => calls.length === 31, 'second read'); await tick();
        assert.match(b.text('mm-status'), /Active source: Radio/);
        assert.match(b.text('mm-now'), /1008 kHz/);
        assert.ok(b.button('Mute'));
        assert.doesNotMatch(b.text('mm-now'), /Preset/); // A preset read that is not exposed stays hidden.
        await b.click('Media');
        assert.match(b.text('mm-now'), /No track information/); // A failed track name does not break the view.
        assert.doesNotMatch(b.text('mm-now'), /Track \d+ of/); // An invalid current track hides the progress line.
        // An invalid media player state shows the radio, even for a non-tuner media type;
        // the Media tab stays available.
        media.GetTypeName = 3; media.GetMediaState = 99;
        b.w.document.querySelector('.st-back').click(); await tick(); await b.click('Multimedia');
        await until(() => calls.length === 46, 'third read'); await tick();
        assert.match(b.text('mm-status'), /Active source: Radio/);
        assert.match(b.text('mm-now'), /1008 kHz/);
        await b.click('Media');
        assert.ok(q('.mm-stop')); // An invalid player state falls back to the stopped icon.
        assert.match(b.text('mm-now'), /Bluetooth streaming/);
        const before = calls.length;
        await b.click('Refresh');
        assert.equal(calls.length, before + 15);
        // Live is on by default: it re-reads while open, keeps the chosen tab, and stops when
        // switched off or when the page closes.
        assert.equal(q('[aria-label="Live update"]').getAttribute('aria-checked'), 'true');
        await new Promise(resolve => setTimeout(resolve, 3500));
        assert.ok(calls.length >= before + 30);
        assert.match(b.text('mm-now'), /Bluetooth streaming/);
        q('[aria-label="Live update"]').click(); await tick();
        assert.doesNotMatch(b.text('mm-status'), /Live every/);
        const paused = calls.length;
        await new Promise(resolve => setTimeout(resolve, 3200));
        assert.equal(calls.length, paused);
        q('[aria-label="Live update"]').click(); await tick();
        q('.st-back').click(); await tick();
        const closed = calls.length;
        await new Promise(resolve => setTimeout(resolve, 3200));
        assert.equal(calls.length, closed);
        assert.ok(calls.every(call => /^(Media\.(Get\w+)|Radio\.(GetBand|GetFrequency|GetPreset|PSName|Text|RDS|TA|PTY))$/.test(call)));
        // The only traffic is the bridge read for the call banner, volume and mute, plus Home's
        // bridge check each time Back returns there.
        assert.ok(b.state.firmware.requests.every(r => r.method === 'GET' && (r.path === 'multimedia' || r.path === 'nacUrl')));
        assert.ok(b.sockets.length > sockets);
        assert.equal(b.reports.length, 0);
    } finally { b.close(); }
});

test('Multimedia shows what the head unit reports over CAN and the call banner', async () => {
    const b = browser();
    const reads = () => b.state.firmware.requests.filter(r => r.method === 'GET' && r.path === 'multimedia').length;
    const firmware = () => b.state.firmware;
    const q = selector => b.w.document.querySelector(selector);
    try {
        await b.start();
        assert.equal(reads(), 0); // Nothing is read while the app mounts.
        await b.click('Multimedia');
        await until(() => /Demo track/.test(b.text('mm-now')), 'first bridge read');
        assert.match(b.text('mm-status'), /Read at .* · Live every 1 s · Active source: Media/);
        assert.match(b.text('mm-now'), /USB.*Volume 12.*Demo track.*Demo artist · Demo album.*1:05 \/ 3:42.*Track 3 of 12/);
        assert.equal(q('[data-testid="mm-call"]'), null);
        assert.match(b.text('mm-now'), /Demo operator.*Signal 60%.*Battery 80%/);
        firmware().multimedia.phone.connected = false;
        await until(() => !/Demo operator/.test(b.text('mm-now')), 'phone disconnected');
        assert.doesNotMatch(b.text('mm-now'), /Signal|Battery/);
        firmware().multimedia.phone.connected = true;
        // Bluetooth without track tags shows the phone's name, as the EMF does.
        Object.assign(firmware().multimedia.media, {title: '', artist: '', album: ''});
        firmware().multimedia.source = 'bluetooth';
        await until(() => /Bluetooth streaming.*Demo phone/.test(b.text('mm-now')), 'streaming device');
        assert.doesNotMatch(b.text('mm-now'), /No track information/);
        Object.assign(firmware().multimedia.media, {title: 'Demo track'});
        // Live polls once per second and follows a source change to the tuner.
        const first = reads();
        firmware().multimedia.source = 'tuner';
        await until(() => /DEMO FM/.test(b.text('mm-now')), 'tuner source');
        assert.ok(reads() > first);
        assert.match(b.text('mm-status'), /Active source: Radio/);
        assert.match(b.text('mm-now'), /FM1.*Preset 2.*RDS.*TA.*PTY 10.*89\.8 MHz.*DEMO FM/);
        assert.ok(b.button('Mute'));
        assert.ok(b.button('Mute').querySelector('.mm-i-snd')); // The radio plays: a speaker with waves.
        firmware().multimedia.mute = true;
        await until(() => q('[aria-label="Unmute"]'), 'muted key');
        assert.ok(b.button('Unmute').querySelector('.mm-i-mute'));
        assert.match(b.text('mm-now'), /Muted/);
        firmware().multimedia.mute = false;
        await until(() => q('[aria-label="Mute"]'), 'unmuted key');
        // RDS switched on without an RDS signal is crossed out, as on the radio.
        firmware().multimedia.radio.rdsAvailable = false;
        await until(() => q('.mm-tag.mm-x'), 'RDS not received');
        assert.equal(q('.mm-tag.mm-x').textContent, 'RDS');
        firmware().multimedia.radio.rdsAvailable = true;
        await until(() => !q('.mm-tag.mm-x'), 'RDS received');
        // DAB: the station is the large line, the ensemble under it, and no channel number.
        const fm = Object.assign({}, firmware().multimedia.radio);
        Object.assign(firmware().multimedia.radio, {band: 'DAB', name: 'DEMO DAB', ensemble: 'Demo ensemble',
            tunerState: 'noReception', frequencyKhz: null, frequencySteps: 1103});
        await until(() => /Demo ensemble/.test(b.text('mm-now')), 'DAB layout');
        assert.match(b.text('mm-now'), /DAB.*No reception.*DEMO DAB.*Demo ensemble/);
        assert.doesNotMatch(b.text('mm-now'), /Channel|1103|No frequency/);
        Object.assign(firmware().multimedia.radio, {name: '', ensemble: ''});
        await until(() => /No station/.test(b.text('mm-now')), 'DAB without a station');
        assert.match(b.text('mm-now'), /No station.*DAB radio/);
        firmware().multimedia.radio = fm;
        await until(() => /89\.8 MHz/.test(b.text('mm-now')), 'back to FM');
        assert.doesNotMatch(b.text('mm-now'), /No reception/);
        // A call reported by the hands-free kit shows above the now-playing card.
        Object.assign(firmware().multimedia.phone, {call: 'incoming', calls: 1, caller: 'Demo caller'});
        await until(() => q('[data-testid="mm-call"]'), 'call banner');
        assert.match(b.text('mm-call'), /Incoming call.*Demo caller/);
        Object.assign(firmware().multimedia.phone, {call: 'active', duration: 75});
        await until(() => /In call.*Demo caller.*1:15/.test(b.text('mm-call')), 'active call');
        firmware().multimedia.phone.call = 'none';
        await until(() => !q('[data-testid="mm-call"]'), 'call ended');
        // Stale and missing data, and bridge errors, are reported instead of shown as values.
        firmware().multimedia.ageMs = 9000;
        await until(() => /Head unit silent/.test(b.text('mm-status')), 'stale data');
        firmware().multimedia.ageMs = null;
        await until(() => /No multimedia data from the head unit yet/.test(b.text('mm-now')), 'no data');
        firmware().multimediaError = 'Multimedia data is not available.';
        q('.st-back').click(); await tick(); await b.click('Multimedia');
        await until(() => /Multimedia data is not available/.test(b.text('mm-now')), 'bridge error');
        // Switching Live off or leaving stops the polling.
        q('[aria-label="Live update"]').click(); await tick();
        const paused = reads();
        await new Promise(resolve => setTimeout(resolve, 1500));
        assert.equal(reads(), paused);
        q('.st-back').click(); await tick();
        const closed = reads();
        await new Promise(resolve => setTimeout(resolve, 1500));
        assert.equal(reads(), closed);
        assert.equal(b.reports.length, 0);
    } finally { b.close(); }
});

test('Multimedia scrolls a track name that is wider than the card and stops when it fits', async () => {
    const b = browser();
    // jsdom has no layout: text is 10 px per character and the card fits 300 px.
    const proto = b.w.HTMLElement.prototype;
    let cardWidth = 300;
    Object.defineProperty(proto, 'offsetWidth', {configurable: true, get() { return this.textContent.length * 10; }});
    Object.defineProperty(proto, 'clientWidth', {configurable: true,
        get() { return /mm-tk/.test(this.className) ? cardWidth : 0; }});
    const q = selector => b.w.document.querySelector(selector);
    try {
        await b.start(); await b.click('Multimedia');
        await until(() => /Demo track/.test(b.text('mm-now')), 'first bridge read');
        assert.equal(q('.mm-tk-on'), null); // "Demo track" fits.
        assert.equal(b.w.document.querySelectorAll('.mm-tk-c').length, 1);
        const title = 'A very long demo track name that does not fit';
        b.state.firmware.multimedia.media.title = title;
        await until(() => q('.mm-tk-on'), 'ticker start');
        const copies = b.w.document.querySelectorAll('.mm-tk-c');
        assert.equal(copies.length, 2);
        assert.equal(copies[1].getAttribute('aria-hidden'), 'true'); // Read once by assistive tools.
        assert.equal(q('.mm-tk').getAttribute('title'), title);
        // (450 px text + 48 px gap) / 40 px/s, plus the 20% hold at the start. jsdom keeps only the
        // unprefixed property; WebKit reads the -webkit- one.
        assert.match(q('.mm-tk-on').getAttribute('style'), /animation-duration: ?15\.6s/);
        // A wider screen that fits the name stops the ticker on resize.
        cardWidth = 1000;
        b.w.dispatchEvent(new b.w.Event('resize'));
        await until(() => !q('.mm-tk-on'), 'ticker stop');
        assert.equal(b.w.document.querySelectorAll('.mm-tk-c').length, 1);
    } finally { b.close(); }
});

test('Multimedia media tile toggles playback only while a media source is active', async () => {
    const b = browser();
    const firmware = b.state.firmware;
    Object.assign(firmware.multimedia, {source: 'bluetooth'});
    firmware.multimedia.media.state = 'playing';
    const q = selector => b.w.document.querySelector(selector);
    const commands = () => firmware.requests.filter(r => r.path === 'multimediaControl');
    try {
        await b.start(); await b.click('Multimedia');
        await until(() => q('[aria-label="Pause"]'), 'pause tile');
        assert.ok(q('.mm-art-btn .mm-play'));
        q('[aria-label="Pause"]').click();
        await until(() => /accepted/.test(b.text('mm-status')), 'command acknowledgement');
        assert.deepEqual(commands(), [{method: 'POST', path: 'multimediaControl', data: {action: 'mute'}}]);
        await until(() => !q('.mm-art-btn').disabled, 'release gap');
        firmware.multimedia.media.state = 'paused';
        await until(() => q('[aria-label="Play"]'), 'play tile');
        assert.ok(q('.mm-art-btn .mm-pause'));
        // With the radio active the same command would mute, so the tile is only an icon.
        firmware.multimedia.source = 'tuner';
        await until(() => /DEMO FM/.test(b.text('mm-now')), 'tuner source');
        await b.click('Media');
        assert.ok(q('.mm-art'));
        assert.equal(q('.mm-art-btn'), null);
    } finally { b.close(); }
});

test('Multimedia remote buttons send one command, show errors and cancel on leaving', async () => {
    const b = browser();
    const commands = () => b.state.firmware.requests.filter(r => r.path === 'multimediaControl');
    b.state.firmware.multimedia.source = 'tuner'; // The centre key mutes the radio.
    try {
        await b.start(); await b.click('Multimedia');
        await until(() => b.w.document.querySelector('[aria-label="Mute"]'), 'radio source');
        assert.equal(commands().length, 0);
        const actions = [['Previous', 'previous'], ['Mute', 'mute'], ['Next', 'next'],
            ['Volume −', 'volumeDown'], ['Source', 'source'], ['Volume +', 'volumeUp']];
        for (const [label, action] of actions) {
            await b.click(label);
            b.button(label).click(); // Repeated taps while pending cannot duplicate a command.
            assert.ok(b.button('Next').disabled);
            assert.ok(/mm-hit/.test(b.button(label).className)); // The tapped key stays lit while pending.
            await until(() => /accepted/.test(b.text('mm-status')), 'command acknowledgement');
            assert.deepEqual(commands().slice(-1)[0], {method: 'POST', path: 'multimediaControl', data: {action}});
            await until(() => !b.button('Next').disabled, 'release gap');
        }
        assert.equal(commands().length, 6);
        b.state.firmware.mediaError = 'A remote button press is already in progress.';
        await b.click('Next');
        await until(() => /already in progress/.test(b.text('mm-status')), 'command error');
        await until(() => !b.button('Next').disabled, 'error recovery');
        assert.equal(commands().length, 7); // Never retry side effects.
        assert.ok(b.state.firmware.requests.every(r => r.path === 'multimediaControl' ||
            r.method === 'GET' && r.path === 'multimedia'));
        await b.click('Mute');
        b.w.document.querySelector('.st-back').click(); await tick();
        await new Promise(resolve => setTimeout(resolve, 500));
        assert.ok(b.w.document.querySelector('.hm'));
        const socket = b.sockets[b.sockets.length - 1];
        assert.equal(socket.readyState, 3);
        assert.equal(b.reports.length, 0);
    } finally { b.close(); }
});

test('Multimedia formats frequencies by band and reports missing bridges', () => {
    const filename = path.join(__dirname, 'src/multimedia/model.js');
    const transformed = require('@babel/core').transformSync(fs.readFileSync(filename, 'utf8'), {
        presets: [['@babel/preset-env', {targets: {ie: '9'}, modules: 'commonjs'}]], filename
    }).code;
    const model = {exports: {}};
    const window = {};
    require('node:vm').runInNewContext(transformed, {exports: model.exports, window});
    const m = model.exports;
    assert.equal(m.frequency(87500, 'FM'), '87.5 MHz');
    assert.equal(m.frequency(107950, 'FM HD'), '107.95 MHz');
    assert.equal(m.frequency(198, 'LW'), '198 kHz');
    assert.equal(m.frequency(12, 'DaB+'), 'Channel 12');
    assert.equal(m.frequency(-1, 'FM'), null);
    const empty = m.readMultimedia();
    assert.equal(empty.source, 'radio'); // No valid media player state: show the radio.
    assert.equal(empty.media.state.value, 'Not exposed');
    assert.equal(empty.radio.rds.value, 'Not exposed');
    assert.equal(empty.progress, null);
    // Bridge replies map onto the same shape; unknown values are not reported, never zero.
    const tuner = m.fromBridge({ageMs: 10, source: 'tuner', media: {}, phone: {},
        radio: {band: 'MW', frequencyKhz: 1008, preset: 0, name: ' AM ', rds: false, pty: null}});
    assert.equal(tuner.source, 'radio');
    assert.equal(tuner.radio.frequency.value, '1008 kHz');
    assert.equal(tuner.radio.preset.value, 'None');
    assert.equal(tuner.radio.name.value, 'AM');
    assert.equal(tuner.radio.pty.status, 'unavailable');
    assert.equal(tuner.volume, null);
    assert.equal(tuner.stale, false);
    const dab = m.fromBridge({ageMs: 10, source: 'tuner',
        radio: {band: 'DAB', frequencyKhz: null, frequencySteps: 1103, name: 'KISS', ensemble: 'D1 National', tunerState: 'seeking'}});
    assert.equal(dab.radio.frequency.status, 'unavailable'); // Raw DAB steps are not a channel.
    assert.equal(dab.radio.ensemble.value, 'D1 National');
    assert.equal(dab.radio.tuner.value, 'Searching');
    assert.equal(m.fromBridge({radio: {tunerState: 'idle'}}).radio.tuner.status, 'empty');
    assert.equal(m.fromBridge({radio: {tunerState: 'bogus'}}).radio.tuner.status, 'unavailable');
    const unknown = m.fromBridge({ageMs: null, source: 'bogus', media: {state: 'bogus', track: -1}});
    assert.equal(unknown.received, false);
    assert.equal(unknown.media.state.status, 'unavailable');
    assert.equal(unknown.media.number.status, 'unavailable');
    assert.equal(m.phoneFromBridge({phone: {call: 'held', caller: 'x', duration: 3661}}).duration, '61:01');
    assert.equal(m.phoneFromBridge(null).call, 'none');
    assert.equal(m.phoneFromBridge({phone: {operator: ' Demo '}}).operator, 'Demo');
    assert.equal(m.phoneFromBridge({phone: {battery: null}}).battery, null);
    assert.equal(m.hasNativeMedia(), false);
    assert.equal(m.fromBridge({ageMs: 10, source: 'bluetooth', media: {device: ' Demo phone '}}).media.device.value, 'Demo phone');
    assert.equal(m.fromBridge({ageMs: 10, source: 'usb', media: {device: 'Demo phone'}}).media.device.status, 'unavailable');
});

test('Car status isolates absent, failing and invalid APIs without displaying misleading zeros', async () => {
    const b = browser();
    b.w.Car = {GetFuelLevel: () => null, GetBatteryLevel: () => 101,
        GetFuelAutonomy: () => { throw new Error('Native read error'); }, GetMileage: () => -1,
        GetVINCode: () => 'short'};
    // A Device bridge that throws when touched. (A throwing getter defined on the window has no
    // effect in jsdom 26: the page would just see no Device.)
    b.w.Device = new Proxy({}, {get() { throw new Error('Bridge unavailable'); }});
    try {
        await b.start(); await b.click('Car status'); await b.click('Refresh status');
        assert.equal(b.text('car-fuelLevel'), 'Invalid response');
        assert.equal(b.text('car-batteryLevel'), 'Invalid response');
        assert.equal(b.text('car-fuelRange'), 'Read failed');
        assert.equal(b.text('car-batteryRange'), 'Not exposed');
        assert.equal(b.text('car-mileage'), 'Invalid response');
        assert.equal(b.text('car-vin'), 'Invalid response');
        assert.equal(b.text('car-distanceUnit'), 'Read failed');
        b.w.Car.GetVINCode = () => { throw new Error('VIN unavailable'); };
        await b.click('Refresh status');
        assert.equal(b.text('car-vin'), 'Read failed');
        delete b.w.Car;
        await b.click('Refresh status');
        assert.equal(b.text('car-fuelLevel'), 'Not exposed');
        assert.equal(b.text('car-vin'), 'Not exposed');
        assert.equal(b.reports.length, 0);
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
        await b.click('Back');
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
            assert.match(b.w.document.querySelector('.st-main').textContent, /ws:\/\/0xc0a86403\/a/);
            const root = b.w.document.body.firstChild;
            b.state.resource = mode; b.state.source = source;
            await b.click('Load latest app');
            if (mode === 'timeout') {
                assert.equal(b.w.document.querySelector('.st-back').disabled, true);
                await b.expire();
            }
            if (['error', 'close', 'timeout'].includes(mode)) { await b.exhaust(); }
            assert.equal(b.w.document.body.firstChild, root);
            assert.match(b.text('reload-status'), /Reload failed/);
            assert.equal(b.w.document.querySelector('.st-back').disabled, false);
            b.state.resource = 'success'; b.state.source = bundle;
            await b.click('Retry reload');
            assert.notEqual(b.w.document.body.firstChild, root);
            b.button('Dashboard'); b.button('Reload app');
            assert.equal(b.timers.size, 0);
        } finally { b.close(); }
    });
});

test('Without an installed app the loader points to /update: a link in a browser, text on the NAC', async () => {
    for (const nac of [false, true]) {
        const b = browser('ws://0xc0a8640f/');
        if (nac) { b.w.Device = {}; }
        try {
            b.state.bundleReply = {ok: false, id: 'app-bundle', error: 'app-missing'};
            await b.start(); await tick();
            const text = b.w.document.body.textContent;
            assert.match(text, /The web app is not installed on the bridge\. On a phone or computer connected to the Wi-Fi of the bridge, open http:\/\/0xc0a8640f\/update and install the release zip, then tap Retry\./);
            assert.doesNotMatch(text, /App loading failed/);
            const link = b.w.document.querySelector('a');
            if (nac) {
                assert.equal(link, null);
            } else {
                assert.equal(link.getAttribute('href'), 'http://0xc0a8640f/update');
                assert.equal(link.target, '_blank');
            }
            // Not retried on its own; Retry loads the app once it is installed.
            assert.equal(b.reconnectTimers.size, 0);
            b.state.bundleReply = null;
            await b.click('Retry'); b.button('Dashboard');
        } finally { b.close(); }
    }
});

test('Initial load failure displays Retry and recovers', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start(); await b.exhaust();
        assert.match(b.w.document.body.textContent, /App loading failed/);
        b.state.resource = 'success'; await b.click('Retry'); b.button('Dashboard');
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

function asciiEnvelope(source) {
    return JSON.stringify({ok: true, id: 'app-bundle', type: 'js', content: source})
        .replace(/[^\x00-\x7f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}
function announce(socket, totalBytes, extra) {
    socket.onmessage({data: JSON.stringify({ok: true, id: 'app-bundle', type: 'js', transfer: 'chunks-v1', totalBytes, ...extra})});
}
test('Chunk transfer shows received bytes, slides the idle deadline, and mounts only after the final chunk', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start();
        const socket = b.sockets.at(-1);
        const source = asciiEnvelope(bundle + '\n// \u00c1rv\u00edz \ud83d\ude00');
        announce(socket, source.length);
        for (let offset = 0; offset < source.length; offset += 4096) {
            const oldDeadline = Array.from(b.timers.keys())[0];
            socket.onmessage({data: source.slice(offset, offset + 4096)});
            const received = Math.min(offset + 4096, source.length);
            if (received < source.length) {
                assert.equal(b.w.document.querySelector('.nac-app'), null);
                assert.match(b.w.document.body.textContent, new RegExp(received + ' / ' + source.length + ' bytes'));
                assert.equal(b.w.document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'),
                    String(Math.floor(received * 100 / source.length)));
                assert.equal(b.timers.size, 1);
                assert.notEqual(Array.from(b.timers.keys())[0], oldDeadline);
            }
        }
        b.button('Dashboard');
        assert.equal(socket.readyState, 3);
        assert.equal(b.timers.size, 0);
    } finally { b.close(); }
});
test('A stalled chunk transfer reports received bytes and retry starts a fresh transfer', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start();
        const socket = b.sockets.at(-1);
        announce(socket, 10000);
        socket.onmessage({data: 'a'.repeat(4096)});
        await b.expire();
        assert.match(b.w.document.body.textContent, /No progress for 15 seconds/);
        assert.match(b.w.document.body.textContent, /4096 \/ 10000 bytes/);
        assert.equal(b.button('Retry').disabled, true);
        assert.equal(socket.onmessage, null);
        assert.equal(socket.onopen, null);
        assert.equal(socket.readyState, 3);
        await b.exhaust();
        assert.equal(b.button('Retry').disabled, false);
        b.state.resource = 'success'; await b.click('Retry'); b.button('Dashboard');
    } finally { b.close(); }
});
test('Chunk close reports the WebSocket code and progress', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start();
        const socket = b.sockets.at(-1);
        announce(socket, 10000); socket.onmessage({data: 'a'.repeat(2000)});
        socket.onclose({code: 1011, reason: 'inflate failed'});
        assert.match(b.w.document.body.textContent, /1011: inflate failed/);
        assert.match(b.w.document.body.textContent, /2000 \/ 10000 bytes/);
        assert.equal(b.timers.size, 0);
    } finally { b.close(); }
});
for (const bad of ['', 'a'.repeat(8193), '\u00e1rv\u00edz', 'a'.repeat(11)]) {
    test('Invalid chunk is rejected without running an incomplete app: ' + bad.length, async () => {
        const b = browser();
        try {
            b.state.resource = 'timeout'; await b.start();
            const socket = b.sockets.at(-1); announce(socket, 10);
            socket.onmessage({data: bad});
            assert.match(b.w.document.body.textContent, /Invalid app transfer chunk/);
            assert.equal(b.timers.size, 0);
        } finally { b.close(); }
    });
}
for (const total of [0, -1, 524289, 1.5, '100']) {
    test('Invalid chunk metadata is rejected: ' + total, async () => {
        const b = browser();
        try {
            b.state.resource = 'timeout'; await b.start();
            announce(b.sockets.at(-1), total);
            assert.match(b.w.document.body.textContent, /Invalid app transfer header/);
            assert.equal(b.timers.size, 0);
        } finally { b.close(); }
    });
}

function feedChunks(socket, text, start = 0, end = text.length) {
    for (let offset = start; offset < end; offset += 8192) {
        socket.onmessage({data: text.slice(offset, Math.min(offset + 8192, end))});
    }
}
const resumeId = 'a'.repeat(32);
test('App transfer resumes automatically after a timeout at 15% and a disconnect at 76%', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start();
        const source = asciiEnvelope(bundle);
        let socket = b.sockets.at(-1);
        announce(socket, source.length, {bundleId: resumeId, offset: 0});
        let received = 0;
        for (const percent of [15, 76]) {
            const next = Math.floor(source.length * percent / 100);
            feedChunks(socket, source, received, next);
            received = next;
            const staleMessage = socket.onmessage;
            if (percent === 15) { await b.expire(); }
            else { socket.onclose({code: 1006, reason: ''}); }
            assert.match(b.w.document.body.textContent, /Reconnecting/);
            assert.equal(b.button('Retry').disabled, true);
            assert.equal(b.reconnectTimers.size, 1);
            assert.equal(b.reconnectTimers.values().next().value.delay, 1000);
            assert.equal(socket.onmessage, null);
            await b.reconnect();
            socket = b.sockets.at(-1);
            const request = new URL(socket.url);
            assert.equal(request.searchParams.get('offset'), String(received));
            assert.equal(request.searchParams.get('bundleId'), resumeId);
            announce(socket, source.length, {bundleId: resumeId, offset: received});
            staleMessage({data: 'must be ignored'});
            assert.match(b.w.document.body.textContent, /Resuming the app/);
        }
        feedChunks(socket, source, received);
        b.button('Dashboard');
        assert.equal(b.sockets.length, 3);
        assert.equal(b.timers.size + b.reconnectTimers.size, 0);
    } finally { b.close(); }
});
test('Progress resets the reconnect budget even after more than five interruptions', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start();
        const source = asciiEnvelope(bundle);
        let received = 0;
        let socket = b.sockets.at(-1);
        for (let attempt = 0; attempt < 7; attempt += 1) {
            announce(socket, source.length, {bundleId: resumeId, offset: received});
            feedChunks(socket, source, received, received + 4096); received += 4096;
            socket.onerror({});
            assert.equal(b.reconnectTimers.values().next().value.delay, 1000);
            await b.reconnect(); socket = b.sockets.at(-1);
        }
        announce(socket, source.length, {bundleId: resumeId, offset: received});
        feedChunks(socket, source, received); b.button('Dashboard');
        assert.equal(b.timers.size + b.reconnectTimers.size, 0);
    } finally { b.close(); }
});
test('After five reconnects without progress manual Retry retains the partial app', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start();
        const source = asciiEnvelope(bundle);
        const socket = b.sockets.at(-1);
        announce(socket, source.length, {bundleId: resumeId, offset: 0});
        feedChunks(socket, source, 0, 8192);
        await b.expire();
        const delays = [];
        while (b.reconnectTimers.size) {
            delays.push(b.reconnectTimers.values().next().value.delay);
            await b.reconnect(); await b.expire();
        }
        assert.deepEqual(delays, [1000, 2000, 4000, 8000, 8000]);
        assert.equal(b.button('Retry').disabled, false);
        assert.match(b.w.document.body.textContent, /8192 \/ /);
        await b.click('Retry');
        const resumed = b.sockets.at(-1);
        assert.equal(new URL(resumed.url).searchParams.get('offset'), '8192');
        announce(resumed, source.length, {bundleId: resumeId, offset: 8192});
        feedChunks(resumed, source, 8192); b.button('Dashboard');
    } finally { b.close(); }
});
test('A changed bundle restarts at zero even when its length is unchanged', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start();
        const oldSource = asciiEnvelope('window.testBundleVersion="old";\n' + bundle);
        const newSource = asciiEnvelope('window.testBundleVersion="new";\n' + bundle);
        assert.equal(oldSource.length, newSource.length);
        const socket = b.sockets.at(-1);
        announce(socket, oldSource.length, {bundleId: resumeId, offset: 0});
        feedChunks(socket, oldSource, 0, 8192);
        socket.onclose({code: 1006}); await b.reconnect();
        const resumed = b.sockets.at(-1);
        announce(resumed, newSource.length, {bundleId: 'b'.repeat(32), offset: 0});
        assert.equal(b.w.document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), '0');
        feedChunks(resumed, newSource); b.button('Dashboard');
        assert.equal(b.w.testBundleVersion, 'new');
    } finally { b.close(); }
});
for (const metadata of [{offset: 4095, bundleId: resumeId}, {offset: 4096, bundleId: 'b'.repeat(32)},
    {offset: 4096, bundleId: resumeId, totalBytes: 20001}]) {
    test('Resume rejects a mismatching offset, fingerprint or total: ' + JSON.stringify(metadata), async () => {
        const b = browser();
        try {
            b.state.resource = 'timeout'; await b.start();
            const socket = b.sockets.at(-1);
            announce(socket, 20000, {bundleId: resumeId, offset: 0});
            feedChunks(socket, 'a'.repeat(4096));
            socket.onerror({}); await b.reconnect();
            announce(b.sockets.at(-1), 20000, metadata);
            assert.match(b.w.document.body.textContent, /resume offset or version does not match/);
            assert.equal(b.timers.size + b.reconnectTimers.size, 0);
        } finally { b.close(); }
    });
}
test('Disposal cancels a scheduled reconnect and late callbacks cannot restart it', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start(); await b.expire();
        const late = b.reconnectTimers.values().next().value.fn;
        const count = b.sockets.length;
        b.w.NacBoot.dispose(); late();
        assert.equal(b.sockets.length, count);
        assert.equal(b.timers.size + b.reconnectTimers.size, 0);
    } finally { b.close(); }
});
test('Replaying the same prefix from an older server does not reset the no-progress budget', async () => {
    const b = browser();
    try {
        b.state.resource = 'timeout'; await b.start();
        for (let attempt = 0; attempt < 6; attempt += 1) {
            const socket = b.sockets.at(-1);
            announce(socket, 20000);
            feedChunks(socket, 'a'.repeat(4096));
            socket.onerror({});
            if (b.reconnectTimers.size) { await b.reconnect(); }
        }
        assert.match(b.w.document.body.textContent, /App loading failed/);
        assert.equal(b.button('Retry').disabled, false);
        assert.equal(b.sockets.length, 6);
        assert.equal(b.timers.size + b.reconnectTimers.size, 0);
    } finally { b.close(); }
});

test('Home disables the tools that need the bridge while it is unreachable, and re-enables them', async () => {
    const b = browser();
    const tile = key => b.w.document.querySelector('.hm-tile[data-key="' + key + '"]');
    const status = () => b.w.document.querySelector('.hm .st-sub').textContent;
    const keys = ['dashboard', 'multimedia', 'setup', 'telecoding'];
    try {
        await b.start();
        // nothing known yet: every tool is available
        assert.deepEqual(keys.map(k => tile(k).disabled), [false, false, false, false]);
        // the bridge goes away while a page makes no calls: back on Home, one check finds it
        await b.click('Telecoding');
        b.state.firmware.offline = true;
        await b.click('Back');
        await until(() => tile('setup').disabled, 'Home check on return');
        assert.deepEqual(b.state.firmware.requests.map(r => r.method + ' ' + r.path), ['GET nacUrl']);
        assert.deepEqual(keys.map(k => tile(k).disabled), [false, false, true, true]);
        assert.match(tile('setup').textContent, /Needs the bridge, which can.t be reached/);
        assert.match(tile('dashboard').textContent, /Live car state/);
        assert.match(status(), /Bridge not reachable/);
        // still offline at the next check: the tools stay disabled, and Home keeps asking
        const asked = () => b.state.firmware.requests.filter(r => r.method === 'GET' && r.path === 'nacUrl').length;
        let end = Date.now() + 8000;
        while (asked() < 2 && Date.now() < end) { await tick(); }
        assert.equal(asked(), 2);  // the check on return, then the first timed check
        await tick();
        assert.equal(tile('setup').disabled, true);
        // back: the next check (GET nacUrl) answers and the tools return
        b.state.firmware.offline = false;
        end = Date.now() + 8000;
        while (tile('setup').disabled && Date.now() < end) { await tick(); }
        assert.deepEqual(keys.map(k => tile(k).disabled), [false, false, false, false]);
        assert.equal(status(), 'Choose a tool');
        assert.ok(b.state.firmware.requests.some(r => r.method === 'GET' && r.path === 'nacUrl'));
    } finally { b.close(); }
});

test('Dashboard greys the bridge last slow values once the bridge drops, and shows no old fast ones', async () => {
    const b = browser();
    const q = selector => b.w.document.querySelector(selector);
    try {
        await b.start();
        await b.click('Dashboard');
        await until(() => /Read at/.test(b.text('dashboard-status')), 'first read');
        assert.equal(q('[data-testid="dashboard-FuelLevel"]').className, 'db-v');
        assert.doesNotMatch(b.text('dashboard-status'), /Grey/);
        b.state.firmware.offline = true;
        await until(() => /Grey: bridge values from \d\d:\d\d:\d\d/.test(b.text('dashboard-status')), 'old values shown');
        assert.equal(q('[data-testid="dashboard-FuelLevel"]').className, 'db-v db-old');
        assert.match(q('[data-testid="dashboard-FuelLevel"]').textContent, /64/);
        assert.match(q('[data-testid="dashboard-Speed"]').textContent, /Unavailable/);
        assert.ok(q('.st-dot.db-dold'), 'a grey dot on a section with old values');
        // the bridge is back: current values, nothing grey
        b.state.firmware.offline = false;
        await until(() => !/Grey/.test(b.text('dashboard-status')), 'bridge values again');
        assert.equal(q('[data-testid="dashboard-FuelLevel"]').className, 'db-v');
        assert.equal(q('.st-dot.db-dold'), null);
    } finally { b.close(); }
});

test('Setup NAC app served by the NAC itself preselects the bridge from the start page, never 127.0.0.1', async () => {
    for (const [ip, choice, custom] of [['192.168.1.50', 'Home network', null], ['192.168.100.1', 'Bridge Wi-Fi', null],
        ['10.1.2.3', 'Custom', '10.1.2.3']]) {
        // The app loaded from the NAC app service: its connection is to the NAC, not the bridge.
        const b = browser('ws://127.0.0.1:18300');
        const s = setup(b);
        const n = nacHelpers(b, s);
        b.w.System = {Settings: {SetValue() {}, Remove() {}, Value() { return ''; }, Save() {}}};
        try {
            const config = b.state.firmware.config();
            config.RADIO_TYPE = 5;
            config.DESTINATION_PROTOCOL = 3;
            b.state.firmware.nac.current = {kind: 'loader', ip,
                url: "data:text/html,<body onload=H='0x00000000';eval(System.Settings.Value('L'))>"};
            await s.start();
            await s.open('NAC app');
            await until(() => n.posts().length, 'automatic read');
            await n.finished('read');
            await until(() => s.buttonIn(s.row('nac.address'), choice).getAttribute('aria-pressed') === 'true', ip);
            if (custom) { assert.equal(s.row('nac.custom').querySelector('input').value, custom); }
            assert.doesNotMatch(s.row('nac.address').textContent + (s.row('nac.custom') ? s.row('nac.custom').querySelector('input').value : ''),
                /127\.0\.0\.1/);
        } finally { b.close(); }
    }
});

test('Reload from the NAC app service first lets it check the bridge for a newer app', async () => {
    const b = browser('ws://127.0.0.1:18300');
    try {
        await b.start();
        // the app's own check at start (checkForUpdate) comes first
        await until(() => b.state.refreshes === 1 && b.sockets.filter(socket => socket.readyState === 3 &&
            /refresh=1/.test(socket.url)).length === 1, 'start-up check');
        await b.click('Reload app');
        const before = b.sockets.length;
        await b.click('Load latest app');
        assert.match(b.text('reload-status'), /Checking the bridge for a newer app/);
        assert.equal(b.state.refreshes, 2);
        // the refresh socket comes first, the app download only after its answer
        assert.ok(b.sockets[before].url.endsWith('?refresh=1&wait=1'));
        assert.equal(b.sockets.length, before + 1);
        await until(() => b.sockets.slice(before).some(socket => /resource=app-bundle/.test(socket.url)), 'download after the check');
    } finally { b.close(); }
});

test('Reload from the bridge itself asks for no refresh', async () => {
    const b = browser();
    try {
        await b.start();
        await b.click('Reload app');
        await b.click('Load latest app');
        await until(() => b.sockets.some(socket => /resource=app-bundle/.test(socket.url)), 'download');
        assert.equal(b.state.refreshes, undefined);
    } finally { b.close(); }
});

test('Served by the NAC app service: a newer app from the bridge is offered once it has arrived', async () => {
    // the service's copy is no longer the bundle this app came from
    const b = browser('ws://127.0.0.1:18300');
    b.state.refreshReply = {ok: true, result: 'downloaded app b2', copy: 'b2', served: 'a1'};
    try {
        await b.start();
        await until(() => b.w.document.querySelector('[data-testid="newer-app"]'), 'newer app notice');
        assert.match(b.text('newer-app'), /A newer app has arrived from the bridge/);
        b.state.refreshReply = null;
        const before = b.sockets.length;
        b.button('Reload now').click(); await tick();
        await until(() => b.sockets.slice(before).some(socket => /resource=app-bundle/.test(socket.url)), 'reload');
        assert.equal(b.state.refreshes, 2);
    } finally { b.close(); }
    // nothing newer at start: no notice; the service fetches it later: the status poll finds it
    const arrives = browser('ws://127.0.0.1:18300');
    try {
        await arrives.start();
        // answered (its socket closed), so the status timer is set; Home's nacpage.json has a timer too
        await until(() => arrives.state.refreshes === 1 && arrives.sockets.some(socket => /refresh=1/.test(socket.url) &&
            socket.readyState === 3) && arrives.timers.size > 0, 'start-up check, status timer');
        assert.equal(arrives.w.document.querySelector('[data-testid="newer-app"]'), null);
        arrives.state.refreshReply = {ok: true, result: 'downloaded app b2', copy: 'b2', served: 'a1'};
        await arrives.expire();
        await until(() => arrives.w.document.querySelector('[data-testid="newer-app"]'), 'notice after the status poll');
        assert.equal(arrives.state.statuses, 1);
        assert.equal(arrives.state.refreshes, 1);
    } finally { arrives.close(); }
    // nothing newer: no notice, and Later hides it
    const same = browser('ws://127.0.0.1:18300');
    try {
        await same.start();
        await until(() => same.state.refreshes === 1, 'start-up check');
        await new Promise(resolve => setTimeout(resolve, 500));
        assert.equal(same.w.document.querySelector('[data-testid="newer-app"]'), null);
    } finally { same.close(); }
    const later = browser('ws://127.0.0.1:18300');
    later.state.refreshReply = {ok: true, result: 'downloaded app b2', copy: 'b2', served: 'a1'};
    try {
        await later.start();
        await until(() => later.w.document.querySelector('[data-testid="newer-app"]'), 'newer app notice');
        later.button('Later').click(); await tick();
        assert.equal(later.w.document.querySelector('[data-testid="newer-app"]'), null);
    } finally { later.close(); }
});

// The NAC settings page (src/nac/): a stand-in for nac-uart-manager's page that records what the
// app posts to it and whose Back posts 'nac-close' like the real one. Padded past two chunks, and
// ending in a comment, so a page cut short would not run.
const NAC_PAGE_TEXT = 'document.body.innerHTML = "<button id=np-back>Back</button>";' +
    'var got = [];' +
    'window.addEventListener("message", function (e) { got.push(e.data); document.body.setAttribute("data-got", JSON.stringify(got)); });' +
    'document.getElementById("np-back").onclick = function () { parent.postMessage("nac-close", "*"); };' +
    '/*' + 'x'.repeat(20000) + '*/';
function nacPageOf(text) {
    const id = require('node:crypto').createHash('sha256').update(text).digest('hex').slice(0, 32);
    return {info: {title: 'NAC', api: 1, size: text.length, id}, text};
}
const hasButton = (b, label) => Array.from(b.w.document.querySelectorAll('button')).some(el => buttonLabel(el) === label);
const nacFrame = b => b.w.document.querySelector('[data-testid="nac-page"]');
const nacGot = b => JSON.parse(nacFrame(b).contentDocument.body.getAttribute('data-got') || '[]');
const plainPalette = theme => JSON.parse(JSON.stringify(theme.palette));

test('Served by the NAC app service, Home offers the NAC settings page; it opens over the app and Back returns', async () => {
    // scripts on, so the page written into the iframe runs
    const b = browser('ws://127.0.0.1:18300', '<body></body>');
    b.state.firmware.nacPage = nacPageOf(NAC_PAGE_TEXT);
    const themes = loadSource('src/theme.js');
    let themeId = 2;
    const listeners = [];
    b.w.Device = {GetCarBrand() { return 0; }, GetHMITheme() { return themeId; }};
    b.w.HMI = {Settings: {addEventListener(name, fn) { listeners.push(fn); }, removeEventListener() {}}};
    try {
        await b.start();
        await until(() => hasButton(b, 'NAC'), 'NAC button');
        assert.ok(b.state.firmware.requests.some(r => r.method === 'GET' && r.path === 'nacpage.json'));
        await b.click('NAC');
        await until(() => nacFrame(b) && nacGot(b).length === 1, 'the page, told to open');
        assert.deepEqual(b.state.firmware.nacPage.urls, ['ws://127.0.0.1:18300?nacpage=1']);
        // the page has the ambience colours, and the app below isn't rendered meanwhile
        assert.deepEqual(nacGot(b)[0], {type: 'nac-open', theme: plainPalette(themes.themeFor('AP', 2))});
        assert.equal(b.w.document.querySelector('.hm-tiles'), null);
        // the driver changes the ambience while the page is open
        themeId = 9;
        listeners.forEach(fn => fn());
        await until(() => nacGot(b).length === 2, 'the new colours');
        assert.deepEqual(nacGot(b)[1], {type: 'nac-theme', theme: plainPalette(themes.themeFor('AP', 9))});
        // its Back removes it, and Home is back (and asks for the page again)
        const asked = b.state.firmware.requests.filter(r => r.path === 'nacpage.json').length;
        nacFrame(b).contentDocument.getElementById('np-back').click();
        await until(() => !nacFrame(b) && b.w.document.querySelector('.hm-tiles'), 'Home again');
        await until(() => b.state.firmware.requests.filter(r => r.path === 'nacpage.json').length === asked + 1, 'asked again');
        assert.ok(hasButton(b, 'NAC'));
    } finally { b.close(); }
});

test('The NAC page transfer resumes where it broke off; the button needs only the NAC app service', async () => {
    const b = browser('ws://127.0.0.1:18300', '<body></body>');
    const nac = b.state.firmware.nacPage = nacPageOf(NAC_PAGE_TEXT);
    nac.cut = 8192;
    b.state.firmware.offline = true;
    try {
        await b.start();
        await until(() => hasButton(b, 'NAC'), 'NAC button while the bridge is offline');
        await b.click('NAC');
        await until(() => nacFrame(b) && nacFrame(b).contentDocument.getElementById('np-back'), 'the whole page, run');
        assert.deepEqual(nac.urls, ['ws://127.0.0.1:18300?nacpage=1',
            'ws://127.0.0.1:18300?nacpage=1&offset=8192&bundleId=' + nac.info.id]);
    } finally { b.close(); }
});

test('No NAC button without a NAC page or off the NAC app service; a failed load shows on Home', async () => {
    // the service has no page; an older service relays nacpage.json to the bridge, which refuses it
    for (const nac of [{info: null}, undefined]) {
        const b = browser('ws://127.0.0.1:18300');
        b.state.firmware.nacPage = nac;
        try {
            await b.start();
            await until(() => b.state.firmware.requests.some(r => r.path === 'nacpage.json'), 'the question');
            await tick();
            assert.ok(!hasButton(b, 'NAC'));
        } finally { b.close(); }
    }
    // loaded from the bridge itself: there is no NAC app service to ask
    const fromBridge = browser();
    fromBridge.state.firmware.nacPage = nacPageOf(NAC_PAGE_TEXT);
    try {
        await fromBridge.start();
        await pause(400);
        assert.ok(!fromBridge.state.firmware.requests.some(r => r.path === 'nacpage.json'));
        assert.ok(!hasButton(fromBridge, 'NAC'));
    } finally { fromBridge.close(); }
    // the page went away between the question and the tap
    const b = browser('ws://127.0.0.1:18300');
    b.state.firmware.nacPage = Object.assign(nacPageOf(NAC_PAGE_TEXT), {meta: {ok: false, error: 'no NAC page'}});
    try {
        await b.start();
        await until(() => hasButton(b, 'NAC'), 'NAC button');
        await b.click('NAC');
        await until(() => /The NAC page is not available: no NAC page/.test(b.w.document.querySelector('.st-sub').textContent),
            'the problem in the status line');
        assert.equal(nacFrame(b), null);
        assert.ok(hasButton(b, 'NAC'));
    } finally { b.close(); }
});

test('NAC page info and document are checked', () => {
    const m = loadSourceWith('src/nac/nacPage.js', {'../setup/socketBridge': {createSocketBridge: () => ({})}});
    const id = 'b96224b6be01eb81ad6790236da1103d';
    assert.deepEqual(JSON.parse(JSON.stringify(m.readPageInfo({title: 'NAC', api: 1, size: 43268, id}))),
        {title: 'NAC', id, size: 43268});
    assert.equal(m.readPageInfo({title: 'NAC', api: 2, size: 10, id}), null);
    assert.equal(m.readPageInfo({api: 1, size: 131073, id}), null);
    assert.equal(m.readPageInfo({api: 1, size: 10, id: 'B96224B6BE01EB81AD6790236DA1103D'}), null);
    assert.equal(m.readPageInfo(null), null);
    assert.equal(m.readPageInfo({api: 1, size: 10, id, title: '<b>' + 'x'.repeat(30)}).title, 'NAC');
    assert.match(m.pageDocument('var a = 1;'), /<body[^>]*><script>var a = 1;<\/script><\/body>/);
    assert.throws(() => m.pageDocument('x = "</SCRIPT>";'), /cannot be shown/);
});
