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
// Without the service (the app loaded from the bridge itself, or the PC preview)
// canframes.json fails too, and the original error is passed on.
import table from './aee2010.js';
import {createCanDecoder} from './canDecoder.js';

export const OFFLINE = 'bridge-offline';

export function withNacCarState(bridge, options) {
    const settings = options || {};
    const now = settings.now || (() => new Date().getTime());
    let decoder = null;
    let run = null;
    let seq = null;
    let source = 'bridge';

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
        const values = decoder.values(t);
        for (const name in values) {
            if (Object.prototype.hasOwnProperty.call(values, name)) { return values; }
        }
        return null;
    }

    function carState(data, done) {
        let cancelled = false;
        let cancel = bridge.request('GET', 'carstate.json', data, (error, value) => {
            if (cancelled) { return; }
            if (!error || error.message !== OFFLINE) {
                if (!error) { source = 'bridge'; }
                done(error, value);
                return;
            }
            const since = run === null ? null : {since: seq, run: run};
            cancel = bridge.request('GET', 'canframes.json', since, (frameError, reply) => {
                if (cancelled) { return; }
                const values = frameError ? null : decode(reply);
                if (!values) { done(error, null); return; }
                source = 'nac';
                done(null, values);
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
    return wrapped;
}
