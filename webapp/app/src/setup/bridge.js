import {copy, schema} from './model';
import {car, fuel} from '../dashboard/sample';
import {FACTORY_URL, DEFAULT_AP_IP, ipError, startUrl, loaderUrl} from './nacUrl';

// A bridge is any object with request(method, path, data, done) -> cancel.
// method/path mirror the firmware HTTP API: Setup uses GET config.json, POST config,
// GET/POST time, GET reboot and GET getVin; Dashboard uses GET carstate.json and
// GET/DELETE fuel_tracker.json; the NAC app section uses POST/GET nacUrl; Multimedia uses
// GET multimedia and POST multimediaControl. A WebSocket transport forwards them to the same handlers.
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
    let wizard = null;
    const nacSteps = {read: 4, set: 7, restore: 7, restart: 3};
    function nacStatus() {
        const status = {state: job.state, action: job.action, step: job.step, steps: job.steps,
            apIp: DEFAULT_AP_IP, staIp: '192.168.1.50'};
        if (job.error) { status.error = job.error; }
        if (job.result) { status.result = copy(job.result); }
        if (wizard) { status.wizard = copy(wizard); }
        return status;
    }
    function clock() {
        const d = new Date(Date.now() + offset);
        return {year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(),
            minute: d.getMinutes(), second: d.getSeconds(), firmware_version: 'demo'};
    }
    const routes = {
        'POST multimediaControl': () => { throw new Error('Media controls require a connected bridge.'); },
        'GET multimedia': () => { throw new Error('Multimedia data requires a connected bridge.'); },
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
            if (action === 'wizardClear') { wizard = null; return; }
            if (job.state === 'running') { throw new Error('Another NAC job is running.'); }
            if (!nacSteps[action]) { throw new Error('Unknown NAC action.'); }
            if (config.DESTINATION_PROTOCOL !== 3) { throw new Error('The destination protocol must be AEE2010.'); }
            if (action === 'set' && ipError(data.ip)) { throw new Error('Invalid IP address.'); }
            const dataMode = data.mode;
            if (action === 'set' && dataMode !== undefined && dataMode !== 'direct' && dataMode !== 'loader') {
                throw new Error('Unknown mode.');
            }
            // The loader-wizard hint: set by step 1 (Connect), cleared by any other write.
            if (action === 'set') { wizard = data.wizard ? {ip: data.ip} : null; }
            if (action === 'restore') { wizard = null; }
            job = {state: 'running', action, step: 0, steps: nacSteps[action], ip: data.ip, mode: dataMode === 'loader' ? 'loader' : 'direct'};
        },
        'GET nacUrl': () => {
            if (job.state === 'running' && ++job.step >= job.steps) {
                job.state = 'done';
                if (job.action === 'set') {
                    nacUrl = job.mode === 'loader' ? {kind: 'loader', ip: job.ip, url: loaderUrl(job.ip)} :
                        {kind: 'bridge', ip: job.ip, url: startUrl(job.ip)};
                }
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
