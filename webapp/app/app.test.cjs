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

test('index.html opens the full PC preview with navigation and no network or native mocks', async () => {
    const htmlPath = path.join(__dirname, '../index.html');
    const dom = new JSDOM(fs.readFileSync(htmlPath, 'utf8'), {url: 'file:///' + htmlPath.replace(/\\/g, '/'),
        runScripts: 'outside-only'});
    const w = dom.window;
    let requests = 0;
    w.WebSocket = w.XMLHttpRequest = w.fetch = function () { requests += 1; throw new Error('Unexpected request'); };
    const click = async name => {
        const button = Array.from(w.document.querySelectorAll('button')).find(e => e.textContent === name);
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
        assert.match(w.document.querySelector('header').textContent, /PC PREVIEW/);
        assert.equal(w.NacBoot, undefined);
        assert.equal(w.Car, undefined);
        await click('Setup');
        assert.match(w.document.querySelector('[data-testid="setup-status"]').textContent, /Sample settings/);
        await click('Back to Home'); await click('Car status'); await click('Refresh status');
        assert.equal(w.document.querySelector('[data-testid="car-vin"]').textContent, 'Not exposed');
        await click('Back to Home'); await click('Diagnostics'); await click('Inspect');
        assert.match(w.document.querySelector('[data-testid="diagnostics-output"]').textContent, /Device member names/);
        assert.match(w.document.querySelector('[data-testid="report-status"]').textContent, /Local preview/);
        assert.doesNotMatch(w.document.querySelector('[data-testid="report-status"]').textContent, /Saved on PC/);
        await click('Back to Home'); await click('Reload app');
        assert.match(w.document.querySelector('main').textContent, /Reload local app/);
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

function browser(endpoint = 'ws://0xc0a86403/a') {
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
                assert.equal(url, endpoint.replace(/[?#].*$/, '') + '?resource=app-bundle');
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
        start: async () => {
            // Same direct-eval handler and receiver as the calibration URL.
            const onmessage = w.Function('e', 'eval(e.data);');
            onmessage.call({url: endpoint}, {data: loader});
            await tick();
        },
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
            await b.click('Back to Home'); await b.click('Reload app'); await b.click('Load latest app');
            assert.equal(b.sockets.at(-1).url, base + '?resource=app-bundle');
            b.button('Car status');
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

async function setupGroup(b, name) {
    const has = label => Array.from(b.w.document.querySelectorAll('button')).some(e => e.textContent === label);
    if (!b.w.document.querySelector('.setup-menu')) {
        if (!has('Sections') && has('Back')) { await b.click('Back'); }
        await b.click('Sections');
    }
    while (!b.button('Previous sections').disabled) { await b.click('Previous sections'); }
    assert.ok(b.w.document.querySelectorAll('.setup-menu>button').length <= 4);
    for (let page = 0; page < 5 && !has(name) && !b.button('Next sections').disabled; page += 1) {
        await b.click('Next sections');
    }
    await b.click(name);
}

test('Telecoding imports local JSON, edits drafts, handles replacement and never contacts an ECU', async () => {
    const b = browser();
    const larger = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/demo-ecu.json'), 'utf8'));
    larger._comment = ' '.repeat(600000); // Regression: NAC definitions exceed the old 512 KiB picker limit.
    const source = JSON.stringify(larger);
    async function upload(text, name = 'demo.json') {
        const input = b.w.document.getElementById('telecoding-file');
        Object.defineProperty(input, 'files', {configurable: true, value: [new b.w.File([text], name, {type: 'application/json'})]});
        input.dispatchEvent(new b.w.Event('change', {bubbles: true})); await tick();
    }
    async function input(id, value) {
        const node = b.w.document.getElementById(id); node.value = value;
        node.dispatchEvent(new b.w.Event('input', {bubbles: true})); await tick();
    }
    try {
        await b.start(); const sockets = b.sockets.length;
        await b.click('Telecoding');
        assert.match(b.text('telecoding-status'), /Local drafts only/);
        assert.equal(b.button('Read all zones').disabled, true);
        assert.equal(b.button('Write modified zones').disabled, true);
        await upload(source);
        assert.match(b.text('telecoding-status'), /zero-filled local previews/);
        const zoneButton = Array.from(b.w.document.querySelectorAll('.telecoding-zone-cell button'))[0];
        zoneButton.click(); await tick();
        const high = b.w.document.getElementById('telecoding-field-0');
        high.checked = true; high.dispatchEvent(new b.w.Event('change', {bubbles: true})); await tick();
        await b.click('Raw bytes');
        assert.equal(b.w.document.getElementById('telecoding-raw').value, '0100000000000000');
        await input('telecoding-raw', '80414243DEAD1180'); await b.click('Set local baseline');
        await b.click('Back to fields');
        const low = b.w.document.getElementById('telecoding-field-1');
        assert.equal(low.checked, true); low.checked = false;
        low.dispatchEvent(new b.w.Event('change', {bubbles: true})); await tick();
        await b.click('Raw bytes');
        assert.equal(b.w.document.getElementById('telecoding-raw').value, '82414243DEAD1180');
        await input('telecoding-raw', 'NOT HEX'); await b.click('Apply draft');
        assert.match(b.text('telecoding-status'), /hexadecimal byte pairs/);
        await b.click('Back to fields'); await b.click('Reset zone'); await b.click('Raw bytes');
        assert.equal(b.w.document.getElementById('telecoding-raw').value, '80414243DEAD1180');
        await input('telecoding-raw', '81414243DEAD1180'); await b.click('Apply draft');
        await b.click('Definition'); await upload('{bad');
        assert.match(b.text('telecoding-status'), /Definition not loaded/);
        await upload(source); b.button('Keep current'); await b.click('Keep current');
        await upload(source); await b.click('Replace draft');
        assert.match(b.text('telecoding-status'), /zero-filled local previews/);
        await b.click('Definition');
        b.w.FileReader = undefined;
        await b.click('Zones');
        await b.click('Definition');
        assert.equal(b.w.document.getElementById('telecoding-file').disabled, true);
        assert.equal(b.sockets.length, sockets); assert.equal(b.reports.length, 0);
        await b.click('Back to Home'); await b.click('Telecoding');
        assert.match(b.w.document.querySelector('.telecoding-body').textContent, /No definition loaded/);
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
    assert.throws(() => m.parseDefinition(JSON.stringify(bad)), /mask/);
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

test('Bridge dashboard navigates all sections using sample data without native or network activity', async () => {
    const b = browser();
    b.w.Car = b.w.Device = new Proxy({}, {get() { throw new Error('Unexpected native API'); }});
    try {
        await b.start();
        const sockets = b.sockets.length;
        await b.click('Dashboard');
        assert.match(b.w.document.querySelector('.dashboard-heading').textContent, /SAMPLE.*No device connection/);
        assert.match(b.text('dashboard-Speed'), /0.*km\/h/);
        assert.match(b.text('dashboard-Rpm'), /800/);
        await b.click('Next page');
        assert.match(b.text('dashboard-maintenance'), /6000/);
        await b.click('Trips & cruise');
        assert.match(b.text('dashboard-Trip1Consumption'), /6.5/);
        await b.click('Doors & parking');
        assert.match(b.text('dashboard-front_left_door_open'), /Open/);
        await b.click('Next page');
        assert.match(b.text('dashboard-parking-fl'), /Inactive/);
        await b.click('Lights');
        let lightPages = 1;
        while (!b.button('Next page').disabled) { await b.click('Next page'); lightPages += 1; }
        assert.ok(lightPages > 1);
        await b.click('Alerts');
        assert.match(b.text('dashboard-washer_low'), /Warning/);
        await b.click('Fuel tracker');
        assert.match(b.text('dashboard-refill-change'), /20% to 90%/);
        assert.equal(b.button('Delete tracker data').disabled, true);
        await b.click('Clear sample');
        assert.match(b.text('dashboard-checkpoint-fuel'), /Unavailable/);
        await b.click('Alerts');
        assert.match(b.text('dashboard-alerts-unknown-0'), /Unavailable/);
        assert.equal(b.w.document.querySelector('[data-testid="dashboard-no-alerts"]'), null);
        await b.click('Overview');
        assert.match(b.text('dashboard-Speed'), /Unavailable/);
        await b.click('Show sample');
        assert.match(b.text('dashboard-Speed'), /0/);
        const screen = b.w.document.querySelector('.dashboard-screen');
        Object.defineProperty(screen, 'clientWidth', {value: 1200});
        Object.defineProperty(screen, 'clientHeight', {value: 420});
        b.w.dispatchEvent(new b.w.Event('resize')); await tick();
        assert.equal(b.w.document.querySelectorAll('.dashboard-card').length, 10);
        assert.equal(b.button('Next page').disabled, true);
        assert.equal(b.sockets.length, sockets);
        assert.equal(b.reports.length, 0);
        await b.click('Back to Home'); await b.click('Dashboard');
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
    assert.equal(overview.find(item => item.key === 'ExternalTemperature').value, '32');
    assert.equal(overview.find(item => item.key === 'CoolantTemperature').state, 'critical');
    assert.equal(overview.find(item => item.key === 'EngineOilTemperature').value, 'Unavailable');
    assert.equal(overview.find(item => item.key === 'Odometer').value, '12345.6');
    assert.equal(overview.find(item => item.key === 'maintenance').value, 'Unavailable');
    assert.equal(m.dashboard({}).sections[2].cards[0].value, 'Unavailable');
});
async function setupField(b, path) {
    while (!b.button('Previous page').disabled) { await b.click('Previous page'); }
    for (let step = 0; step < 30; step += 1) {
        const input = b.w.document.getElementById('setup-' + path);
        if (input) { return input; }
        if (b.button('Next page').disabled) { break; }
        await b.click('Next page');
    }
    assert.fail('Missing setting: ' + path);
}

test('Setup edits a sample draft with protocol-dependent fields and no device traffic', async () => {
    const b = browser();
    const choose = async (path, value) => {
        const input = await setupField(b, path);
        input.value = String(value);
        input.dispatchEvent(new b.w.Event('change', {bubbles: true}));
        await tick();
    };
    try {
        await b.start();
        const socketCount = b.sockets.length;
        await b.click('Setup');
        assert.match(b.text('setup-status'), /Sample settings only/);
        assert.equal(b.w.document.querySelector('.setup-sidebar button[aria-current=page]').textContent, 'Protocol setup');
        await setupGroup(b, 'Protocol setup');
        assert.ok(b.w.document.querySelectorAll('.setup-field').length > 1);
        assert.equal(b.w.document.querySelector('.setup-page .tap-panel'), null);
        await choose('SOURCE_PROTOCOL', 2);
        await b.click('Help');
        assert.equal(b.w.document.querySelector('.setup-field'), null);
        await b.click('Message');
        await b.click('Back');
        assert.equal(b.w.document.getElementById('setup-SOURCE_PROTOCOL').value, '2');
        await choose('DESTINATION_PROTOCOL', 3);
        await setupGroup(b, 'AEE2010');
        assert.ok(b.w.document.getElementById('setup-AEE2010.LANGUAGE'));
        await setupGroup(b, 'Bridge behavior');
        assert.ok(await setupField(b, 'GENERATE_POPUP_FOR_DOOR_STATUS'));
        assert.ok(b.w.document.querySelectorAll('.setup-field').length > 1);
        assert.equal(b.w.document.getElementById('setup-SEND_AC_CHANGES_TO_DISPLAY'), null);
        await setupGroup(b, 'Review draft'); await b.click('Validate draft');
        assert.match(b.text('setup-status'), /Draft is valid/);
        await b.click('Back');
        assert.equal(b.button('Save to device').disabled, true);
        await setupGroup(b, 'Device & clock');
        for (const name of ['Sync RTC now', 'Set manual time', 'Read VIN from radio', 'Reboot bridge', 'Update firmware']) {
            await b.click('Next page');
            assert.equal(b.button(name).disabled, true);
        }
        assert.equal(b.sockets.length, socketCount);
        assert.equal(b.reports.length, 0);
        await b.click('Back to Home'); await b.click('Setup');
        await setupGroup(b, 'Protocol setup');
        assert.equal(b.w.document.getElementById('setup-SOURCE_PROTOCOL').value, '1');
    } finally { b.close(); }
});

test('Setup repaginates complete fields on resize and retains edits across sections', async () => {
    const b = browser();
    try {
        await b.start(); await b.click('Setup');
        const screen = b.w.document.querySelector('.setup-screen');
        let width = 784;
        let height = 200;
        Object.defineProperty(screen, 'clientWidth', {get: () => width});
        Object.defineProperty(screen, 'clientHeight', {get: () => height});
        const resize = async (w, h) => {
            width = w; height = h;
            b.w.dispatchEvent(new b.w.Event('resize')); await tick();
        };
        await resize(784, 200);
        assert.equal(b.w.document.querySelectorAll('.setup-field').length, 4);
        const destination = b.w.document.getElementById('setup-DESTINATION_PROTOCOL');
        destination.value = '3'; destination.dispatchEvent(new b.w.Event('change', {bubbles: true})); await tick();
        await setupGroup(b, 'AEE2010');
        assert.equal(b.w.document.querySelectorAll('.setup-field').length, 4);
        await b.click('Next page');
        assert.ok(b.w.document.getElementById('setup-AEE2010.TEMPERATURE_UNIT'));
        await resize(1000, 420);
        // A resized final page is clamped to its available range, never empty.
        assert.ok(b.w.document.querySelectorAll('.setup-field').length > 0);
        await b.click('Previous page');
        assert.equal(b.w.document.querySelectorAll('.setup-field').length, 8);
        await resize(400, 110);
        assert.equal(b.w.document.querySelectorAll('.setup-field').length, 1);
        await setupGroup(b, 'Protocol setup');
        assert.equal((await setupField(b, 'DESTINATION_PROTOCOL')).value, '3');
        await b.click('Back to Home');
        await resize(784, 200);
        assert.equal(b.w.document.querySelector('.setup-page'), null);
    } finally { b.close(); }
});

test('Tap paging reaches both boundaries and disappears when content fits after resize', async () => {
    const b = browser();
    try {
        await b.start(); await b.click('Car status');
        const root = b.w.document.querySelector('main>.tap-panel');
        const body = root.querySelector('.tap-body');
        let height = 193;
        Object.defineProperty(root, 'clientHeight', {get: () => height});
        Object.defineProperty(body, 'clientHeight', {get: () => height - (root.classList.contains('tap-paged') ? 48 : 0)});
        Object.defineProperty(body, 'scrollHeight', {get: () => Math.max(432, body.clientHeight)});
        b.w.dispatchEvent(new b.w.Event('resize')); await tick();
        const next = () => root.querySelector('[aria-label="Next page"]');
        const previous = () => root.querySelector('[aria-label="Previous page"]');
        assert.equal(previous().disabled, true);
        for (let step = 0; step < 12 && !next().disabled; step += 1) { next().click(); await tick(); }
        assert.equal(next().disabled, true);
        assert.equal(body.scrollTop + body.clientHeight, body.scrollHeight);
        for (let step = 0; step < 12 && !previous().disabled; step += 1) { previous().click(); await tick(); }
        assert.equal(body.scrollTop, 0);
        height = 500;
        b.w.dispatchEvent(new b.w.Event('resize')); await tick();
        assert.equal(root.querySelector('.tap-controls'), null);
    } finally { b.close(); }
});

test('Every vehicle language is reachable using tap buttons without opening the dropdown', async () => {
    const b = browser();
    try {
        await b.start(); await b.click('Setup');
        await setupGroup(b, 'Protocol setup');
        const destination = await setupField(b, 'DESTINATION_PROTOCOL');
        destination.value = '3'; destination.dispatchEvent(new b.w.Event('change', {bubbles: true})); await tick();
        await setupGroup(b, 'AEE2010');
        const seen = new Set();
        for (let step = 0; step < 32; step += 1) {
            seen.add(b.w.document.getElementById('setup-AEE2010.LANGUAGE').value);
            b.w.document.querySelector('[aria-label="Next Language in the vehicle"]').click(); await tick();
        }
        assert.equal(seen.size, 32);
        assert.equal(b.w.document.getElementById('setup-AEE2010.LANGUAGE').value, '1');
        b.w.document.querySelector('[aria-label="Previous Language in the vehicle"]').click(); await tick();
        assert.equal(b.w.document.getElementById('setup-AEE2010.LANGUAGE').value, '0');
        assert.equal(b.reports.length, 0);
    } finally { b.close(); }
});

test('Setup draft import/export retains hidden and unknown settings, rejects bad imports and encodes VIN bytes', async () => {
    const b = browser();
    const write = async (id, value) => {
        const input = id === 'setup-json' ? b.w.document.getElementById(id) : await setupField(b, id.slice(6));
        input.value = value;
        input.dispatchEvent(new b.w.Event('input', {bubbles: true}));
        await tick();
    };
    try {
        await b.start(); await b.click('Setup'); await setupGroup(b, 'Vehicle identity');
        await write('setup-VIN', 'VF7BBBBBB00000002');
        await setupGroup(b, 'Import / export');
        const config = JSON.parse(b.w.document.getElementById('setup-json').value);
        assert.equal(String.fromCharCode.apply(null, config.VIN), 'VF7BBBBBB00000002');
        assert.equal(config.EMULATE_DISPLAY_ON_DESTINATION, false);
        assert.ok(config.DATETIME);
        // A valid import must also recover an incomplete draft, including VIN length.
        await setupGroup(b, 'Vehicle identity');
        await write('setup-VIN', 'SHORT');
        await write('setup-FUEL_TANK_CAPACITY_IN_LITERS', '');
        await setupGroup(b, 'Import / export');
        config.FUTURE_FLAG = true;
        config.SUPPORTED_SOURCE_PROTOCOLS = [99];
        await write('setup-json', JSON.stringify(config));
        await b.click('Import draft JSON');
        assert.match(b.text('setup-status'), /JSON loaded/);
        await b.click('Show current draft');
        const imported = JSON.parse(b.w.document.getElementById('setup-json').value);
        assert.deepEqual(imported.SUPPORTED_SOURCE_PROTOCOLS, [1, 2]);
        assert.equal(imported.FUTURE_FLAG, true);
        assert.equal(imported.FUEL_TANK_CAPACITY_IN_LITERS, 60);
        await setupGroup(b, 'Other settings');
        assert.equal((await setupField(b, 'FUTURE_FLAG')).checked, true);
        assert.equal((await setupField(b, 'STA_WIFI_PASSWORD')).type, 'password');
        await setupGroup(b, 'Import / export');
        await write('setup-json', '{'); await b.click('Import draft JSON');
        assert.match(b.text('setup-status'), /Import failed/);
        await write('setup-json', JSON.stringify({...config, SOURCE_PROTOCOL: 'wrong'}));
        await b.click('Import draft JSON'); assert.match(b.text('setup-status'), /Invalid type/);
        await b.click('Show current draft');
        assert.equal(JSON.parse(b.w.document.getElementById('setup-json').value).SOURCE_PROTOCOL, 1);
        await setupGroup(b, 'Review draft'); await b.click('Reset sample'); await b.click('Keep editing');
        await b.click('Reset sample'); await b.click('Discard draft');
        assert.match(b.text('setup-status'), /Sample settings restored/);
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
        await b.click('Back to Home'); await b.click('Car status');
        assert.equal(b.text('car-fuelLevel'), 'Not read yet');
        assert.equal(calls.length, 14);
    } finally { b.close(); }
});

test('Car status isolates absent, failing and invalid APIs without displaying misleading zeros', async () => {
    const b = browser();
    b.w.Car = {GetFuelLevel: () => null, GetBatteryLevel: () => 101,
        GetFuelAutonomy: () => { throw new Error('Native read error'); }, GetMileage: () => -1,
        GetVINCode: () => 'short'};
    Object.defineProperty(b.w, 'Device', {get: () => { throw new Error('Bridge unavailable'); }});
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
