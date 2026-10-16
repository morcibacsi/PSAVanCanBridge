// Unit tests for the UI-free telecoding transport and diagnostic client.
import assert from 'node:assert/strict';
import test from 'node:test';
import {PROTOCOLS, SEED_ATTEMPTS, computeResponse, unlockResponse, readZones, writeZones}
    from './src/telecoding/diagnostic.js';
import {openLink, defaultBridgeUrl, DEFAULT_URL} from './src/telecoding/transport.js';

// The original page's algorithm, verbatim apart from formatting, as the reference.
function originalTransform(dataMsb, dataLsb, sec) {
    let data = (dataMsb << 8) | dataLsb;
    let neg = false;
    if (data & 0x8000) { data -= 0x10000; data *= -1; neg = true; }
    let rem = data % sec[0];
    let num = Math.trunc(data / sec[0]);
    if (neg) { rem *= -1; num *= -1; }
    const rem16 = (((rem & 0xFFFF) << 16) >> 16);
    const num16 = (((num & 0xFFFF) << 16) >> 16);
    const dom1 = (rem16 * sec[2]) | 0;
    const dom2 = (num16 * sec[1]) | 0;
    let result = (dom1 - dom2) | 0;
    if (result < 0) { result += sec[0] * sec[2] + sec[1]; }
    return result & 0xFFFF;
}
function originalResponse(key, seed) {
    const sec1 = [0xB2, 0x3F, 0xAA];
    const sec2 = [0xB1, 0x02, 0xAB];
    const resMsb = originalTransform((key >>> 8) & 0xFF, key & 0xFF, sec1) | originalTransform((seed >>> 24) & 0xFF, seed & 0xFF, sec2);
    const resLsb = originalTransform((seed >>> 16) & 0xFF, (seed >>> 8) & 0xFF, sec1) | originalTransform((resMsb >>> 8) & 0xFF, resMsb & 0xFF, sec2);
    return (((resMsb & 0xFFFF) << 16) | (resLsb & 0xFFFF)) >>> 0;
}

// Fake bridge: `answer(command)` returns the reply text (or undefined for no reply).
function bridge(answer) {
    const sent = [];
    const logged = [];
    return {sent, logged, link: {
        send(command, done, logText) {
            sent.push(command); logged.push(logText || command);
            const reply = answer(command);
            setTimeout(() => reply === undefined ? done(new Error('Timeout waiting for the bridge.')) : done(null, reply), 0);
        }
    }};
}
const run = (start, ...args) => new Promise(resolve => start(...args, (error, result) => resolve({error, result})));
// A cooperative UDS ECU with zone 2100 = 0102 and zone 2200 refused.
function uds(command, zones = {'2100': '0102'}) {
    if (command[0] === '>') { return 'OK'; }
    if (command === '1003') { return '5003'; }
    if (command === 'S' || command === '1001') { return 'OK'; }
    if (command === '2703') { return '670311223344'; }
    if (/^2704/.test(command)) { return '6704'; }
    if (/^22/.test(command)) { const id = command.slice(2); return zones[id] ? '62' + id + zones[id] : '7F2231'; }
    if (/^2E2901/.test(command)) { return '6E2901'; }
    if (/^2E/.test(command)) { return '6E' + command.slice(2, 6); }
    return '7F0011';
}
const ecu = {protocol: 'uds', tx: '0x6A5', rx: '68d'};

test('Unlock response matches the original algorithm', () => {
    let seed = 0x12345678;
    for (let n = 0; n < 2000; n += 1) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        const key = (seed >>> 7) & 0xFFFF;
        assert.equal(computeResponse(key, seed), originalResponse(key, seed));
    }
    for (const [key, seed] of [[0, 0], [0xFFFF, 0xFFFFFFFF], [0x8000, 0x80008000], [0x7FFF, 0x7FFF7FFF]]) {
        assert.equal(computeResponse(key, seed), originalResponse(key, seed));
    }
    assert.equal(unlockResponse('d91c', '11223344'), originalResponse(0xD91C, 0x11223344).toString(16).toUpperCase().padStart(8, '0'));
    assert.throws(() => unlockResponse('XYZ', '11223344'), /hexadecimal/);
    assert.throws(() => unlockResponse('1234', '1122'), /seed/);
});

