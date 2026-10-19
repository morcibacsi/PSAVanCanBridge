// The NAC start-up loader (With loader mode). It is stored verbatim in the NAC's System.Settings
// key 'L'; the loader bootstrap in URL_PSA sets the bridge host in global H and evaluates it on
// every boot. The loader shows a dark screen with three pulsing dots immediately (no white screen,
// no tap), connects to ws://<host>, evaluates the bridge's first message (the bootloader) and then
// stops retrying. The bootloader derives its endpoint from this socket's url, so the message handler
// is a regular function(e) with a direct eval(e.data) and the socket as its receiver, exactly like
// the Direct start-up page (see PORT80_HEX_APP.md). Target Qt5 WebKit 5.5: strict ES5, no
// backticks, no modern runtime APIs. CSS must be -webkit- prefixed: on the NAC the prefixed
// animation and transform work, while an unprefixed transform is ignored (device-verified).
//
// A version marker opens the stored text so the app can tell Installed from Outdated or Missing.
// Bump LOADER_VERSION and the marker together whenever LOADER_TEXT changes.
export const LOADER_KEY = 'L';
export const LOADER_VERSION = 2;
const LOADER_MARKER = '/* NACL v' + LOADER_VERSION + ' */';

export const LOADER_TEXT = [
    LOADER_MARKER,
    '(function () {',
    '    var d = document, host = (typeof H !== \'undefined\' && H) ? H : \'\', loaded = false;',
    '    d.documentElement.style.background = \'#0b0e14\';',
    '    d.body.style.cssText = \'margin:0;background:#0b0e14\';',
    '    d.body.innerHTML = \'<style>@-webkit-keyframes p{50%{opacity:1;-webkit-transform:scale(1.2)}}\' +',
    '        \'#s{position:absolute;top:50%;left:0;right:0;margin-top:-6px;text-align:center;font-size:0}\' +',
    '        \'#s i{display:inline-block;width:12px;height:12px;margin:0 6px;border-radius:6px;background:#2f7fc4;\' +',
    '        \'opacity:.25;-webkit-animation:p 1.2s infinite}#s i+i{-webkit-animation-delay:.2s}\' +',
    '        \'#s i+i+i{-webkit-animation-delay:.4s}</style><div id=s><i></i><i></i><i></i></div>\';',
    '    function connect() {',
    '        try {',
    '            var ws = new WebSocket(\'ws://\' + host);',
    '            ws.onmessage = function (e) { loaded = true; eval(e.data); };',
    '            ws.onclose = function () { if (!loaded) { setTimeout(connect, 2000); } };',
    '            ws.onerror = function () { try { ws.close(); } catch (x) {} };',
    '        } catch (x) { if (!loaded) { setTimeout(connect, 2000); } }',
    '    }',
    '    connect();',
    '}());'
].join('\n');

// The version number read from a stored loader's marker, or null when the text is missing or
// carries no recognisable marker (treated as an unknown/foreign value, never overwritten silently).
export function loaderVersion(text) {
    if (typeof text !== 'string' || !text) { return null; }
    const match = /^\/\* NACL v(\d+) \*\//.exec(text);
    return match ? Number(match[1]) : null;
}
