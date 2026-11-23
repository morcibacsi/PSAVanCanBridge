// Whether the bridge can be reached, from the replies of the calls the app makes anyway
// (no requests of its own). A reply from the bridge means it is there; "bridge-offline"
// (the NAC app service has no bridge, or can't reach it) or no connection at all (the app
// was loaded from the bridge and Wi-Fi is gone) means it isn't. Other errors (a refused
// command, a slow reply) say nothing about it. Home disables the pages that only work
// with the bridge while it is offline (App.jsx, HomePage.jsx).
export const OFFLINE_ERRORS = ['bridge-offline', 'Cannot connect to the bridge.'];
// Answered by the NAC app service itself, never the bridge: a reply says nothing about it.
export const LOCAL_PATHS = ['canframes.json'];

export function withBridgeStatus(bridge) {
    let online = null;  // null until a reply says
    const listeners = [];

    function set(value) {
        if (online === value) { return; }
        online = value;
        listeners.slice().forEach(listener => listener(value));
    }

    const wrapped = {};
    for (const key in bridge) {
        if (Object.prototype.hasOwnProperty.call(bridge, key)) { wrapped[key] = bridge[key]; }
    }
    wrapped.request = (method, path, data, done) => bridge.request(method, path, data, (error, value) => {
        if (LOCAL_PATHS.indexOf(path) < 0) {
            if (!error) { set(true); } else if (OFFLINE_ERRORS.indexOf(error.message) >= 0) { set(false); }
        }
        done(error, value);
    });
    // true, false, or null (not known yet)
    wrapped.online = () => online;
    // listener(online) on every change; returns the unsubscribe function
    wrapped.onStatus = listener => {
        listeners.push(listener);
        return () => {
            const at = listeners.indexOf(listener);
            if (at >= 0) { listeners.splice(at, 1); }
        };
    };
    return wrapped;
}
