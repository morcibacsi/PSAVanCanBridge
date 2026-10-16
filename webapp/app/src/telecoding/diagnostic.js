// Diagnostic client for UDS and KWP-HAB ECUs behind the bridge, ported from data/telecoding.html.
// It knows commands, reply checks, the unlock algorithm and the read/write sequences, and
// nothing about the UI: it talks to a `link` with send(command, done, logText) (see transport.js)
// and reports through callbacks. Pure ES5 runtime: no Promises, padStart, startsWith or find.

export const PROTOCOLS = {
    uds: {name: 'UDS', keepAlive: 'KU', stopKeepAlive: 'S', startDiag: '1003', stopDiag: '1001',
        readTag: '22', readReply: '62', writeTag: '2E', writeReply: '6E', seedRequest: '2703', seedReply: '6703',
        keyRequest: '2704', keyReply: '6704', traceability: '2E2901FD000000010101', traceabilityReply: '6E2901'},
    kwp_hab: {name: 'KWP-HAB', keepAlive: 'KK', stopKeepAlive: 'S', startDiag: '10C0', stopDiag: '1081',
        readTag: '21', readReply: '61', writeTag: '3B', writeReply: '7B', seedRequest: '2783', seedReply: '6783',
        keyRequest: '2784', keyReply: '6784', traceability: '', traceabilityReply: ''}
};
// The seed request may be refused right after the session starts; the original page asks again.
// Only the seed request is repeated: key responses, writes and traceability are never retried.
export const SEED_ATTEMPTS = 8;
export const SEED_DELAY = 2000;
export const SESSION_SETTLE = 500;

const begins = (text, prefix) => text.slice(0, prefix.length) === prefix;
const clean = value => String(value).replace(/^0x/i, '').toUpperCase();
function hex8(value) {
    let text = (value >>> 0).toString(16).toUpperCase();
    while (text.length < 8) { text = '0' + text; }
    return text;
}

// PSA seed/key transform, kept bit-for-bit identical to the original page.
export function transform(msb, lsb, sec) {
    let data = (msb << 8) | lsb;
    let negative = false;
    if (data & 0x8000) { data = (data - 0x10000) * -1; negative = true; }
    let rem = data % sec[0];
    let num = Math.floor(data / sec[0]);
    if (negative) { rem *= -1; num *= -1; }
    const rem16 = ((rem & 0xFFFF) << 16) >> 16;
    const num16 = ((num & 0xFFFF) << 16) >> 16;
    let result = (((rem16 * sec[2]) | 0) - ((num16 * sec[1]) | 0)) | 0;
    if (result < 0) { result += sec[0] * sec[2] + sec[1]; }
    return result & 0xFFFF;
}
export function computeResponse(key, seed) {
    const sec1 = [0xB2, 0x3F, 0xAA];
    const sec2 = [0xB1, 0x02, 0xAB];
    const msb = transform((key >>> 8) & 0xFF, key & 0xFF, sec1) | transform((seed >>> 24) & 0xFF, seed & 0xFF, sec2);
    const lsb = transform((seed >>> 16) & 0xFF, (seed >>> 8) & 0xFF, sec1) | transform((msb >>> 8) & 0xFF, msb & 0xFF, sec2);
    return (((msb & 0xFFFF) << 16) | (lsb & 0xFFFF)) >>> 0;
}
// Unlock response for a hexadecimal key (up to 4 digits) and an 8-digit seed, as 8 hex digits.
export function unlockResponse(keyHex, seedHex) {
    const key = clean(keyHex).replace(/\s+/g, '');
    if (!/^[0-9A-F]{1,4}$/.test(key)) { throw new Error('The ECU key must be 1 to 4 hexadecimal digits.'); }
    if (!/^[0-9A-F]{8}$/.test(seedHex)) { throw new Error('Unexpected seed from the ECU.'); }
    return hex8(computeResponse(parseInt(key, 16), parseInt(seedHex, 16)));
}

