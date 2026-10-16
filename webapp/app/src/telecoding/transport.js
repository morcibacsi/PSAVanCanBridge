// Command channel to the bridge's diagnostic WebSocket (`ws://<bridge>/ws`), ported from
// data/telecoding.html. One text command at a time, answered by one text reply. No UI code,
// no Promises: every operation reports through a node-style `done(error, value)` callback.

export const DEFAULT_URL = 'ws://192.168.100.1/ws';

// Diagnostic socket on the host the app came from, like the original page's
// 'ws://' + location.host + '/ws'. On the NAC the page is a data: URL, so the host comes
// from the app's WebSocket endpoint; a plain http(s) page uses its own location.
// Falls back to DEFAULT_URL when neither names a host (file:// preview).
export function defaultBridgeUrl(endpoint, location) {
    const app = /^(wss?):\/\/([^/?#]+)/i.exec(endpoint || '');
    if (app) { return app[1].toLowerCase() + '://' + app[2] + '/ws'; }
    if (location && /^https?:$/.test(location.protocol) && location.host) {
        return (location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/ws';
    }
    return DEFAULT_URL;
}
export const COMMAND_TIMEOUT = 5000;
export const CONNECT_TIMEOUT = 10000;

// Opens the socket and calls `done(error, link)` once. Options (all optional):
// WebSocket (constructor, for tests), onLog(direction, text) with '>' sent, '<' received and
// '!' events, onClose() when an open link drops.
// link.send(command, done, logText) queues behind nothing: a second send while one is pending
// fails immediately, because the bridge answers strictly in order. logText replaces the
// command in the log (for unlock responses).
export function openLink(url, options, done) {
    const Socket = options.WebSocket || window.WebSocket;
    const log = options.onLog || function () {};
    let socket = null;
    let opened = false;
    let closed = false;
    let pending = null;
    let connectTimer = null;

    function finishPending(error, reply) {
        if (!pending) { return; }
        const callback = pending.done;
        clearTimeout(pending.timer);
        pending = null;
        callback(error, reply);
    }
    function shutdown(reason) {
        if (closed) { return; }
        closed = true;
        clearTimeout(connectTimer);
        if (socket) {
            socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
            if (socket.readyState < 2) { try { socket.close(); } catch (error) { /* already closing */ } }
        }
        log('!', reason);
        finishPending(new Error(reason));
        if (!opened) { done(new Error(reason)); }
        else if (options.onClose) { options.onClose(); }
    }

    const link = {
        url,
        isOpen: () => opened && !closed,
        send(command, callback, logText) {
            if (!opened || closed) { callback(new Error('Not connected to the bridge.')); return; }
            if (pending) { callback(new Error('Another command is still waiting for its reply.')); return; }
            pending = {done: callback, timer: setTimeout(() => {
                log('!', 'Timeout waiting for reply to ' + (logText || command));
                finishPending(new Error('Timeout waiting for the bridge.'));
            }, options.timeout || COMMAND_TIMEOUT)};
            log('>', logText || command);
            try { socket.send(command); } catch (error) { finishPending(new Error('Could not send to the bridge.')); }
        },
        close() { shutdown('Disconnected.'); }
    };

    try { socket = new Socket(url); } catch (error) { closed = true; done(new Error('Invalid bridge WebSocket URL.')); return link; }
    connectTimer = setTimeout(() => shutdown('Connection timed out.'), options.connectTimeout || CONNECT_TIMEOUT);
    socket.onopen = () => {
        if (closed) { return; }
        clearTimeout(connectTimer);
        opened = true;
        log('!', 'Connected to ' + url);
        done(null, link);
    };
    socket.onmessage = event => {
        const reply = typeof event.data === 'string' ? event.data.replace(/[\r\n]+/g, '') : '';
        log('<', reply);
        // Unsolicited messages are logged and otherwise ignored.
        finishPending(null, reply);
    };
    socket.onerror = () => shutdown(opened ? 'Connection error.' : 'Cannot connect to the bridge.');
    socket.onclose = () => shutdown(opened ? 'Connection closed by the bridge.' : 'Cannot connect to the bridge.');
    return link;
}
