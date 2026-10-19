// The NAC start-up loader (With loader mode). It is stored verbatim in the NAC's System.Settings
// key 'L'; the loader bootstrap in URL_PSA sets the bridge host in global H and evaluates it on
// every boot. The loader shows a dark "Loading..." screen immediately (no white screen, no tap),
// connects to ws://<host>, evaluates the bridge's first message (the bootloader) and then stops
// retrying. The bootloader derives its endpoint from this socket's url, so the message handler is
// a regular function(e) with a direct eval(e.data) and the socket as its receiver, exactly like
// the Direct start-up page (see PORT80_HEX_APP.md). Target Qt5 WebKit 5.5: strict ES5, no
// backticks, no modern runtime APIs.
//
// A version marker opens the stored text so the app can tell Installed from Outdated or Missing.
// Bump LOADER_VERSION and the marker together whenever LOADER_TEXT changes.
export const LOADER_KEY = 'L';
export const LOADER_VERSION = 1;
const LOADER_MARKER = '/* NACL v' + LOADER_VERSION + ' */';

export const LOADER_TEXT = [
    LOADER_MARKER,
    '(function () {',
    '    var d = document, host = (typeof H !== \'undefined\' && H) ? H : \'\', loaded = false, anim, dots = 0;',
    '    d.documentElement.style.background = \'#0b0e14\';',
    '    d.body.style.background = \'#0b0e14\';',
    '    d.body.style.margin = \'0\';',
    '    d.body.innerHTML = \'<div style="position:absolute;top:50%;left:0;right:0;transform:translateY(-50%);\' +',
    '        \'text-align:center;color:#dfe6f2;font:22px system-ui,Arial">Loading<span id=nd></span></div>\';',
    '    var de = d.getElementById(\'nd\');',
    '    function tick() { dots = dots % 3 + 1; if (de) { de.textContent = new Array(dots + 1).join(\'.\'); } }',
    '    tick();',
    '    function connect() {',
    '        try {',
    '            var ws = new WebSocket(\'ws://\' + host);',
    '            ws.onmessage = function (e) { loaded = true; try { clearInterval(anim); } catch (x) {} eval(e.data); };',
    '            ws.onclose = function () { if (!loaded) { setTimeout(connect, 2000); } };',
    '            ws.onerror = function () { try { ws.close(); } catch (x) {} };',
    '        } catch (x) { if (!loaded) { setTimeout(connect, 2000); } }',
    '    }',
    '    anim = setInterval(tick, 450);',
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