// One ECU behind the bridge. `ecu` is {protocol: 'uds' | 'kwp_hab', tx, rx} with hex IDs.
export function createClient(link, ecu) {
    const protocol = PROTOCOLS[ecu.protocol];
    if (!protocol) { throw new Error('Unsupported protocol ' + ecu.protocol + '.'); }
    const timers = [];
    let cancelled = false;
    function send(command, done, logText) {
        link.send(command, (error, reply) => {
            if (cancelled) { return; }
            done(error, error ? '' : String(reply).toUpperCase());
        }, logText);
    }
    function wait(ms, done) {
        timers.push(setTimeout(() => { if (!cancelled) { done(); } }, ms));
    }
    const client = {
        protocol,
        cancel() { cancelled = true; timers.forEach(clearTimeout); },
        selectEcu(done) {
            send('>' + clean(ecu.tx) + ':' + clean(ecu.rx), (error, reply) => {
                done(error || (reply === 'OK' ? null : new Error('ECU selection failed: ' + (reply || 'no reply'))));
            });
        },
        // Positive reply 50xx. Like the original, the bridge keepalive is then stopped and the
        // ECU gets a short pause before the next request.
        startSession(done) {
            send(protocol.startDiag, (error, reply) => {
                if (error) { done(error); return; }
                if (!begins(reply, '50')) {
                    client.stopSession(() => done(new Error('Diagnostic session refused: ' + (reply || 'no reply'))));
                    return;
                }
                send(protocol.stopKeepAlive, () => wait(SESSION_SETTLE, () => done(null)));
            });
        },
        // Best effort: errors are ignored so a failed sequence still tries to close the session.
        stopSession(done) {
            send(protocol.stopKeepAlive, () => send(protocol.stopDiag, () => done(null)));
        },
        unlock(keyHex, done) {
            let attempt = 0;
            function request() {
                attempt += 1;
                send(protocol.seedRequest, (error, reply) => {
                    if (!error && begins(reply, protocol.seedReply)) { respond(reply.slice(protocol.seedReply.length)); return; }
                    if (attempt >= SEED_ATTEMPTS) {
                        done(error || new Error('Seed request refused: ' + (reply || 'no reply')));
                        return;
                    }
                    wait(SEED_DELAY, request);
                });
            }
            function respond(seed) {
                let answer;
                try { answer = unlockResponse(keyHex, seed); } catch (error) { done(error); return; }
                send(protocol.keyRequest + answer, (error, reply) => {
                    done(error || (begins(reply, protocol.keyReply) ? null : new Error('Unlock refused: ' + (reply || 'no reply'))));
                }, protocol.keyRequest + ' <unlock response>');
            }
            request();
        },
        // Calls done(error, hex) with the zone bytes as hexadecimal text.
        readZone(id, done) {
            const zone = clean(id);
            const expected = protocol.readReply + zone;
            send(protocol.readTag + zone, (error, reply) => {
                if (error) { done(error); return; }
                const data = reply.slice(expected.length);
                if (!begins(reply, expected) || !/^([0-9A-F]{2})*$/.test(data)) {
                    done(new Error('Read refused: ' + (reply || 'no reply'))); return;
                }
                done(null, data);
            });
        },
        writeZone(id, data, done) {
            const zone = clean(id);
            send(protocol.writeTag + zone + clean(data), (error, reply) => {
                done(error || (reply === protocol.writeReply + zone ? null : new Error('Write refused: ' + (reply || 'no reply'))));
            });
        },
        // UDS only; KWP-HAB has no traceability record.
        writeTraceability(done) {
            if (!protocol.traceability) { done(null, false); return; }
            send(protocol.traceability, (error, reply) => {
                done(error || (begins(reply, protocol.traceabilityReply) ? null : new Error('Traceability refused: ' + (reply || 'no reply'))),
                    true);
            });
        }
    };
    return client;
}

// Runs `steps` (functions taking next(error)) in order; stops at the first error.
function series(steps, done) {
    let index = 0;
    function next(error) {
        if (error || index >= steps.length) { done(error || null); return; }
        const step = steps[index];
        index += 1;
        step(next);
    }
    next(null);
}
// Opens a session, runs `body(client, next)` and always tries to close the session again.
function inSession(link, ecu, events, body, done) {
    let client;
    try { client = createClient(link, ecu); } catch (error) { done(error); return () => {}; }
    let started = false;
    const step = text => { if (events.onStep) { events.onStep(text); } };
    series([
        next => { step('Selecting ECU'); client.selectEcu(next); },
        next => { step('Starting diagnostic session'); client.startSession(error => { started = !error; next(error); }); },
        next => body(client, next)
    ], error => {
        if (!started) { done(error); return; }
        step('Closing diagnostic session');
        client.stopSession(() => done(error));
    });
    return () => client.cancel();
}

// Reads `ids` in one session. events.onZone(id, error, hex) reports each zone; one failed zone
// does not stop the others. done(error, {read, failed}) where error means the session failed.
export function readZones(link, ecu, ids, events, done) {
    const result = {read: [], failed: []};
    return inSession(link, ecu, events, (client, finish) => {
        series(ids.map(id => next => {
            if (events.onStep) { events.onStep('Reading zone ' + id); }
            client.readZone(id, (error, data) => {
                (error ? result.failed : result.read).push(id);
                events.onZone(id, error, data);
                next(null);
            });
        }), finish);
    }, error => done(error, result));
}

// Writes zones [{id, hex, expect}] in one session: unlock with `options.key` when given, then per
// zone read the ECU, refuse if it no longer holds `expect` (the bytes read earlier), and write.
// After at least one write, the UDS traceability record is written (its failure is reported in
// result.traceability, not fatal). events.onZone(id, error) reports each zone.
export function writeZones(link, ecu, options, events, done) {
    const result = {written: [], failed: [], traceability: null};
    return inSession(link, ecu, events, (client, finish) => {
        const steps = [];
        if (options.key) {
            steps.push(next => { if (events.onStep) { events.onStep('Unlocking ECU'); } client.unlock(options.key, next); });
        }
        options.zones.forEach(zone => steps.push(next => {
            if (events.onStep) { events.onStep('Writing zone ' + zone.id); }
            const fail = error => { result.failed.push(zone.id); events.onZone(zone.id, error); next(null); };
            client.readZone(zone.id, (error, current) => {
                if (error) { fail(error); return; }
                if (typeof zone.expect === 'string' && current !== clean(zone.expect)) {
                    fail(new Error('The ECU data changed since it was read. Read the zone again.'));
                    return;
                }
                client.writeZone(zone.id, zone.hex, writeError => {
                    if (writeError) { fail(writeError); return; }
                    result.written.push(zone.id); events.onZone(zone.id, null); next(null);
                });
            });
        }));
        steps.push(next => {
            if (!result.written.length) { next(null); return; }
            if (events.onStep) { events.onStep('Writing traceability'); }
            client.writeTraceability((error, used) => {
                result.traceability = used ? (error ? error.message : 'ok') : null;
                next(null);
            });
        });
        series(steps, finish);
    }, error => done(error, result));
}
