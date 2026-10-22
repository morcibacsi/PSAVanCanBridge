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
    var track = document.createElement('div');
    var bar = document.createElement('div');
    var retry = document.createElement('button');
    var controller = {
        endpoint: endpoint,
        reload: load,
        dispose: dispose
    };

    placeholder.style.cssText = 'position:fixed;top:12px;left:12px;right:12px;z-index:2147483647;background:#17212b;color:white;font:18px sans-serif;padding:12px;border:1px solid #4aa3f0';
    track.style.cssText = 'height:12px;background:#344454;margin:12px 0';
    bar.style.cssText = 'height:12px;width:0;background:#4aa3f0';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', 'App transfer');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.appendChild(bar);
    retry.textContent = 'Retry';
    retry.style.cssText = 'font:18px sans-serif;padding:10px;min-height:44px';
    retry.onclick = function () { load(); };
    placeholder.appendChild(status);
    placeholder.appendChild(track);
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
        var total = 0;
        var received = 0;
        var chunks = [];
        var phase = 'connecting to the bridge';
        if (disposed) { return; }
        if (busy) {
            if (typeof callback === 'function') { callback(new Error('App loading is already in progress.')); }
            return;
        }
        busy = true;
        if (!placeholder.parentNode) { document.body.appendChild(placeholder); }
        status.textContent = 'Connecting to the bridge...';
        bar.style.width = '0%';
        track.removeAttribute('aria-valuenow');
        retry.disabled = true;

        function progress() {
            return received + ' / ' + total + ' bytes';
        }

        function resetTimeout() {
            clearTimeout(timer);
            timer = setTimeout(function () {
                finish(new Error('No progress for 15 seconds.'));
            }, 15000);
        }

        function finish(error) {
            if (finished) { return; }
            finished = true;
            clearTimeout(timer);
            chunks = [];
            pending = null;
            busy = false;
            if (socket) {
                socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                if (socket.readyState < 2) { socket.close(); }
            }
            if (disposed) { return; }
            if (error) {
                retry.disabled = false;
                status.textContent = 'App loading failed while ' + phase + ': ' +
                    (error.message || String(error)) + (total ? ' Received ' + progress() + '.' : '') + ' You can retry.';
            }
            if (typeof callback === 'function') { callback(error || null); }
        }

        pending = function () { finish(new Error('App loading cancelled.')); };
        resetTimeout();
        try {
            socket = new WebSocket(endpoint + '?resource=app-bundle&transfer=chunks-v1');
            socket.onopen = function () {
                phase = 'waiting for the app';
                status.textContent = 'Connected. Waiting for the app...';
                resetTimeout();
            };
            socket.onmessage = function (event) {
                var reply;
                var application;
                var root = document.createElement('div');
                var cleanup;
                if (finished || disposed) { return; }
                try {
                    if (typeof event.data !== 'string' || event.data.length > 524288) {
                        throw new Error('Invalid or oversized bridge response.');
                    }
                    if (total) {
                        // The build-time JSON envelope is ASCII, so every byte
                        // boundary is also a valid complete WebSocket text message.
                        if (!event.data.length || event.data.length > 8192 || /[^\x00-\x7f]/.test(event.data) ||
                                received + event.data.length > total) {
                            throw new Error('Invalid app transfer chunk.');
                        }
                        chunks.push(event.data);
                        received += event.data.length;
                        var percent = Math.floor(received * 100 / total);
                        status.textContent = 'Transferring the app: ' + percent + '% (' + progress() + ')';
                        bar.style.width = percent + '%';
                        track.setAttribute('aria-valuenow', String(percent));
                        resetTimeout();
                        if (received < total) { return; }
                        phase = 'checking the app';
                        reply = JSON.parse(chunks.join(''));
                        chunks = [];
                    } else {
                        reply = JSON.parse(event.data);
                        if (reply && reply.transfer === 'chunks-v1') {
                            if (reply.ok !== true || reply.id !== 'app-bundle' || reply.type !== 'js' ||
                                    typeof reply.totalBytes !== 'number' || reply.totalBytes < 1 ||
                                    reply.totalBytes > 524288 || Math.floor(reply.totalBytes) !== reply.totalBytes) {
                                throw new Error('Invalid app transfer header.');
                            }
                            total = reply.totalBytes;
                            phase = 'transferring the app';
                            status.textContent = 'Transferring the app: 0% (' + progress() + ')';
                            track.setAttribute('aria-valuenow', '0');
                            resetTimeout();
                            return;
                        }
                    }
                    clearTimeout(timer);
                    phase = 'checking the app';
                    if (!reply || reply.ok !== true || reply.id !== 'app-bundle' || reply.type !== 'js' ||
                            typeof reply.content !== 'string') {
                        throw new Error(reply && reply.error || 'Invalid app response.');
                    }
                    phase = 'starting the app';
                    status.textContent = 'Transfer complete. Starting the app...';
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
            socket.onerror = function () { finish(new Error('WebSocket connection failed.')); };
            socket.onclose = function (event) {
                finish(new Error('Connection closed before the app arrived (code ' + event.code +
                    (event.reason ? ': ' + event.reason : '') + ').'));
            };
        } catch (error) { finish(error); }
    }

    load();
    return controller;
}(this));
