// Unit tests for the Setup WebSocket bridge (app/src/setup/socketBridge.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import {createSocketBridge} from './src/setup/socketBridge.js';
import {withBridgeStatus} from './src/setup/bridgeStatus.js';

function fakeSockets() {
    const sockets = [];
    function Socket(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
    Socket.prototype.send = function (text) { this.sent.push(JSON.parse(text)); };
    Socket.prototype.close = function () { this.readyState = 3; };
    Socket.prototype.open = function () { this.readyState = 1; this.onopen({}); };
    Socket.prototype.reply = function (value) { this.onmessage({data: typeof value === 'string' ? value : JSON.stringify(value)}); };
    return {Socket, sockets};
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('One request per socket: sends method, path and data and returns the reply data', () => {
    const {Socket, sockets} = fakeSockets();
    const bridge = createSocketBridge('ws://bridge.local/a', {WebSocket: Socket});
    const results = [];
    bridge.request('GET', 'config.json', null, (error, data) => results.push([error, data]));
    bridge.request('GET', 'getVin', {radioType: 2}, (error, data) => results.push([error, data]));
    assert.deepEqual(sockets.map(s => s.url), ['ws://bridge.local/a?api=1', 'ws://bridge.local/a?api=1']);
    sockets[0].open(); sockets[1].open();
    assert.deepEqual(sockets[0].sent, [{method: 'GET', path: 'config.json', data: null}]);
    assert.deepEqual(sockets[1].sent, [{method: 'GET', path: 'getVin', data: {radioType: 2}}]);
    sockets[0].reply({ok: true, data: {HAS_RTC: true}});
    sockets[1].reply({ok: true});
    assert.deepEqual(results, [[null, {HAS_RTC: true}], [null, null]]);
    assert.equal(sockets[0].readyState, 3);
});

test('Refusals, invalid replies and early closes become errors exactly once', () => {
    const {Socket, sockets} = fakeSockets();
    const bridge = createSocketBridge('ws://bridge.local/a', {WebSocket: Socket});
    const errors = [];
    const collect = error => errors.push(error && error.message);
    for (let n = 0; n < 4; n += 1) { bridge.request('POST', 'config', {}, collect); sockets[n].open(); }
    sockets[0].reply({ok: false, error: 'PC test server is read-only.'});
    sockets[1].reply('{bad');
    sockets[2].onclose({});
    sockets[3].onerror({}); if (sockets[3].onclose) { sockets[3].onclose({}); }
    assert.deepEqual(errors, ['PC test server is read-only.', 'Invalid reply from the bridge.',
        'The connection closed before the bridge answered.', 'Cannot connect to the bridge.']);
});

test('Timeouts close the socket; cancel suppresses the callback', async () => {
    const {Socket, sockets} = fakeSockets();
    const bridge = createSocketBridge('ws://bridge.local/a', {WebSocket: Socket, timeout: 20});
    const results = [];
    bridge.request('GET', 'time', null, error => results.push(error.message));
    const cancel = bridge.request('GET', 'time', null, () => results.push('cancelled request answered'));
    sockets[0].open(); sockets[1].open();
    cancel();
    assert.equal(sockets[1].readyState, 3);
    await wait(40);
    assert.deepEqual(results, ['The bridge did not answer in time.']);
    assert.equal(sockets[0].readyState, 3);
});

test('Bridge status follows the replies: up on a reply, down on bridge-offline or no connection', () => {
    const replies = [];
    const inner = {endpoint: 'ws://x', request(method, path, data, done) { const r = replies.shift(); done(r[0] ? new Error(r[0]) : null, r[1]); return () => {}; }};
    const bridge = withBridgeStatus(inner);
    const seen = [];
    const off = bridge.onStatus(value => seen.push(value));
    assert.equal(bridge.online(), null);
    assert.equal(bridge.endpoint, 'ws://x');
    const ask = (path, reply) => { replies.push(reply); bridge.request('GET', path, null, () => {}); };
    ask('config.json', [null, {}]);
    ask('getVin', ['The bridge refused the request.', null]);  // says nothing about reachability
    assert.equal(bridge.online(), true);
    ask('carstate.json', ['bridge-offline', null]);
    assert.equal(bridge.online(), false);
    ask('canframes.json', [null, {frames: []}]);               // answered by the NAC, not the bridge
    assert.equal(bridge.online(), false);
    ask('time', [null, {}]);
    ask('time', ['Cannot connect to the bridge.', null]);
    assert.deepEqual(seen, [true, false, true, false]);
    off();
    ask('time', [null, {}]);
    assert.deepEqual(seen, [true, false, true, false]);
});
