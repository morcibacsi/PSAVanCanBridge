import {createSocketBridge} from './setup/socketBridge';
import {withNacCarState} from './car/nacCarState';
import {withBridgeStatus} from './setup/bridgeStatus';

// App-owned WebSocket transport. There is no page registry or loader context.
export function createPlatform(boot) {
    let pending = null;
    let disposed = false;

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
        bridge: withNacCarState(withBridgeStatus(createSocketBridge(boot.endpoint))),
        sendReport: sendReport,
        reload: function (callback) {
            boot.reload(function (error) { if (!disposed) { callback(error); } });
        },
        dispose: function () {
            disposed = true;
            if (pending) { pending(); }
        }
    };
}