test('Read sequence selects, opens, reads each zone, isolates failures and closes', async () => {
    const b = bridge(uds);
    const zones = [];
    const {error, result} = await run(readZones, b.link, ecu, ['2100', '2200'], {onZone: (id, problem, hex) => zones.push([id, !!problem, hex])});
    assert.equal(error, null);
    assert.deepEqual(b.sent, ['>6A5:68D', '1003', 'S', '222100', '222200', 'S', '1001']);
    assert.deepEqual(zones, [['2100', false, '0102'], ['2200', true, undefined]]);
    assert.deepEqual(result, {read: ['2100'], failed: ['2200']});
});

test('Session errors stop the sequence; a refused session is closed', async () => {
    let b = bridge(command => command[0] === '>' ? 'NOK' : 'OK');
    let outcome = await run(readZones, b.link, ecu, ['2100'], {onZone() {}});
    assert.match(outcome.error.message, /ECU selection failed: NOK/);
    assert.deepEqual(b.sent, ['>6A5:68D']);
    b = bridge(command => command === '1003' ? '7F1022' : uds(command));
    outcome = await run(readZones, b.link, ecu, ['2100'], {onZone() {}});
    assert.match(outcome.error.message, /session refused/);
    assert.deepEqual(b.sent, ['>6A5:68D', '1003', 'S', '1001']);
});

test('Write unlocks, verifies the ECU still holds the read bytes, writes and records traceability', async () => {
    const b = bridge(command => uds(command, {'2100': '0102', '2200': 'AAAA'}));
    const zones = [];
    const {error, result} = await run(writeZones, b.link, ecu, {key: 'D91C', zones: [
        {id: '2100', hex: '0304', expect: '0102'}, {id: '2200', hex: 'BBBB', expect: 'CCCC'}]},
    {onZone: (id, problem) => zones.push([id, problem && problem.message])});
    assert.equal(error, null);
    const answer = unlockResponse('D91C', '11223344');
    assert.deepEqual(b.sent, ['>6A5:68D', '1003', 'S', '2703', '2704' + answer, '222100', '2E21000304', '222200',
        '2E2901FD000000010101', 'S', '1001']);
    assert.ok(b.logged.indexOf('2704 <unlock response>') !== -1, 'The unlock response is not logged');
    assert.deepEqual(zones, [['2100', null], ['2200', 'The ECU data changed since it was read. Read the zone again.']]);
    assert.deepEqual(result, {written: ['2100'], failed: ['2200'], traceability: 'ok'});
});

test('Refused key response is not retried and nothing is written; KWP has no traceability', async () => {
    let b = bridge(command => /^2704/.test(command) ? '7F2735' : uds(command));
    let outcome = await run(writeZones, b.link, ecu, {key: '1', zones: [{id: '2100', hex: '00', expect: '0102'}]}, {onZone() {}});
    assert.match(outcome.error.message, /Unlock refused: 7F2735/);
    assert.equal(b.sent.filter(command => /^2704/.test(command)).length, 1);
    assert.equal(b.sent.filter(command => /^2E/.test(command)).length, 0);
    assert.deepEqual(b.sent.slice(-2), ['S', '1001']);
    const kwp = command => ({'>6A5:68D': 'OK', '10C0': '50C0', 'S': 'OK', '1081': 'OK', '21A0': '61A01122', '3BA03344': '7BA0'})[command];
    b = bridge(kwp);
    outcome = await run(writeZones, b.link, {protocol: 'kwp_hab', tx: '6A5', rx: '68D'}, {zones: [{id: 'a0', hex: '3344', expect: '1122'}]}, {onZone() {}});
    assert.equal(outcome.error, null);
    assert.deepEqual(outcome.result, {written: ['a0'], failed: [], traceability: null});
    assert.deepEqual(b.sent, ['>6A5:68D', '10C0', 'S', '21A0', '3BA03344', 'S', '1081']);
    assert.equal(PROTOCOLS.kwp_hab.traceability, '');
});

