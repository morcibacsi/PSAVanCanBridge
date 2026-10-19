// NAC start-up URL (zone 0110, URL_PSA) as the bridge firmware writes it: a data: page that opens
// a WebSocket to the bridge's hexadecimal IPv4 host on every tap and evaluates the bootloader it
// sends. Tap-to-load leaves no white screen when Wi-Fi was not up yet (a tap simply tries again);
// automatic retry does not fit in 100 bytes. The bootloader clears the tap handler. Keep it byte
// for byte equal to the firmware's builder; the preview shows exactly this text.
export const URL_LIMIT = 100;
export const FACTORY_URL = 'file:///usr/share/brw/local/index.html';
export const DEFAULT_AP_IP = '192.168.100.1';

// 'a.b.c.d' in decimal without leading zeros, or null.
export function parseIp(text) {
    const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*$/.exec(typeof text === 'string' ? text : '');
    if (!m) { return null; }
    const parts = m.slice(1).map(part => /^(0|[1-9]\d*)$/.test(part) ? Number(part) : -1);
    return parts.every(n => n >= 0 && n <= 255) ? parts : null;
}
// Inline validation text for a typed address; '' when usable.
export function ipError(text) {
    if (!text || !String(text).trim()) { return 'Enter the bridge\'s IPv4 address, for example 192.168.1.50.'; }
    const parts = parseIp(text);
    if (!parts) { return 'Use four numbers from 0 to 255 separated by dots, for example 192.168.1.50.'; }
    if (parts[0] === 0 || parts[0] === 127 || parts[0] >= 224) { return 'This is not an address the NAC can reach.'; }
    return '';
}
// 192.168.100.1 -> 0xc0a86401 (always eight lowercase hex digits).
export function hexHost(ip) {
    const parts = parseIp(ip);
    if (!parts) { return null; }
    return '0x' + parts.map(n => (n < 16 ? '0' : '') + n.toString(16)).join('');
}
export function startUrl(ip) {
    const host = hexHost(ip);
    return host ? 'data:text/html,<body onclick=new(WebSocket)(\'ws://' + host + '\').onmessage=function(e){eval(e.data)}>' : null;
}
// The loader bootstrap (With loader mode): it runs on load, sets the bridge host in global H and
// evaluates the loader stored in the NAC's System.Settings key 'L', which shows a Loading screen
// and connects to ws://<host> itself. 76 bytes. Keep it byte for byte equal to the firmware's
// BuildLoaderUrl; the preview shows exactly this text.
export function loaderUrl(ip) {
    const host = hexHost(ip);
    return host ? 'data:text/html,<body onload=H=\'' + host + '\';eval(System.Settings.Value(\'L\'))>' : null;
}
// The bridge's IPv4 address as the NAC reaches it, derived from the WebSocket endpoint the app
// was loaded from (ws://0x<hex>/... through the start-up page, or a dotted host). Returns dotted
// IPv4 or null. On the NAC this is the address the loader wizard should preselect, since it is by
// definition an address the NAC can reach the bridge at.
export function endpointIp(endpoint) {
    const m = /^wss?:\/\/([^/:?#]+)/i.exec(typeof endpoint === 'string' ? endpoint : '');
    if (!m) { return null; }
    const host = m[1];
    const hex = /^0x([0-9a-f]{8})$/i.exec(host);
    if (hex) {
        return [0, 2, 4, 6].map(i => parseInt(hex[1].slice(i, i + 2), 16)).join('.');
    }
    const parts = parseIp(host);
    return parts ? parts.join('.') : null;
}
// UTF-8 byte count (the URL is ASCII, so this equals its length).
export function byteLength(text) {
    return unescape(encodeURIComponent(text)).length;
}
