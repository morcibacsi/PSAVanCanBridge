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
    var checkpoint = null;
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

    // The firmware runs, but no web app is installed (new board, or updated from a
    // firmware that still had the app built in). Not a transfer problem to retry.
    function appMissing() {
        var host = endpoint.replace(/^wss?:\/\//, '').replace(/\/.*$/, '');
        var error = new Error('The web app is not installed on the bridge.');
        error.appMissing = true;
        error.updateUrl = 'http://' + host + '/update';
        return error;
    }

    // On the NAC (window.Device) the address is text to type on a phone; elsewhere
    // it is a link that opens the update page in a new tab.
    function showAppMissing(error) {
        var link;
        status.textContent = error.message + ' On a phone or computer connected to the Wi-Fi of the bridge, open ';
        if (window.Device) {
            status.appendChild(document.createTextNode(error.updateUrl));
        } else {
            link = document.createElement('a');
            link.href = error.updateUrl;
            link.target = '_blank';
            link.rel = 'noopener';
            link.style.color = '#9fd0ff';
            link.textContent = error.updateUrl;
            status.appendChild(link);
        }
        status.appendChild(document.createTextNode(' and install the release zip, then tap Retry.'));
    }

    function dispose() {
        disposed = true;
        if (pending) { pending(); }
        checkpoint = null;
        if (active) { active.dispose(); active = null; }
        if (placeholder.parentNode) { placeholder.parentNode.removeChild(placeholder); }
        retry.onclick = null;
    }

    function load(callback) {
        var socket;
        var timer;
        var reconnectTimer;
        var finished = false;
        var total = checkpoint ? checkpoint.total : 0;
        var received = checkpoint ? checkpoint.received : 0;
        var chunks = checkpoint ? checkpoint.chunks : [];
        var bundleId = checkpoint ? checkpoint.bundleId : '';
        var furthest = received;
        var stalledAttempts = 0;
        var phase = 'connecting to the bridge';
        if (disposed) { return; }
        if (busy) {
            if (typeof callback === 'function') { callback(new Error('App loading is already in progress.')); }
            return;
        }
        busy = true;
        checkpoint = null;
        if (!placeholder.parentNode) { document.body.appendChild(placeholder); }
        status.textContent = 'Connecting to the bridge...';
        bar.style.width = total ? Math.floor(received * 100 / total) + '%' : '0%';
        track.removeAttribute('aria-valuenow');
        retry.disabled = true;

        function progress() {
            return received + ' / ' + total + ' bytes';
        }

        function resetTimeout() {
            clearTimeout(timer);
            timer = setTimeout(function () {
                recover(new Error('No progress for 15 seconds.'));
            }, 15000);
        }

        function closeSocket() {
            var old = socket;
            socket = null;
            if (old) {
                old.onopen = old.onmessage = old.onerror = old.onclose = null;
                if (old.readyState < 2) {
                    try { old.close(); } catch (ignore) {}
                }
            }
        }

        function recover(error) {
            if (finished || disposed) { return; }
            clearTimeout(timer);
            closeSocket();
            if (stalledAttempts >= 5) { finish(error, true); return; }
            stalledAttempts += 1;
            var delay = Math.min(8000, 1000 * Math.pow(2, stalledAttempts - 1));
            phase = 'reconnecting to the bridge';
            status.textContent = 'Transfer interrupted' + (total ? ' at ' + Math.floor(received * 100 / total) +
                '% (' + progress() + ')' : '') + '. ' + error.message +
                ' Reconnecting in ' + (delay / 1000) + ' s (attempt ' + stalledAttempts + '/5).';
            reconnectTimer = setTimeout(connect, delay);
        }

        function finish(error, keepProgress) {
            if (finished) { return; }
            finished = true;
            clearTimeout(timer);
            clearTimeout(reconnectTimer);
            if (keepProgress && bundleId && received > 0) {
                checkpoint = {total: total, received: received, chunks: chunks, bundleId: bundleId};
            }
            chunks = [];
            pending = null;
            busy = false;
            closeSocket();
            if (disposed) { return; }
            if (error) {
                retry.disabled = false;
                if (error.appMissing) {
                    showAppMissing(error);
                } else {
                    status.textContent = 'App loading failed while ' + phase + ': ' + (error.message || String(error)) +
                        (total ? ' Received ' + progress() + '.' : '') + ' You can retry.';
                }
            }
            if (typeof callback === 'function') { callback(error || null); }
        }

        pending = function () { finish(new Error('App loading cancelled.')); };
        function connect() {
            var current;
            var awaitingHeader = true;
            if (finished || disposed) { return; }
            var url = endpoint + '?resource=app-bundle&transfer=chunks-v1';
            if (bundleId && received > 0) {
                url += '&offset=' + received + '&bundleId=' + bundleId;
            } else {
                total = received = 0;
                chunks = [];
            }
            phase = 'connecting to the bridge';
            resetTimeout();
            try {
                current = new WebSocket(url);
                socket = current;
            } catch (error) { recover(error); return; }
            function isCurrent() { return socket === current && !finished && !disposed; }
            current.onopen = function () {
                if (!isCurrent()) { return; }
                phase = 'waiting for the app';
                status.textContent = received ? 'Connected. Resuming from ' + progress() + '...' :
                    'Connected. Waiting for the app...';
                resetTimeout();
            };
            current.onmessage = function (event) {
                var reply;
                var application;
                var root;
                var cleanup;
                if (!isCurrent()) { return; }
                try {
                    if (typeof event.data !== 'string' || event.data.length > 524288) {
                        throw new Error('Invalid or oversized bridge response.');
                    }
                    if (!awaitingHeader) {
                        // The build-time JSON envelope is ASCII, so every byte
                        // boundary is also a valid complete WebSocket text message.
                        if (!event.data.length || event.data.length > 8192 || /[^\x00-\x7f]/.test(event.data) ||
                                received + event.data.length > total) {
                            throw new Error('Invalid app transfer chunk.');
                        }
                        chunks.push(event.data);
                        received += event.data.length;
                        if (received > furthest) {
                            furthest = received;
                            stalledAttempts = 0;
                        }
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
                            var nextId = reply.bundleId === undefined ? '' : reply.bundleId;
                            var offset = reply.offset === undefined ? 0 : reply.offset;
                            if (reply.ok !== true || reply.id !== 'app-bundle' || reply.type !== 'js' ||
                                    typeof reply.totalBytes !== 'number' || reply.totalBytes < 1 ||
                                    reply.totalBytes > 524288 || Math.floor(reply.totalBytes) !== reply.totalBytes ||
                                    typeof nextId !== 'string' || (nextId && !/^[a-f0-9]{32}$/.test(nextId)) ||
                                    typeof offset !== 'number' || offset < 0 || offset >= reply.totalBytes ||
                                    Math.floor(offset) !== offset) {
                                throw new Error('Invalid app transfer header.');
                            }
                            if (offset > 0 && (!bundleId || nextId !== bundleId || offset !== received ||
                                    reply.totalBytes !== total)) {
                                throw new Error('App resume offset or version does not match.');
                            }
                            if (offset === 0) {
                                received = 0;
                                chunks = [];
                            }
                            total = reply.totalBytes;
                            if (nextId !== bundleId) {
                                furthest = 0;
                                stalledAttempts = 0;
                            }
                            bundleId = nextId;
                            awaitingHeader = false;
                            phase = 'transferring the app';
                            var resumedPercent = Math.floor(received * 100 / total);
                            status.textContent = (received ? 'Resuming the app: ' : 'Transferring the app: ') +
                                resumedPercent + '% (' + progress() + ')';
                            bar.style.width = resumedPercent + '%';
                            track.setAttribute('aria-valuenow', String(resumedPercent));
                            resetTimeout();
                            return;
                        }
                    }
                    clearTimeout(timer);
                    phase = 'checking the app';
                    if (!reply || reply.ok !== true || reply.id !== 'app-bundle' || reply.type !== 'js' ||
                            typeof reply.content !== 'string') {
                        if (reply && reply.error === 'app-missing') { throw appMissing(); }
                        throw new Error(reply && reply.error || 'Invalid app response.');
                    }
                    phase = 'starting the app';
                    status.textContent = 'Transfer complete. Starting the app...';
                    application = new Function(reply.content + '\nreturn NacApplication;')();
                    if (!application || typeof application.mount !== 'function') {
                        throw new Error('The bundle has no application entry point.');
                    }
                    // Render off-document before disposing the current app.
                    root = document.createElement('div');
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
            current.onerror = function () {
                if (isCurrent()) { recover(new Error('WebSocket connection failed.')); }
            };
            current.onclose = function (event) {
                if (!isCurrent()) { return; }
                var error = new Error('Connection closed before the app arrived (code ' + event.code +
                    (event.reason ? ': ' + event.reason : '') + ').');
                // An explicit server failure is not a broken connection to retry.
                if (event.code === 1011) { finish(error); } else { recover(error); }
            };
        }
        connect();
    }

    load();
    return controller;
}(this));
