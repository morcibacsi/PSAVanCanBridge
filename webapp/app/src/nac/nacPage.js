// The NAC settings page: a page of nac-uart-manager (its webapp-nac) for the apps it installs on
// the NAC, served by the NAC app service (nac-appserver, ws://127.0.0.1:18300) next to this app.
// Only an app loaded from that service offers it (platform.nacPage). The contract is in
// nac-uart-manager's NAC_SETTINGS_PLAN.md, "Opening it and going back":
// - GET nacpage.json over ?api=1: {title, api: 1, size, id}, or an error when the service has no page;
// - the page over a ?nacpage=1 socket with the app bundle's chunks-v1 transfer (metadata, then text
//   chunks of at most 8192 bytes, resumable by offset and bundleId);
// - the page runs in an iframe and talks to the service itself; its Back posts 'nac-close'.
import {createSocketBridge} from '../setup/socketBridge';

export const PAGE_API = 1;
export const PAGE_LIMIT = 131072;    // nac-appserver's and webapp-nac's limit
export const CHUNK_LIMIT = 8192;
export const PAGE_TIMEOUT = 15000;
// Broken transfers are resumed where they stopped this many times (a read only, safe to repeat).
export const PAGE_RESUMES = 2;

const ID = /^[0-9a-f]{32}$/;
const isCount = value => typeof value === 'number' && value % 1 === 0 && value >= 0;

// The nacpage.json answer, checked: {title, id, size}, or null when it isn't one this app can open.
export function readPageInfo(data) {
    if (!data || typeof data !== 'object' || data.api !== PAGE_API || typeof data.id !== 'string' || !ID.test(data.id) ||
        !isCount(data.size) || data.size < 1 || data.size > PAGE_LIMIT) {
        return null;
    }
    const title = typeof data.title === 'string' && /^[ -~]{1,16}$/.test(data.title) ? data.title : 'NAC';
    return {title, id: data.id, size: data.size};
}

// The iframe's document: the page in a <script>. A page that could end that element early is refused.
export function pageDocument(page) {
    if (/<\/script/i.test(page)) {
        throw new Error('The NAC page cannot be shown (it contains "</script").');
    }
    return '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>' +
        '<body style="margin:0;background:#17212b"><script>' + page + '</scr' + 'ipt></body></html>';
}

// options: {WebSocket, timeout} for tests.
export function createNacPage(endpoint, options) {
    const settings = options || {};
    const Socket = settings.WebSocket || window.WebSocket;
    const timeout = settings.timeout || PAGE_TIMEOUT;
    const api = createSocketBridge(endpoint, {WebSocket: Socket, timeout});
    return {
        // done(info) with readPageInfo's answer, null when there is no page. Returns cancel.
        check(done) {
            return api.request('GET', 'nacpage.json', null, (error, data) => done(error ? null : readPageInfo(data)));
        },
        // done(error, text): the whole page. Returns cancel (done is then not called).
        load(done) {
            let socket = null;
            let timer = null;
            let finished = false;
            let meta = false;
            let chunks = [];
            let received = 0;
            let total = 0;
            let pageId = '';
            let resumes = 0;
            function stop() {
                clearTimeout(timer);
                if (socket) {
                    socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                    if (socket.readyState < 2) { try { socket.close(); } catch (problem) { /* already closing */ } }
                }
                socket = null;
            }
            function finish(error, text, notify) {
                if (finished) { return; }
                finished = true;
                stop();
                chunks = [];
                if (notify !== false) { done(error, text); }
            }
            function take(data) {
                if (typeof data !== 'string') { throw new Error('Invalid NAC page data.'); }
                if (!meta) {
                    let reply = null;
                    try { reply = JSON.parse(data); } catch (error) { reply = null; }
                    if (!reply || reply.ok !== true) {
                        throw new Error(reply && typeof reply.error === 'string' ?
                            'The NAC page is not available: ' + reply.error.slice(0, 200) : 'The NAC page is not available.');
                    }
                    const offset = reply.offset === undefined ? 0 : reply.offset;
                    if (reply.transfer !== 'chunks-v1' || !isCount(reply.totalBytes) || reply.totalBytes < 1 ||
                            reply.totalBytes > PAGE_LIMIT || !isCount(offset) || offset >= reply.totalBytes ||
                            typeof reply.bundleId !== 'string' || !ID.test(reply.bundleId)) {
                        throw new Error('Invalid NAC page transfer.');
                    }
                    if (offset !== received || (received > 0 && (reply.bundleId !== pageId || reply.totalBytes !== total))) {
                        throw new Error('The NAC page changed while it was loading. Try again.');
                    }
                    pageId = reply.bundleId;
                    total = reply.totalBytes;
                    meta = true;
                    return;
                }
                if (!data.length || data.length > CHUNK_LIMIT || /[^\x09\x0a\x0d\x20-\x7e]/.test(data) ||
                        received + data.length > total) {
                    throw new Error('Invalid NAC page data.');
                }
                chunks.push(data);
                received += data.length;
                if (received === total) { finish(null, chunks.join('')); }
            }
            // The socket closed before the page was complete: resume, or give up.
            function ended() {
                if (finished) { return; }
                stop();
                if (meta && received > 0 && resumes < PAGE_RESUMES) {
                    resumes += 1;
                    connect();
                    return;
                }
                finish(new Error(meta ? 'The NAC page transfer broke off. Try again.' : 'Cannot connect to the NAC app service.'));
            }
            function connect() {
                meta = false;
                let url = endpoint + '?nacpage=1';
                if (received > 0) { url += '&offset=' + received + '&bundleId=' + pageId; }
                timer = setTimeout(() => finish(new Error('The NAC page did not arrive in time.')), timeout);
                try { socket = new Socket(url); } catch (error) {
                    setTimeout(() => finish(new Error('Cannot connect to the NAC app service.')), 0);
                    return;
                }
                socket.onmessage = event => {
                    try { take(event.data); } catch (error) { finish(error); }
                };
                socket.onerror = socket.onclose = ended;
            }
            connect();
            return () => finish(null, null, false);
        }
    };
}