test('A refused seed request is asked again a bounded number of times', {timeout: 60000}, async t => {
    t.mock.timers.enable({apis: ['setTimeout']});
    const b = bridge(command => command === '2703' ? '7F2737' : uds(command));
    const pending = run(writeZones, b.link, ecu, {key: '1', zones: [{id: '2100', hex: '00', expect: '0102'}]}, {onZone() {}});
    for (let n = 0; n < 200; n += 1) { t.mock.timers.tick(2000); await new Promise(resolve => setImmediate(resolve)); }
    const outcome = await pending;
    assert.match(outcome.error.message, /Seed request refused/);
    assert.equal(b.sent.filter(command => command === '2703').length, SEED_ATTEMPTS);
});

test('Cancelling drops late replies', async () => {
    const b = bridge(uds);
    let called = false;
    const cancel = readZones(b.link, ecu, ['2100'], {onZone() { called = true; }}, () => { called = true; });
    cancel();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(called, false);
});

// Minimal WebSocket double for the transport.
function fakeSocket() {
    const sockets = [];
    function Socket(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
    Socket.prototype.send = function (text) { this.sent.push(text); };
    Socket.prototype.close = function () { this.readyState = 3; };
    Socket.prototype.open = function () { this.readyState = 1; this.onopen({}); };
    Socket.prototype.reply = function (text) { this.onmessage({data: text}); };
    return {Socket, sockets};
}

test('Transport sends one command at a time, strips line ends, times out and fails pending on close', async () => {
    const {Socket, sockets} = fakeSocket();
    const log = [];
    let link = null;
    let closed = 0;
    openLink('ws://bridge/ws', {WebSocket: Socket, timeout: 30, onLog: (d, text) => log.push(d + text), onClose: () => { closed += 1; }},
        (error, value) => { assert.equal(error, null); link = value; });
    sockets[0].open();
    assert.ok(link.isOpen());
    const replies = [];
    link.send('1003', (error, reply) => replies.push([error && error.message, reply]));
    link.send('1001', error => replies.push([error.message]));
    sockets[0].reply('5003\r\n');
    assert.deepEqual(replies, [['Another command is still waiting for its reply.'], [null, '5003']]);
    link.send('222100', (error, reply) => replies.push([error && error.message, reply]));
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.deepEqual(replies[2], ['Timeout waiting for the bridge.', undefined]);
    link.send('222100', error => replies.push([error.message]));
    sockets[0].onclose({});
    assert.deepEqual(replies[3], ['Connection closed by the bridge.']);
    assert.equal(closed, 1);
    assert.equal(link.isOpen(), false);
    link.send('1003', error => replies.push([error.message]));
    assert.deepEqual(replies[4], ['Not connected to the bridge.']);
    assert.deepEqual(sockets[0].sent, ['1003', '222100', '222100']);
    assert.ok(log.indexOf('<5003') !== -1);
});

test('Transport reports a failed connection once', () => {
    const {Socket, sockets} = fakeSocket();
    const results = [];
    openLink('ws://bridge/ws', {WebSocket: Socket}, error => results.push(error.message));
    sockets[0].onerror({}); sockets[0].onclose && sockets[0].onclose({});
    assert.deepEqual(results, ['Cannot connect to the bridge.']);
});

test('The default bridge URL is /ws on the host the app was opened from', () => {
    assert.equal(defaultBridgeUrl('ws://192.168.100.25/', null), 'ws://192.168.100.25/ws');
    assert.equal(defaultBridgeUrl('ws://0xc0a86403/a', {protocol: 'data:', host: ''}), 'ws://0xc0a86403/ws');
    assert.equal(defaultBridgeUrl('WSS://bridge.local:8443/a/', null), 'wss://bridge.local:8443/ws');
    assert.equal(defaultBridgeUrl(undefined, {protocol: 'http:', host: '192.168.4.1'}), 'ws://192.168.4.1/ws');
    assert.equal(defaultBridgeUrl(undefined, {protocol: 'https:', host: 'bridge'}), 'wss://bridge/ws');
    assert.equal(defaultBridgeUrl(undefined, {protocol: 'file:', host: ''}), DEFAULT_URL);
});
