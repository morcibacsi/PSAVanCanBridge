(function (startupSocket) {
    'use strict';

    // Direct eval in the startup message handler retains its WebSocket receiver.
    var endpoint = startupSocket && startupSocket.url;
    if (typeof endpoint !== 'string' || !/^wss?:\/\//.test(endpoint)) {
        throw new Error('Run the bootloader from the startup WebSocket message handler.');
    }
    endpoint = endpoint.replace(/[?#].*$/, '');
    // The start-up page connects on every tap; once loaded, taps belong to the app.
    if (document.body) { document.body.onclick = null; }
    var previous = window.NacBoot;
    var active;
    var pending;
    var busy = false;
    var disposed = false;
    var placeholder = document.createElement('div');
    var status = document.createElement('p');
    var retry = document.createElement('button');
    var controller = {
        endpoint: endpoint,
        reload: load,
        dispose: dispose
    };

    placeholder.style.cssText = 'background:#17212b;color:white;font:18px sans-serif;padding:12px';
    retry.textContent = 'Retry';
    retry.style.cssText = 'font:18px sans-serif;padding:10px;min-height:44px';
    retry.onclick = function () { load(); };
    placeholder.appendChild(status);
    placeholder.appendChild(retry);
    if (!previous) {
        document.body.appendChild(placeholder);
        window.NacBoot = controller;
    }

    function dispose() {
        disposed = true;
        if (pending) { pending(); }
        if (active) { active.dispose(); active = null; }
        if (placeholder.parentNode) { placeholder.parentNode.removeChild(placeholder); }
        retry.onclick = null;
    }

    function load(callback) {
        var socket;
        var timer;
        var finished = false;
        if (disposed) { return; }
        if (busy) {
            if (typeof callback === 'function') { callback(new Error('App loading is already in progress.')); }
            return;
        }
        busy = true;
        status.textContent = 'Loading the app from the PC...';
        retry.disabled = true;

        function finish(error) {
            if (finished) { return; }
            finished = true;
            clearTimeout(timer);
            pending = null;
            busy = false;
            if (socket) {
                socket.onmessage = socket.onerror = socket.onclose = null;
                if (socket.readyState < 2) { socket.close(); }
            }
            if (disposed) { return; }
            if (error) {
                retry.disabled = false;
                status.textContent = 'App loading failed: ' + (error.message || String(error)) + ' You can retry.';
            }
            if (typeof callback === 'function') { callback(error || null); }
        }

        pending = function () { finish(new Error('App loading cancelled.')); };
        timer = setTimeout(function () { finish(new Error('PC transfer timed out.')); }, 15000);
        try {
            socket = new WebSocket(endpoint + '?resource=app-bundle');
            socket.onmessage = function (event) {
                var reply;
                var application;
                var root = document.createElement('div');
                var cleanup;
                if (finished || disposed) { return; }
                try {
                    if (typeof event.data !== 'string' || event.data.length > 524288) {
                        throw new Error('Invalid or oversized PC response.');
                    }
                    reply = JSON.parse(event.data);
                    if (!reply || reply.ok !== true || reply.id !== 'app-bundle' || reply.type !== 'js' ||
                            typeof reply.content !== 'string') {
                        throw new Error(reply && reply.error || 'Invalid app response.');
                    }
                    application = new Function(reply.content + '\nreturn NacApplication;')();
                    if (!application || typeof application.mount !== 'function') {
                        throw new Error('The bundle has no application entry point.');
                    }
                    // Render off-document before disposing the current app.
                    cleanup = application.mount(root, controller);
                    if (typeof cleanup !== 'function') { throw new Error('The app did not provide cleanup.'); }
                } catch (error) {
                    if (typeof cleanup === 'function') { cleanup(); }
                    finish(error);
                    return;
                }
                if (active) { active.dispose(); }
                if (previous) { previous.dispose(); previous = null; }
                document.body.innerHTML = '';
                document.body.style.cssText = 'margin:0;background:#17212b';
                document.body.appendChild(root);
                active = {dispose: cleanup};
                window.NacBoot = controller;
                finish(null);
            };
            socket.onerror = function () { finish(new Error('Cannot connect to the PC.')); };
            socket.onclose = function () { finish(new Error('Connection closed before the app arrived.')); };
        } catch (error) { finish(error); }
    }

    load();
    return controller;
}(this));
