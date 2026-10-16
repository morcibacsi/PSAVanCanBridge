import {copy, schema} from './model';
import {car, fuel} from '../dashboard/sample';

// A bridge is any object with request(method, path, data, done) -> cancel.
// method/path mirror the firmware HTTP API: Setup uses GET config.json, POST config,
// GET/POST time, GET reboot and GET getVin; Dashboard uses GET carstate.json and
// GET/DELETE fuel_tracker.json. A WebSocket transport forwards them to the same handlers.
// done(error, data) is called at most once, never after cancel().
//
// This demo bridge keeps everything in memory for the PC preview and UI work. It is
// labelled as a demo in the pages and never contacts a device.
export function createDemoBridge(delay) {
    let config = copy(schema.sample);
    let tracker = copy(fuel);
    let offset = 0;
    const pause = typeof delay === 'number' ? delay : 250;
    function clock() {
        const d = new Date(Date.now() + offset);
        return {year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(),
            minute: d.getMinutes(), second: d.getSeconds(), firmware_version: 'demo'};
    }
    const routes = {
        'GET config.json': () => copy(config),
        'POST config': data => { config = copy(data); },
        'GET time': clock,
        'POST time': data => {
            offset = new Date(data.year, data.month - 1, data.day, data.hour, data.minute, data.second).getTime() - Date.now();
        },
        'GET reboot': () => null,
        // A synthetic VIN as if read from the radio; never a real vehicle identifier.
        'GET getVin': () => { config.VIN = 'VF3DEMVNX00000042'.split('').map(c => c.charCodeAt(0)); },
        // Invented dashboard values (dashboard/sample.js), not vehicle telemetry.
        'GET carstate.json': () => copy(car),
        'GET fuel_tracker.json': () => tracker ? copy(tracker) : null,
        'DELETE fuel_tracker.json': () => {
            const deleted = !!tracker;
            tracker = null;
            return {deleted};
        }
    };
    return {
        demo: true,
        request(method, path, data, done) {
            const timer = setTimeout(() => {
                const route = routes[method + ' ' + path];
                if (!route) { done(new Error('Unknown command ' + method + ' ' + path)); return; }
                const result = route(data);
                done(null, typeof result === 'undefined' ? null : result);
            }, pause);
            return () => clearTimeout(timer);
        }
    };
}
