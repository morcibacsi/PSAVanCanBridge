// App bridge (Setup and Dashboard) over the app's own WebSocket endpoint (the bootloader's `boot.endpoint`).
// Each request opens a short-lived socket at `<endpoint>?api=1`, sends one JSON message
// {method, path, data} and expects one reply {ok: true, data} or {ok: false, error}; the
// server then closes the socket. The ESP32 firmware forwards the commands to the same
// handlers as its HTTP API; the PC test server answers only the reads (GET config.json,
// time, carstate.json and fuel_tracker.json).
// Nothing is retried: reboot, VIN reads and fuel-history deletion have side effects.
export const REQUEST_TIMEOUT = 15000;
export const MAX_REPLY = 65536;

export function createSocketBridge(endpoint, options) {
    const settings = options || {};
    const Socket = settings.WebSocket || window.WebSocket;
    const timeout = settings.timeout || REQUEST_TIMEOUT;
    return {
        demo: false,
        // The firmware update posts to the same host over HTTP (see firmwareUpdate.js).
        endpoint,
        request(method, path, data, done) {
            let socket = null;
            let finished = false;
            let replied = false;
            function finish(error, value, notify) {
                if (finished) { return; }
                finished = true;
                clearTimeout(timer);
                if (socket) {
                    socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                    if (socket.readyState < 2) { try { socket.close(); } catch (problem) { /* already closing */ } }
                }
                if (notify !== false) { done(error, value); }
            }
            const timer = setTimeout(() => finish(new Error('The bridge did not answer in time.')), timeout);
            try { socket = new Socket(endpoint + '?api=1'); } catch (error) {
                // Report asynchronously, like every other outcome.
                setTimeout(() => finish(new Error('Cannot connect to the bridge.')), 0);
                return () => finish(null, null, false);
            }
            socket.onopen = () => {
                try { socket.send(JSON.stringify({method, path, data: typeof data === 'undefined' ? null : data})); }
                catch (error) { finish(new Error('Could not send the request to the bridge.')); }
            };
            socket.onmessage = event => {
                if (replied) { return; }
                replied = true;
                let reply;
                try {
                    if (typeof event.data !== 'string' || event.data.length > MAX_REPLY) { throw new Error(); }
                    reply = JSON.parse(event.data);
                } catch (error) { finish(new Error('Invalid reply from the bridge.')); return; }
                if (!reply || reply.ok !== true) {
                    finish(new Error(reply && typeof reply.error === 'string' ? reply.error.slice(0, 200) :
                        'The bridge refused the request.'));
                    return;
                }
                finish(null, typeof reply.data === 'undefined' ? null : reply.data);
            };
            socket.onerror = () => finish(new Error('Cannot connect to the bridge.'));
            socket.onclose = () => finish(new Error('The connection closed before the bridge answered.'));
            return () => finish(null, null, false);
        }
    };
}
