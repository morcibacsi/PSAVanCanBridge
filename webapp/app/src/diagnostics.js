export const bridgeNames = ['Device', 'System', 'HMI', 'Car', 'AIRQ', 'Navi',
    'Navigation', 'Connectivity', 'Radio', 'Media', 'MediaAudio', 'Phone', 'Privacy', 'Testing'];

function describe(error) { return error.message || String(error); }

export function collectBrowserDetails() {
    return 'Browser date: ' + new Date().toString() + '\nPage protocol: ' + location.protocol +
        '\nWebSocket: ' + typeof window.WebSocket + '\nUser agent: ' + navigator.userAgent;
}

export function collectBridgeReport(selected) {
    const lines = [];
    const members = [];
    bridgeNames.forEach(name => {
        try { lines.push(name + ': ' + typeof window[name]); }
        catch (error) { lines.push(name + ': ' + describe(error)); }
    });
    lines.push('', selected + ' member names:');
    try {
        const bridge = window[selected];
        if (bridge === null || typeof bridge === 'undefined') {
            lines.push('Not exposed to this page.');
        } else {
            for (const key in bridge) {
                members.push(key);
                if (members.length >= 200) { break; }
            }
            members.sort();
            lines.push(members.length ? members.join(', ') :
                'No enumerable names; native methods may still exist.');
        }
    } catch (error) { lines.push('Inspection failed: ' + describe(error)); }
    if (members.length >= 200) { lines.push('List limited to 200 names.'); }
    return lines.join('\n');
}

export function collectDeviceInfo() {
    const methods = ['GetCarBrand', 'GetHardwareRelease', 'GetSoftwareRelease'];
    const lines = [];
    try {
        const bridgeName = window.Device ? 'Device' : 'System';
        const bridge = window[bridgeName];
        if (!bridge) { return 'Device and System are not exposed to this page.'; }
        methods.forEach(method => {
            try {
                if (typeof bridge[method] === 'undefined') {
                    lines.push(bridgeName + '.' + method + ': not exposed');
                } else {
                    // These are the same three read-only getters as the original diagnostics.
                    lines.push(bridgeName + '.' + method + '(): ' + String(bridge[method]()));
                }
            } catch (error) { lines.push(method + ': ' + describe(error)); }
        });
    } catch (error) { return 'Device info failed: ' + describe(error); }
    return lines.join('\n');
}

export function collectBridgeSnapshot() {
    const lines = [collectBrowserDetails(), collectDeviceInfo()];
    bridgeNames.forEach(name => lines.push(collectBridgeReport(name)));
    return lines.join('\n\n');
}

export function collectCapabilities() {
    const lines = ['Browser capability inventory (not a vulnerability test)', collectBrowserDetails(), collectDeviceInfo()];
    const features = ['ArrayBuffer', 'Uint8Array', 'Float64Array', 'DataView', 'Map', 'Set',
        'WeakMap', 'Symbol', 'Proxy', 'Promise', 'Reflect', 'WebAssembly', 'Worker',
        'WebGLRenderingContext', 'SharedArrayBuffer'];
    const syntax = [
        {name: 'arrow functions', source: 'return (() => 1);'},
        {name: 'let declarations', source: 'let x = 1;'},
        {name: 'class declarations', source: 'class X {}'},
        {name: 'destructuring', source: 'var [x] = [1];'}
    ];
    features.forEach(name => {
        try { lines.push(name + ': ' + typeof window[name]); }
        catch (error) { lines.push(name + ': inaccessible'); }
    });
    syntax.forEach(probe => {
        try {
            // Parse only; never execute capability probes.
            new Function(probe.source);
            lines.push(probe.name + ': parses');
        } catch (error) { lines.push(probe.name + ': ' + (error.name || 'unavailable')); }
    });
    lines.push('appVersion: ' + navigator.appVersion, 'platform: ' + navigator.platform, 'vendor: ' + navigator.vendor);
    return lines.join('\n');
}

export function collectWrapperExport() {
    const lines = ['Factory files are not read: this browser cannot use XHR.',
        'Export includes accessible bridge/helper JavaScript wrappers only.'];
    const sources = [];
    bridgeNames.forEach(name => {
        try {
            const bridge = window[name];
            if (!bridge) { return; }
            for (const key in bridge) {
                try {
                    const value = bridge[key];
                    if (typeof value === 'function') {
                        const source = String(value);
                        if (source.indexOf('[native code]') === -1) {
                            sources.push('// ' + name + '.' + key + '\n' + source);
                        }
                    }
                } catch (error) { lines.push(name + '.' + key + ': source unavailable'); }
            }
        } catch (error) { lines.push(name + ': wrapper export failed: ' + describe(error)); }
    });
    if (typeof window.continentalGetPosition === 'function') {
        sources.push('// global continentalGetPosition\n' + String(window.continentalGetPosition));
    } else { lines.push('continentalGetPosition: not accessible as a global'); }
    lines.push('Bridge/helper JavaScript sources: ' + sources.length);
    return {kind: 'javascript-files', text: lines.join('\n'),
        files: [{name: 'navigation-wrappers.txt', text: sources.join('\n\n')}]};
}
