// Firmware and web app update. The bridge has its own update page (/update, data/update.html
// in the firmware), which works even when no web app is installed: it installs the web app
// from the release zip first and the firmware last, with one restart. Setup only opens it.
import {LOCAL_HOST} from './loader.js';
import {endpointIp} from './nacUrl.js';

export const UPDATE_PATH = '/update';

// http(s)://host[:port]/update on the bridge, for the app's ws(s)://host[:port]/path endpoint.
// An app served by the NAC app service (ws://127.0.0.1:18300) was not loaded from the bridge,
// so the bridge's host comes from the loader bootstrap's global H instead. Hex IPv4 hosts
// (0xc0a86401, as the NAC start pages use) are shown dotted.
export function updateUrl(endpoint, win) {
    let target = typeof endpoint === 'string' ? endpoint : '';
    if (target.indexOf('ws://' + LOCAL_HOST) === 0) {
        target = win && typeof win.H === 'string' && win.H ? 'ws://' + win.H : '';
    }
    const match = /^ws(s?):\/\/([^/?#]+)/i.exec(target);
    if (!match) { return null; }
    const host = match[2].indexOf(':') < 0 && endpointIp('ws://' + match[2]) || match[2];
    return 'http' + match[1].toLowerCase() + '://' + host + UPDATE_PATH;
}

// Why the update page cannot be opened here, or '' when it can.
export function updateBlocker(win, bridge) {
    if (bridge.demo) { return 'Not available in the demo preview.'; }
    const url = updateUrl(bridge.endpoint, win);
    if (!url) { return 'The bridge address is unknown.'; }
    if (win.Device) { return 'The NAC cannot pick files. On a phone or computer on the bridge\'s network, open ' + url + '.'; }
    return '';
}

// Opens the update page in a new tab, or here when the browser blocks that.
export function openUpdatePage(win, endpoint) {
    const url = updateUrl(endpoint, win);
    if (!url) { return; }
    // No 'noopener' feature: with it window.open always returns null, which would look like a
    // blocked tab and navigate this page as well. The opener link is cut by hand instead.
    const opened = win.open ? win.open(url, '_blank') : null;
    if (opened) {
        try { opened.opener = null; } catch (error) { /* cross-origin already */ }
    } else {
        win.location.href = url;
    }
}
