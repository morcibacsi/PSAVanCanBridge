// Unit tests for NAC ambience theming (app/src/theme.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import {AMBIENCES, BRANDS, DEFAULT_THEME, mix, palette, themeFor, themeCss, readTheme, watchTheme, previewTheme}
    from './src/theme.js';

test('Brand codes and ambience ids follow the factory page, with its fallbacks', () => {
    assert.deepEqual(BRANDS, {0: 'AP', 1: 'AC', 2: 'DS', 4: 'OP', 5: 'VX'});
    assert.equal(themeFor('AP', 2).key, 'ap-2');
    assert.equal(themeFor('AP', 2).label, 'Peugeot · Red');
    assert.equal(themeFor('AP', 9).label, 'Peugeot · Zen');
    assert.equal(themeFor('AP', 6).key, 'ap-0'); // Not a Peugeot ambience: the brand's first one.
    assert.equal(themeFor('XX', 0), DEFAULT_THEME);
    Object.keys(AMBIENCES).forEach(brand => Object.keys(AMBIENCES[brand]).forEach(id => {
        const colours = themeFor(brand, Number(id)).palette;
        Object.keys(colours).forEach(name => assert.match(colours[name], /^#[0-9a-f]{6}$/, brand + id + name));
    }));
});

test('The derived palette reproduces the default blue family closely', () => {
    const blue = palette('#2f7fc4', '#4aa3f0');
    assert.equal(blue.fill, '#2f7fc4');
    assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
    // Within a few steps of the hand-picked #9fd0ff, #24435f and #20364a.
    const near = (a, b) => [1, 3, 5].every(i => Math.abs(parseInt(a.substr(i, 2), 16) - parseInt(b.substr(i, 2), 16)) <= 12);
    assert.ok(near(blue.text, '#9fd0ff'), blue.text);
    assert.ok(near(blue.dim, '#24435f'), blue.dim);
    assert.ok(near(blue.chip, '#20364a'), blue.chip);
});

test('Themed CSS replaces only the accent family, in one pass, case-insensitively', () => {
    const css = '.a{background:#2F7FC4;border-color:#4aa3f0}.b{color:#9fd0ff;background:#24435f}.c{background:#20364a}.d{color:#9fb2c3}';
    assert.equal(themeCss(css, DEFAULT_THEME), css);
    const red = themeFor('AP', 2);
    const out = themeCss(css, red);
    assert.ok(out.indexOf(red.palette.fill) !== -1 && out.indexOf(red.palette.bright) !== -1);
    assert.doesNotMatch(out, /2f7fc4|4aa3f0|9fd0ff|24435f|20364a/i);
    assert.match(out, /\.d\{color:#9fb2c3\}/);
    // A theme whose colour equals another base colour is not replaced twice.
    const swap = {key: 'x', palette: {fill: '#4aa3f0', bright: '#2f7fc4', text: '#9fd0ff', dim: '#24435f', chip: '#20364a'}};
    assert.equal(themeCss('#2f7fc4 #4aa3f0', swap), '#4aa3f0 #2f7fc4');
});

test('readTheme uses the Device getters and falls back to the default on any problem', () => {
    const saved = globalThis.window;
    try {
        globalThis.window = {};
        assert.equal(readTheme(), DEFAULT_THEME);
        globalThis.window = {Device: {GetCarBrand: () => 1, GetHMITheme: () => 4}};
        assert.equal(readTheme().key, 'ac-4');
        globalThis.window = {Device: {GetCarBrand: () => 3, GetHMITheme: () => 0}}; // Toyota: no ambiences.
        assert.equal(readTheme(), DEFAULT_THEME);
        globalThis.window = {Device: {GetCarBrand: () => 2, GetHMITheme: () => 'x'}};
        assert.equal(readTheme().key, 'ds-0');
        globalThis.window = {Device: {GetCarBrand() { throw new Error('native'); }, GetHMITheme: () => 0}};
        assert.equal(readTheme(), DEFAULT_THEME);
    } finally { globalThis.window = saved; }
});

test('watchTheme follows themeSet until cleanup', () => {
    const saved = globalThis.window;
    const listeners = [];
    try {
        globalThis.window = {HMI: {Settings: {
            addEventListener: (name, fn) => listeners.push([name, fn]),
            removeEventListener: (name, fn) => { const i = listeners.findIndex(l => l[1] === fn); listeners.splice(i, 1); }
        }}};
        let calls = 0;
        const stop = watchTheme(() => { calls += 1; });
        assert.equal(listeners[0][0], 'themeSet');
        const fire = listeners[0][1];
        fire();
        stop();
        fire(); // A late event after cleanup is ignored.
        assert.equal(calls, 1);
        assert.equal(listeners.length, 0);
        globalThis.window = {};
        watchTheme(() => {})(); // No HMI: nothing to do.
    } finally { globalThis.window = saved; }
});

test('The PC preview can show an ambience from the query string', () => {
    assert.equal(previewTheme('?ambience=ds-9').key, 'ds-9');
    assert.equal(previewTheme('?x=1'), DEFAULT_THEME);
});
