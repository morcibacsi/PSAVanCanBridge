// Unit tests for the NAC's own car data (app/src/car/nacCarState.js): with the bridge
// offline, GET carstate.json is decoded from the service's GET canframes.json.
import assert from 'node:assert/strict';
import test from 'node:test';
import {withNacCarState} from './src/car/nacCarState.js';

// A bridge whose replies are queued per path: [error message or null, data].
function fakeBridge(replies) {
    const calls = [];
    return {
        calls,
        demo: false,
        endpoint: 'ws://127.0.0.1:18300',
        request(method, path, data, done) {
            calls.push([method, path, data]);
            const queue = replies[path] || [];
            const [error, value] = queue.length > 1 ? queue.shift() : queue[0] || ['no reply', null];
            let cancelled = false;
            setTimeout(() => { if (!cancelled) { done(error ? new Error(error) : null, value); } }, 0);
            return () => { cancelled = true; };
        }
    };
}
function read(bridge, path) {
    return new Promise(resolve => bridge.request('GET', path || 'carstate.json', null, (error, data) =>
        resolve([error && error.message, data])));
}

const FRAMES = {protocol: 'AEE2010', run: 7, seq: 3, snapshot: true, frames: [
    ['0B6', '0BB8012C00100020', 10],          // 3000 rpm, 3.00 km/h
    ['0F6', '4E631D96D75F5F00', 10],          // key on, coolant 0x63
    ['7FF', '00', 10]                         // not in the table: ignored
]};

test('The bridge answers: its car state, canframes.json is not asked', async () => {
    const bridge = fakeBridge({'carstate.json': [[null, {Speed: 5}]]});
    const nac = withNacCarState(bridge);
    assert.deepEqual(await read(nac), [null, {Speed: 5}]);
    assert.deepEqual(bridge.calls.map(c => c[1]), ['carstate.json']);
    assert.equal(nac.carStateSource(), 'bridge');
    assert.equal(nac.endpoint, 'ws://127.0.0.1:18300');
});

test('Bridge offline: the NAC frames, decoded; later reads ask only for new frames', async () => {
    const bridge = fakeBridge({
        'carstate.json': [['bridge-offline', null]],
        'canframes.json': [[null, FRAMES],
            [null, {protocol: 'AEE2010', run: 7, seq: 4, snapshot: false, frames: [['0B6', '0FA0012C00100020', 0]]}]]
    });
    const nac = withNacCarState(bridge, {now: () => 100000});
    const [error, data] = await read(nac);
    assert.equal(error, null);
    assert.equal(data.Rpm, 3000);
    assert.equal(data.Speed, 300);
    assert.equal(data.KeyPosition, 1);
    assert.equal(data.CoolantTemperature, 0x63);
    assert.equal(data.FuelLevel, undefined);  // no 0x161 received: missing, not 0
    assert.equal(nac.carStateSource(), 'nac');
    const [, again] = await read(nac);
    assert.equal(again.Rpm, 4000);
    assert.equal(again.CoolantTemperature, 0x63);  // kept from the earlier frames
    assert.deepEqual(bridge.calls.filter(c => c[1] === 'canframes.json').map(c => c[2]), [null, {since: 3, run: 7}]);
});

test('Bridge offline and no service, or no frames: the original error', async () => {
    const noService = withNacCarState(fakeBridge({
        'carstate.json': [['bridge-offline', null]], 'canframes.json': [['unknown path', null]]}));
    assert.deepEqual(await read(noService), ['bridge-offline', null]);
    const noFrames = withNacCarState(fakeBridge({
        'carstate.json': [['bridge-offline', null]],
        'canframes.json': [[null, {protocol: 'AEE2010', run: 1, seq: 0, snapshot: true, frames: []}]]}));
    assert.deepEqual(await read(noFrames), ['bridge-offline', null]);
    const otherError = fakeBridge({'carstate.json': [['The bridge did not answer in time.', null]]});
    assert.deepEqual(await read(withNacCarState(otherError)), ['The bridge did not answer in time.', null]);
    assert.deepEqual(otherError.calls.map(c => c[1]), ['carstate.json']);
});

test('Periodic frames older than 5 s drop out; other calls pass through; cancel works', async () => {
    let t = 0;
    const bridge = fakeBridge({
        'carstate.json': [['bridge-offline', null]],
        'canframes.json': [[null, FRAMES], [null, {protocol: 'AEE2010', run: 7, seq: 3, snapshot: false, frames: []}]],
        time: [[null, {hour: 1}]]
    });
    const nac = withNacCarState(bridge, {now: () => t});
    t = 1000;
    assert.equal((await read(nac))[1].KeyPosition, 1);
    t = 7000;
    const [, later] = await read(nac);
    assert.equal(later.KeyPosition, undefined);  // 0x0F6 is periodic: stale
    assert.equal(later.Rpm, 3000);                // 0x0B6 comes on change: kept
    assert.deepEqual(await read(nac, 'time'), [null, {hour: 1}]);
    let answered = false;
    const cancel = nac.request('GET', 'carstate.json', null, () => { answered = true; });
    cancel();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(answered, false);
});
