// The NAC loader lives in the native System.Settings key/value store. This module is the only
// place that touches it: it installs the loader, reads it back to verify, reports its version and
// removes it. All of that happens only on the NAC and only on explicit taps in Setup -> NAC app
// (see webapp/AGENTS.md for the authorized native-call scope).
//
// System.Settings.Save() is debounced on the device, so after a write or a remove we wait a short
// settle time and then read the value back before trusting it (the research saw a tight
// write+Save/remove+Save burst race the flush). Methods are invoked as members so the native
// receiver is preserved, and nothing here throws to the caller: outcomes arrive through done.
import {LOADER_KEY, LOADER_TEXT, LOADER_VERSION, loaderVersion} from './loader';

export const SETTLE_MS = 1500;
const noop = () => {};

// The native System.Settings bridge when the page runs on the NAC, otherwise null (PC preview,
// phones and computers that opened the bridge's page have no native bridges).
export function nativeSettings() {
    const system = typeof window !== 'undefined' ? window.System : null;
    const settings = system && system.Settings;
    return settings && typeof settings.SetValue === 'function' && typeof settings.Value === 'function' ? settings : null;
}

// status: 'installed' (current version), 'outdated' (an older or unrecognised loader) or 'missing'.
function classify(text) {
    if (typeof text !== 'string' || text === '') { return {status: 'missing', version: null}; }
    const version = loaderVersion(text);
    return {status: version === LOADER_VERSION ? 'installed' : 'outdated', version: version};
}

// store = createLoaderStore(settings, {settle}). settings is the native bridge or a test double
// exposing SetValue/Value/Save?/Remove. Each method calls done(error, info) once and returns a
// cancel function; a cancelled call never calls done.
export function createLoaderStore(settings, options) {
    const settle = options && typeof options.settle === 'number' ? options.settle : SETTLE_MS;
    function value() { return settings.Value(LOADER_KEY); }
    function save() { if (typeof settings.Save === 'function') { settings.Save(); } }
    // Read and classify the stored loader. Synchronous, but keeps the cancel/callback shape.
    function read(done) {
        let text;
        try { text = value(); } catch (error) { done(error); return noop; }
        const info = classify(text);
        info.length = typeof text === 'string' ? text.length : 0;
        done(null, info);
        return noop;
    }
    // Write the loader, let the save settle, then verify by reading it back.
    function install(done) {
        try { settings.SetValue(LOADER_KEY, LOADER_TEXT); save(); } catch (error) { done(error); return noop; }
        let timer = setTimeout(() => {
            timer = null;
            let text;
            try { text = value(); } catch (error) { done(error); return; }
            if (text !== LOADER_TEXT) {
                done(new Error('The NAC did not store the loader. Try again.'));
                return;
            }
            done(null, {status: 'installed', version: LOADER_VERSION, length: text.length});
        }, settle);
        return () => { if (timer) { clearTimeout(timer); timer = null; } };
    }
    // Remove the loader, let the save settle, then confirm it is gone.
    function remove(done) {
        try {
            if (typeof settings.Remove === 'function') { settings.Remove(LOADER_KEY); }
            else { settings.SetValue(LOADER_KEY, ''); }
            save();
        } catch (error) { done(error); return noop; }
        let timer = setTimeout(() => {
            timer = null;
            let text;
            try { text = value(); } catch (error) { done(error); return; }
            if (text) {
                done(new Error('The NAC still holds the loader. Try again.'));
                return;
            }
            done(null, {status: 'missing', version: null, length: 0});
        }, settle);
        return () => { if (timer) { clearTimeout(timer); timer = null; } };
    }
    return {read: read, install: install, remove: remove};
}
