// Unit tests for opening the bridge's update page (app/src/setup/firmwareUpdate.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import {updateUrl, updateBlocker, openUpdatePage} from './src/setup/firmwareUpdate.js';

test('The update page URL is the app endpoint host over HTTP', () => {
    assert.equal(updateUrl('ws://192.168.100.1/'), 'http://192.168.100.1/update');
    assert.equal(updateUrl('ws://192.168.100.1'), 'http://192.168.100.1/update');
    assert.equal(updateUrl('WSS://bridge.local:8443/a?x=1'), 'https://bridge.local:8443/update');
    // Hex hosts of the NAC start pages are shown dotted; a port is kept as it is.
    assert.equal(updateUrl('ws://0xc0a86401/a'), 'http://192.168.100.1/update');
    assert.equal(updateUrl('ws://192.168.1.5:8080/'), 'http://192.168.1.5:8080/update');
    for (const bad of ['', null, undefined, 'http://bridge/', 'data:text/html,x']) { assert.equal(updateUrl(bad), null); }
});

test('An app served by the NAC app service points to the bridge named by the loader (H)', () => {
    const local = 'ws://127.0.0.1:18300/';
    assert.equal(updateUrl(local, {H: '0xc0a8640f'}), 'http://192.168.100.15/update');
    assert.equal(updateUrl(local, {H: '192.168.4.1'}), 'http://192.168.4.1/update');
    assert.equal(updateUrl(local, {}), null);
    assert.equal(updateUrl(local), null);
    assert.match(updateBlocker({Device: {}, H: '0xc0a8640f'}, {demo: false, endpoint: local}),
        /open http:\/\/192\.168\.100\.15\/update\./);
    assert.match(updateBlocker({Device: {}}, {demo: false, endpoint: local}), /address is unknown/);
});

test('The update page is not opened on the NAC, in the demo or without an address', () => {
    const bridge = {demo: false, endpoint: 'ws://192.168.100.1/'};
    assert.equal(updateBlocker({}, bridge), '');
    assert.match(updateBlocker({Device: {}}, bridge), /NAC cannot pick files.*open http:\/\/192\.168\.100\.1\/update\./);
    assert.match(updateBlocker({}, {demo: true}), /demo/);
    assert.match(updateBlocker({}, {demo: false, endpoint: ''}), /address is unknown/);
});

test('The update page opens in a new tab, or here when that is blocked', () => {
    const opened = [];
    const tab = {opener: 'app'};
    const here = {location: {href: 'http://192.168.100.1/'},
        open: (...args) => { opened.push(args); return tab; }};
    openUpdatePage(here, 'ws://192.168.100.1/');
    // Only the new tab opens: this page stays (window.open with 'noopener' returns null, which
    // looked like a blocked tab and navigated this page too).
    assert.deepEqual(opened, [['http://192.168.100.1/update', '_blank']]);
    assert.equal(here.location.href, 'http://192.168.100.1/');
    assert.equal(tab.opener, null);
    const blocked = {open: () => null, location: {href: 'ws://x'}};
    openUpdatePage(blocked, 'ws://192.168.100.1/');
    assert.equal(blocked.location.href, 'http://192.168.100.1/update');
    const none = {open: () => { throw new Error('not called'); }};
    openUpdatePage(none, '');
});
