// Car data from the NAC's own CAN when the bridge can't be reached.
//
// When the app runs from the NAC (nac-appserver in nac-uart-manager), its API
// calls go through the service to the bridge. While the bridge answers, GET
// carstate.json is the bridge's, as always: the bridge decodes whichever bus the
// car has. When it can't be reached, the service replies "bridge-offline"; then
// this asks the service for the CAN frames the NAC itself receives (GET
// canframes.json: always AEE2010, since that's what the NAC talks) and decodes
// them with the AEE2010 table (canDecoder.js, aee2010.js) into the same fields.
// Only fields a frame has given are in the reply, so missing data stays missing.
//
// The VUC passes most frames on only when they change, so many values never come
// from the NAC while the car stands still. For the slowly changing ones (SLOW: the
// odometer, fuel level, trips, doors...) the bridge's last values fill in, as
// "old" (carStateOld(): which fields and from when; the Dashboard greys them).
// Fast ones (speed, rpm, lamps...) stay missing: an old speed would mislead. The
// old values are dropped when the NAC's own key position (0x0F6) changes: the car
// was switched off or on since. Only the NAC's key positions are compared, not
// the bridge's: they come from different buses and needn't be encoded alike.
//
// Only an app served by the service asks for canframes.json (options.frames; the
// platform sets it from where the app came from). Loaded from the bridge itself (a
// NAC without the service, or the PC preview), there is nothing to ask: the
// request would go to the same unreachable bridge. Then only the old values are
// left, or the original error is passed on.
import table from './aee2010.js';
import {createCanDecoder} from './canDecoder.js';

export const OFFLINE = 'bridge-offline';
// Errors that mean the bridge can't be reached (as setup/bridgeStatus.js).
const UNREACHABLE = [OFFLINE, 'Cannot connect to the bridge.'];
// carstate.json fields the bridge's last value may stand in for while it is offline.
export const SLOW = ['Odometer', 'FuelLevel', 'EngineOilLevel', 'MaintenanceKilometers', 'MaintenanceSignKm',
    'ExternalTemperature', 'CoolantTemperature', 'EngineOilTemperature', 'RemainingRange', 'TotalRange',
    'Trip1Speed', 'Trip1Distance', 'Trip1Consumption', 'Trip2Speed', 'Trip2Distance', 'Trip2Consumption',
    'DoorStatus', 'AlertHistory1', 'AlertHistory2', 'AlertHistory3', 'SOURCE_PROTOCOL'];

export function withNacCarState(bridge, options) {
    const settings = options || {};
    const now = settings.now || (() => new Date().getTime());
    // false: no NAC app service to ask for the NAC's own frames (default: ask)
    const frames = settings.frames !== false;
    let decoder = null;
    let run = null;
    let seq = null;
    let source = 'bridge';
    let lastBridge = null;     // the bridge's last car state, and when it came
    let lastBridgeAt = 0;
    let key = undefined;       // the NAC's key position seen last since the bridge's last reply
    let old = null;            // {fields, at} of the last answer, null when none were old

    function decode(reply) {
        if (!reply || reply.protocol !== 'AEE2010' || !reply.frames || typeof reply.frames.length !== 'number') {
            return null;
        }
        if (!decoder || reply.run !== run) {
            // a new run of the service: its seq numbers start over, and so do we
            decoder = createCanDecoder(table);
        }
        run = reply.run;
        seq = reply.seq;
        const t = now();
        for (let i = 0; i < reply.frames.length; i++) {
            const f = reply.frames[i];
            if (f && typeof f[0] === 'string' && typeof f[1] === 'string') {
                decoder.feedHex(f[0], f[1], t - (typeof f[2] === 'number' ? f[2] : 0));
            }
        }
        return decoder.values(t);
    }

    // The NAC's values (or none) plus the bridge's last slow ones it doesn't have; null when empty.
    function withOld(values) {
        const result = {};
        const fields = {};
        let any = false;
        let anyOld = false;
        for (const name in values || {}) {
            if (Object.prototype.hasOwnProperty.call(values, name)) { result[name] = values[name]; any = true; }
        }
        if (values && typeof values.KeyPosition !== 'undefined') {
            // switched off or on since the bridge's last values: they are no longer the car's
            if (typeof key !== 'undefined' && values.KeyPosition !== key) { lastBridge = null; }
            key = values.KeyPosition;
        }
        for (let i = 0; lastBridge && i < SLOW.length; i++) {
            const name = SLOW[i];
            if (!(name in result) && Object.prototype.hasOwnProperty.call(lastBridge, name)) {
                result[name] = lastBridge[name];
                fields[name] = true;
                any = anyOld = true;
            }
        }
        old = anyOld ? {fields, at: lastBridgeAt} : null;
        return any ? result : null;
    }

    function carState(data, done) {
        let cancelled = false;
        let cancel = bridge.request('GET', 'carstate.json', data, (error, value) => {
            if (cancelled) { return; }
            if (!error || UNREACHABLE.indexOf(error.message) < 0) {
                if (!error) {
                    source = 'bridge';
                    old = null;
                    if (value && typeof value === 'object') {
                        lastBridge = value;
                        lastBridgeAt = now();
                        key = undefined;
                    }
                }
                done(error, value);
                return;
            }
            function answer(values) {
                if (!values) { done(error, null); return; }
                source = 'nac';
                done(null, values);
            }
            if (!frames) { answer(withOld(null)); return; }
            const since = run === null ? null : {since: seq, run: run};
            cancel = bridge.request('GET', 'canframes.json', since, (frameError, reply) => {
                if (cancelled) { return; }
                answer(withOld(frameError ? null : decode(reply)));
            });
        });
        return () => {
            cancelled = true;
            cancel();
        };
    }

    const wrapped = {};
    for (const key in bridge) {
        if (Object.prototype.hasOwnProperty.call(bridge, key)) { wrapped[key] = bridge[key]; }
    }
    wrapped.request = (method, path, data, done) => (method === 'GET' && path === 'carstate.json' ?
        carState(data, done) : bridge.request(method, path, data, done));
    // 'bridge' or 'nac': where the last car state came from
    wrapped.carStateSource = () => source;
    // {fields: {name: true}, at: ms} when the last car state had old bridge values in it, else null
    wrapped.carStateOld = () => old;
    return wrapped;
}
