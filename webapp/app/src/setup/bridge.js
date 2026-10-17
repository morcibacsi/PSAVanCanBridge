import {copy, schema} from './model';
import {car, fuel} from '../dashboard/sample';
import {FACTORY_URL, DEFAULT_AP_IP, ipError, startUrl} from './nacUrl';

// A bridge is any object with request(method, path, data, done) -> cancel.
// method/path mirror the firmware HTTP API: Setup uses GET config.json, POST config,
// GET/POST time, GET reboot and GET getVin; Dashboard uses GET carstate.json and
// GET/DELETE fuel_tracker.json; the NAC app section uses POST/GET nacUrl. A WebSocket transport forwards them to the same handlers.
// done(error, data) is called at most once, never after cancel().
//
// This demo bridge keeps everything in memory for the PC preview and UI work. It is
// labelled as a demo in the pages and never contacts a device.
export function createDemoBridge(delay) {
    let config = copy(schema.sample);
    let tracker = copy(fuel);
    let offset = 0;
    const pause = typeof delay === 'number' ? delay : 250;
    // Simulated NAC start-up URL job: each GET advances one step, like a slow diagnostic sequence.
    let nacUrl = {kind: 'factory', url: FACTORY_URL};
    let job = {state: 'idle', action: null, step: 0, steps: 0};
    const nacSteps = {read: 4, set: 7, restore: 7, restart: 3};
    function nacStatus() {
        const status = {state: job.state, action: job.action, step: job.step, steps: job.steps,
            apIp: DEFAULT_AP_IP, staIp: '192.168.1.50'};
        if (job.error) { status.error = job.error; }
        if (job.result) { status.result = copy(job.result); }
        return status;
    }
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
        'POST nacUrl': data => {
            const action = data && data.action;
            if (job.state === 'running') { throw new Error('Another NAC job is running.'); }
            if (!nacSteps[action]) { throw new Error('Unknown NAC action.'); }
            if (config.DESTINATION_PROTOCOL !== 3) { throw new Error('The destination protocol must be AEE2010.'); }
            if (action === 'set' && ipError(data.ip)) { throw new Error('Invalid IP address.'); }
            job = {state: 'running', action, step: 0, steps: nacSteps[action], ip: data.ip};
        },
        'GET nacUrl': () => {
            if (job.state === 'running' && ++job.step >= job.steps) {
                job.state = 'done';
                if (job.action === 'set') { nacUrl = {kind: 'bridge', ip: job.ip, url: startUrl(job.ip)}; }
                if (job.action === 'restore') { nacUrl = {kind: 'factory', url: FACTORY_URL}; }
                job.result = job.action === 'restart' ? {restartRequested: true} : copy(nacUrl);
            }
            return nacStatus();
        },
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
                let result;
                try { result = route(data); } catch (error) { done(error); return; }
                done(null, typeof result === 'undefined' ? null : result);
            }, pause);
            return () => clearTimeout(timer);
        }
    };
}
