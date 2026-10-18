'use strict';

var fs = require('fs');
var path = require('path');
var acorn = require('acorn');
var source = fs.readFileSync(path.join(__dirname, 'dist/app.js'), 'utf8');
var bytes = Buffer.byteLength(source, 'utf8');
var assets = fs.readdirSync(path.join(__dirname, 'dist')).filter(function (name) { return /\.(?:js|css)$/.test(name); });
if (assets.length !== 1 || assets[0] !== 'app.js') {
    throw new Error('App must contain one executable bundle and no external CSS or split chunks.');
}
var tree = acorn.parse(source, {ecmaVersion: 5, sourceType: 'script'});
if (bytes > 262144) { throw new Error('App bundle exceeds the 256 KiB resource limit.'); }
// The one HTTP exception: the firmware update (src/setup/firmwareUpdate.js) uploads
// the image with win.XMLHttpRequest, used twice, and never on the NAC.
var FIRMWARE_UPDATE_XHR_USES = 2;
var xhrUses = 0;
function inspect(node) {
    if (!node || typeof node !== 'object') { return; }
    if (node.type === 'MemberExpression' && !node.computed && node.property.name === 'XMLHttpRequest') {
        xhrUses += 1;
        inspect(node.object);
        return;
    }
    if (node.type === 'Identifier' && /^(XMLHttpRequest|fetch|importScripts)$/.test(node.name)) {
        throw new Error('Unexpected HTTP loader in the app bundle: ' + node.name);
    }
    Object.keys(node).forEach(function (key) {
        var value = node[key];
        if (Array.isArray(value)) { value.forEach(inspect); }
        else if (value && typeof value === 'object') { inspect(value); }
    });
}
inspect(tree);
if (xhrUses > FIRMWARE_UPDATE_XHR_USES) {
    throw new Error('XMLHttpRequest is only allowed for the firmware update (' + xhrUses + ' uses).');
}
if (/sourceMappingURL/.test(source)) { throw new Error('Unexpected external source map.'); }
acorn.parse(fs.readFileSync(path.join(__dirname, '../bootloader.js'), 'utf8'), {ecmaVersion: 5, sourceType: 'script'});
console.log('App bundle: ' + bytes + ' bytes; app/bootloader ES5 parser and resource-size checks passed.');
