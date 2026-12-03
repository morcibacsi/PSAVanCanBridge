import {createSocketBridge} from './setup/socketBridge';
import {withNacCarState} from './car/nacCarState';
import {withBridgeStatus} from './setup/bridgeStatus';
import {LOCAL_HOST} from './setup/loader';
import {createNacPage} from './nac/nacPage';

// How long Reload waits for the NAC app service to check the bridge for a newer app.
export const REFRESH_TIMEOUT = 65000;
// How often the app asks the NAC app service whether its own checks have fetched a newer app.
export const STATUS_INTERVAL = 30000;

// App-owned WebSocket transport. There is no page registry or loader context.
export function createPlatform(boot) {
    let pending = null;
    const refreshing = [];  // cancel functions of the refresh sockets still open
    let disposed = false;
    // Loaded from the NAC app service (nac-appserver on the NAC itself), not from the bridge.
    const local = typeof boot.endpoint === 'string' && boot.endpoint.indexOf('ws://' + LOCAL_HOST) === 0;

    // The service keeps its own copy of the app and checks the bridge for a newer one only now
    // and then; ask it to check now and wait until it has (?refresh=1&wait=1). done(reply) gets
    // its answer ({ok, result, copy, served}) or null (bridge offline, no answer, timeout).
    function refreshLocal(done) { askLocal('?refresh=1&wait=1', REFRESH_TIMEOUT, done); }
    // ?status=1: the IDs of the service's copy and of the bundle it last served, without a check.
    function statusLocal(done) { askLocal('?status=1', 5000, done); }
    function askLocal(query, timeout, done) {
        let socket;
        let finished = false;
        const timer = setTimeout(function () { finish(null); }, timeout);
        function cancel() { finish(null, true); }
        function finish(reply, silent) {
            if (finished) { return; }
            finished = true;
            clearTimeout(timer);
            if (refreshing.indexOf(cancel) >= 0) { refreshing.splice(refreshing.indexOf(cancel), 1); }
            if (socket) {
                socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                if (socket.readyState < 2) { socket.close(); }
            }
            if (!disposed && !silent) { done(reply); }
        }
        refreshing.push(cancel);
        try {
            socket = new WebSocket(boot.endpoint + query);
            socket.onmessage = function (event) {
                let reply = null;
                try { reply = JSON.parse(event.data); } catch (error) { reply = null; }
                finish(reply && typeof reply === 'object' ? reply : null);
            };
            socket.onerror = socket.onclose = function () { finish(null); };
        } catch (error) { setTimeout(function () { finish(null); }, 0); }
    }

    function sendReport(kind, text, files, callback) {
        if (disposed) { return function () {}; }
        if (pending) {
            callback(new Error('A report is already being sent.'));
            return function () {};
        }
        let socket;
        let timer;
        let finished = false;
        function finish(error, file, notify) {
            if (finished) { return; }
            finished = true;
            clearTimeout(timer);
            pending = null;
            if (socket) {
                socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                if (socket.readyState < 2) { socket.close(); }
            }
            if (!disposed && notify !== false) { callback(error, file); }
        }
        const cancel = function () { finish(null, null, false); };
        pending = cancel;
        timer = setTimeout(function () { finish(new Error('Report timed out. Check the PC and retry.')); }, 15000);
        try {
            socket = new WebSocket(boot.endpoint + '?report=1');
            socket.onopen = function () {
                try { socket.send(JSON.stringify({kind: kind, text: text, files: files})); }
                catch (error) { finish(error); }
            };
            socket.onmessage = function (event) {
                let ack;
                try {
                    if (typeof event.data !== 'string' || event.data.length > 4096) {
                        throw new Error('Invalid PC acknowledgement.');
                    }
                    ack = JSON.parse(event.data);
                    if (!ack || ack.ok !== true || typeof ack.file !== 'string') {
                        throw new Error('The PC did not confirm saving.');
                    }
                } catch (error) { finish(error); return; }
                finish(null, ack.file);
            };
            socket.onerror = function () { finish(new Error('Cannot connect to the PC. Check the server and retry.')); };
            socket.onclose = function () { finish(new Error('Connection closed before save confirmation.')); };
        } catch (error) { finish(error); }
        return cancel;
    }

    return {
        endpoint: boot.endpoint,
        // Setup commands over short-lived <endpoint>?api=1 sockets (see setup/socketBridge.js);
        // car data from the NAC's own CAN while the bridge is offline (car/nacCarState.js);
        // whether the bridge can be reached, from the replies (setup/bridgeStatus.js).
        // (the NAC's own frames only from the NAC app service: a NAC without it has none to give)
        bridge: withNacCarState(withBridgeStatus(createSocketBridge(boot.endpoint)), {frames: local}),
        // The NAC settings page, which only the NAC app service serves (nac/nacPage.js).
        nacPage: local ? createNacPage(boot.endpoint) : null,
        sendReport: sendReport,
        // stage(name), when given, hears 'checking' while the NAC app service checks the bridge.
        reload: function (callback, stage) {
            function load() { boot.reload(function (error) { if (!disposed) { callback(error); } }); }
            if (!local) { load(); return; }
            if (stage) { stage('checking'); }
            // whatever the answer (bridge offline, no answer), the reload follows
            refreshLocal(load);
        },
        // Served by the NAC app service: has a newer app arrived from the bridge since this one was
        // loaded? At the first start after a bridge update the service may still be fetching it while
        // it serves its old copy, or (Wi-Fi not up yet) fetch it only at a later retry. So: ask the
        // service to check now (and wait), then ask its status every STATUS_INTERVAL; done(true)
        // once its copy is no longer the bundle this app came from. Off the NAC service: never.
        checkForUpdate: function (done) {
            if (!local) { return; }
            const newer = reply => !!(reply && reply.ok === true && typeof reply.copy === 'string' && reply.copy &&
                typeof reply.served === 'string' && reply.served && reply.copy !== reply.served);
            function later() {
                const timer = setTimeout(function () {
                    refreshing.splice(refreshing.indexOf(stop), 1);
                    statusLocal(function (reply) { if (newer(reply)) { done(true); } else { later(); } });
                }, STATUS_INTERVAL);
                function stop() { clearTimeout(timer); }
                refreshing.push(stop);
            }
            refreshLocal(function (reply) { if (newer(reply)) { done(true); } else { later(); } });
        },
        dispose: function () {
            disposed = true;
            if (pending) { pending(); }
            refreshing.slice().forEach(function (cancel) { cancel(); });
        }
    };
}
