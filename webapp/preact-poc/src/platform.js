// Browser transport is WebSocket only. No promises, fetch, XHR or HTTP assets.
export function createPlatform(context) {
    let pending = null;

    function sendReport(text, callback) {
        if (pending) {
            callback(new Error('A report is already being sent.'));
            return;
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
            if (notify !== false) { callback(error, file); }
        }

        pending = function () { finish(null, null, false); };
        timer = setTimeout(function () { finish(new Error('Report timed out. Check the PC and retry.')); }, 15000);
        try {
            socket = context.services.openSocket('?report=1');
            socket.onopen = function () {
                try {
                    socket.send(JSON.stringify({kind: 'bridge-inspection', text: text}));
                } catch (error) { finish(error); }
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
    }

    function dispose() {
        if (pending) { pending(); }
    }

    context.onCleanup(dispose);
    return {sendReport: sendReport, dispose: dispose};
}
