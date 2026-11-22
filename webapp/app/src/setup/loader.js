// The NAC start-up loader (With loader mode). It is stored verbatim in the NAC's System.Settings
// key 'L'; the loader bootstrap in URL_PSA sets the bridge host in global H and evaluates it on
// every boot. The loader shows a dark screen with three pulsing dots immediately (no white screen,
// no tap) and evaluates the first message (the bootloader) of the first server that sends one.
//
// v4 tries two servers in turn: first the NAC's own app service on ws://127.0.0.1:18300 (rooted
// NACs only; it serves a local copy of the app), then the bridge at ws://<H>. On a stock NAC
// nothing listens on the local port, so that attempt is refused at once and the bridge follows
// without a delay. A local service with no app copy closes the socket without a message, which
// also moves on to the bridge. An attempt fails when the socket fails or closes, the bootloader
// throws, or no message arrives in time: 2 s locally, 10 s from the bridge. The browser has no
// timeout of its own, and a socket left half-open (the bridge reset or the Wi-Fi dropped after
// connecting) never closes. After both fail, the round starts again 2 s later.
//
// The bootloader derives its endpoint from this socket's url, so the message handler
// is a regular function(e) with a direct eval(e.data) and the socket as its receiver, exactly like
// the Direct start-up page (see PORT80_HEX_APP.md). Target Qt5 WebKit 5.5: strict ES5, no
// backticks, no modern runtime APIs. CSS must be -webkit- prefixed: on the NAC the prefixed
// animation and transform work, while an unprefixed transform is ignored (device-verified).
//
// A version marker opens the stored text so the app can tell Installed from Outdated or Missing.
// Bump LOADER_VERSION and the marker together whenever LOADER_TEXT changes.
export const LOADER_KEY = 'L';
export const LOADER_VERSION = 4;
// The NAC app service's address. Port 18300 is free on the NAC (checked 2026-11-22), below the
// kernel's ephemeral range (32768-61000), and the NAC firewall accepts everything on lo.
export const LOCAL_HOST = '127.0.0.1:18300';
const LOADER_MARKER = '/* NACL v' + LOADER_VERSION + ' */';

export const LOADER_TEXT = [
    LOADER_MARKER,
    '(function () {',
    '    var d = document, host = (typeof H !== \'undefined\' && H) ? H : \'\';',
    '    var hosts = [\'' + LOCAL_HOST + '\', host], waits = [2000, 10000];',
    '    d.documentElement.style.background = \'#0b0e14\';',
    '    d.body.style.cssText = \'margin:0;background:#0b0e14\';',
    '    d.body.innerHTML = \'<style>@-webkit-keyframes p{50%{opacity:1;-webkit-transform:scale(1.2)}}\' +',
    '        \'#s{position:absolute;top:50%;left:0;right:0;margin-top:-6px;text-align:center;font-size:0}\' +',
    '        \'#s i{display:inline-block;width:12px;height:12px;margin:0 6px;border-radius:6px;background:#2f7fc4;\' +',
    '        \'opacity:.25;-webkit-animation:p 1.2s infinite}#s i+i{-webkit-animation-delay:.2s}\' +',
    '        \'#s i+i+i{-webkit-animation-delay:.4s}</style><div id=s><i></i><i></i><i></i></div>\';',
    '    function connect(n) {',
    '        var ws, done = false, timer = setTimeout(retry, waits[n]);',
    '        function retry() {',
    '            if (done) { return; }',
    '            done = true;',
    '            clearTimeout(timer);',
    '            if (ws) {',
    '                ws.onmessage = ws.onclose = ws.onerror = null;',
    '                try { ws.close(); } catch (x) {}',
    '            }',
    '            if (n === 0) { connect(1); } else { setTimeout(function () { connect(0); }, 2000); }',
    '        }',
    '        try {',
    '            ws = new WebSocket(\'ws://\' + hosts[n]);',
    '            ws.onmessage = function (e) {',
    '                if (done) { return; }',
    '                clearTimeout(timer);',
    '                try { eval(e.data); done = true; } catch (x) { retry(); }',
    '            };',
    '            ws.onclose = retry;',
    '            ws.onerror = retry;',
    '        } catch (x) { retry(); }',
    '    }',
    '    connect(0);',
    '}());'
].join('\n');

// The version number read from a stored loader's marker, or null when the text is missing or
// carries no recognisable marker (treated as an unknown/foreign value, never overwritten silently).
export function loaderVersion(text) {
    if (typeof text !== 'string' || !text) { return null; }
    const match = /^\/\* NACL v(\d+) \*\//.exec(text);
    return match ? Number(match[1]) : null;
}
