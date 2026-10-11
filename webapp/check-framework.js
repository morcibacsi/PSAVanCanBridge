/* PC-only behavioral checks. Uses Node built-ins; does not establish NAC compatibility. */
'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var base = __dirname;
var bootloader = fs.readFileSync(path.join(base, 'bootloader.js'), 'utf8');
var manifest = JSON.parse(fs.readFileSync(path.join(base, 'resources.json'), 'utf8'));

function Element(tag) {
    this.tagName = tag;
    this.children = [];
    this.style = {};
    this.textContent = '';
    this.parentNode = null;
}
Element.prototype.appendChild = function (child) {
    this.children.push(child);
    child.parentNode = this;
    return child;
};
Element.prototype.removeChild = function (child) {
    this.children.splice(this.children.indexOf(child), 1);
    child.parentNode = null;
};
Element.prototype.getElementsByTagName = function (tag) {
    var result = [];
    this.children.forEach(function (child) {
        if (tag === '*' || child.tagName === tag) { result.push(child); }
        result = result.concat(child.getElementsByTagName(tag));
    });
    return result;
};
Element.prototype.querySelector = function (selector) {
    var name = selector.substring(1);
    return this.getElementsByTagName('*').filter(function (child) { return child.className === name; })[0] || null;
};
Object.defineProperty(Element.prototype, 'innerHTML', {
    set: function (html) {
        var self = this;
        this.children.forEach(function (child) { child.parentNode = null; });
        this.children = [];
        // Only the example template needs parsing for these behavior checks.
        String(html).replace(/<(p|button)[^>]*class="([^"]+)"[^>]*>/g, function (_, tag, className) {
            var element = new Element(tag);
            element.className = className;
            self.appendChild(element);
            return _;
        });
    }
});

function harness(overrides) {
    var queue = [];
    var timers = {};
    var nextTimer = 0;
    var sockets = [];
    var requests = [];
    var context;
    var document = {body: new Element('body'), createElement: function (tag) { return new Element(tag); }};
    overrides = overrides || {};
    function schedule(handler, repeat, delay) {
        nextTimer += 1;
        timers[nextTimer] = {handler: handler, repeat: repeat, delay: delay};
        return nextTimer;
    }
    function Socket(url) {
        var socket = this;
        var query = url.indexOf('?') === -1 ? '' : url.substring(url.indexOf('?') + 1);
        var id = query.indexOf('resource=') === 0 ? decodeURIComponent(query.substring(9)) : '';
        socket.readyState = 0;
        sockets.push(socket);
        requests.push(id || query || 'bootloader');
        queue.push(function () {
            var response;
            var entry;
            if (socket.readyState >= 2) { return; }
            socket.readyState = 1;
            if (socket.onopen) { socket.onopen(); }
            if (query === 'report=1') { return; }
            if (overrides[id] === 'timeout') { return; }
            if (overrides[id] === 'error') { if (socket.onerror) { socket.onerror(); } return; }
            if (overrides[id] === 'close') { if (socket.onclose) { socket.onclose(); } return; }
            if (Object.prototype.hasOwnProperty.call(overrides, id)) { response = overrides[id]; }
            else if (!id) { response = bootloader; }
            else {
                entry = manifest[id];
                response = JSON.stringify(entry ? {ok: true, id: id, type: entry.type,
                    content: fs.readFileSync(path.join(base, entry.file), 'utf8')} :
                    {ok: false, id: id, error: 'Unknown resource.'});
            }
            if (socket.onmessage) { socket.onmessage({data: response}); }
        });
    }
    Socket.prototype.close = function () { this.readyState = 3; };
    Socket.prototype.send = function (text) { this.sent = JSON.parse(text); };
    context = vm.createContext({document: document, WebSocket: Socket,
        navigator: {userAgent: 'PC mock'}, location: {protocol: 'data:'},
        setTimeout: function (handler, delay) { return schedule(handler, false, delay); },
        clearTimeout: function (id) { delete timers[id]; },
        setInterval: function (handler, delay) { return schedule(handler, true, delay); },
        clearInterval: function (id) { delete timers[id]; }});
    context.window = context;
    function flush() {
        var steps = 0;
        while (queue.length) {
            if (++steps > 100) { throw new Error('Unexpected request loop.'); }
            queue.shift()();
        }
    }
    function buttons() { return document.body.getElementsByTagName('button'); }
    return {
        context: context, document: document, overrides: overrides, requests: requests, sockets: sockets,
        run: function () { vm.runInContext(bootloader, context); flush(); },
        flush: flush,
        click: function (label) {
            var found = buttons().filter(function (item) { return item.textContent === label; })[0];
            assert(found && !found.disabled, 'Enabled button: ' + label);
            found.onclick();
            flush();
        },
        button: function (label) { return buttons().filter(function (item) { return item.textContent === label; })[0]; },
        status: function () { return document.body.children[0].children[1].textContent; },
        timerCount: function () { return Object.keys(timers).length; },
        expire: function () {
            Object.keys(timers).forEach(function (id) {
                var timer = timers[id];
                if (timer && !timer.repeat) { delete timers[id]; timer.handler(); }
            });
            flush();
        }
    };
}

function reply(id, content) { return JSON.stringify({ok: true, id: id, type: manifest[id].type, content: content}); }
var h = harness();
h.run();
assert.strictEqual(h.status(), 'NAC home');
assert.strictEqual(h.context.NacApp.canGoBack(), false);
h.context.NacApp.back();
assert.strictEqual(h.status(), 'NAC home');
h.click('Example page');
assert.strictEqual(h.status(), 'Example page');
assert.strictEqual(h.timerCount(), 1);
assert.strictEqual(h.button('Back').disabled, false);
assert.strictEqual(h.document.body.querySelector('.example-greeting').textContent, 'Hello, NAC.');
h.click('Home');
assert.strictEqual(h.timerCount(), 0);
h.click('Back');
assert.strictEqual(h.status(), 'Example page');
assert.strictEqual(h.document.body.querySelector('.example-counter').textContent, 'Seconds on this page: 0');
assert.strictEqual(h.document.body.querySelector('.example-greeting').textContent, 'Hello, NAC.');
assert.strictEqual(h.requests.filter(function (id) { return id === 'page-example'; }).length, 1);
h.context.NacApp.replace('home'); h.flush();
assert.strictEqual(h.timerCount(), 0);
h.context.NacApp.back(); h.flush();
assert.strictEqual(h.context.NacApp.canGoBack(), false);
h.context.NacApp.navigate('missing');
assert.match(h.status(), /Unknown page/);
assert.strictEqual(h.context.NacApp.canGoBack(), false);
h.click('Diagnostics');
assert.strictEqual(h.status(), 'NAC diagnostics');
h.click('Send bridges');
var reportSocket = h.sockets[h.sockets.length - 1];
assert.strictEqual(reportSocket.sent.kind, 'bridge-snapshot');
reportSocket.onmessage({data: JSON.stringify({ok: true, file: 'test.txt'})});
assert(h.document.body.getElementsByTagName('p').some(function (p) { return /Saved on PC/.test(p.textContent); }));
h.click('Send bridges');
reportSocket = h.sockets[h.sockets.length - 1];
h.click('Back');
assert.strictEqual(reportSocket.readyState, 3);
assert.strictEqual(h.timerCount(), 0);
var old = h.context.NacApp;
h.click('Reload app');
assert.notStrictEqual(h.context.NacApp, old);
assert.strictEqual(h.status(), 'NAC home');
assert.strictEqual(h.context.NacApp.canGoBack(), false);

['error', 'timeout', 'close', '{bad json', JSON.stringify({ok: false, error: 'Missing file'}),
    JSON.stringify({ok: true, id: 'wrong-id', type: 'js', content: ''}),
    JSON.stringify({ok: true, id: 'page-example', type: 'html', content: ''})].forEach(function (failure) {
    var overrides = {'page-example': failure};
    var test = harness(overrides);
    test.run();
    test.context.NacApp.navigate('example', {name: 'Retry'});
    test.context.NacApp.navigate('diagnostics'); // overlapping taps are ignored
    test.flush();
    if (failure === 'timeout') { test.expire(); }
    assert.match(test.status(), /Page failed/);
    assert.strictEqual(test.context.NacApp.canGoBack(), false);
    assert(test.button('Example page'));
    delete overrides['page-example'];
    test.click('Retry');
    assert.strictEqual(test.status(), 'Example page');
    assert.strictEqual(test.document.body.querySelector('.example-greeting').textContent, 'Hello, Retry.');
    test.context.NacApp.dispose();
    assert.strictEqual(test.timerCount(), 0);
});

['this is invalid javascript', 'NacApp.register({id:"other",title:"Other",mount:function(){}});',
    'NacApp.register({id:"example",title:"Bad",mount:function(c,x){x.onCleanup(function(){window.cleaned=true;});throw Error("mount failed");}});',
    'NacApp.register({id:"example",title:"Bad",mount:function(){}});NacApp.register({id:"example",title:"Duplicate",mount:function(){}});'].forEach(function (source) {
    var overrides = {'page-example': reply('page-example', source)};
    var test = harness(overrides);
    test.run(); test.click('Example page');
    assert.match(test.status(), /Page failed/);
    assert(test.button('Example page'));
    if (source.indexOf('mount failed') !== -1) { assert.strictEqual(test.context.cleaned, true); }
    delete overrides['page-example'];
    test.click('Retry');
    assert.strictEqual(test.status(), 'Example page');
});

['error', 'timeout', 'close', 'invalid code', '42'].forEach(function (failure) {
    var overrides = {'': failure};
    var test = harness(overrides);
    test.run();
    var original = test.context.NacApp;
    test.click('Reload app');
    if (failure === 'timeout') { test.expire(); }
    assert.strictEqual(test.context.NacApp, original);
    assert.match(test.status(), /Reload failed/);
    assert.strictEqual(test.button('Reload app').disabled, false);
    delete overrides['']; test.click('Retry');
    assert.notStrictEqual(test.context.NacApp, original);
});

h = harness(); h.run(); old = h.context.NacApp;
h.overrides['page-home'] = reply('page-home', 'throw Error("broken update");');
h.click('Reload app');
assert.strictEqual(h.context.NacApp, old);
assert.match(h.status(), /Update failed/);
delete h.overrides['page-home']; h.click('Retry');
assert.notStrictEqual(h.context.NacApp, old);

h = harness({'app-config': '{bad json'}); h.run();
assert.match(h.status(), /Startup failed/);
delete h.overrides['app-config']; h.click('Retry');
assert.strictEqual(h.status(), 'NAC home');

h = harness({'app-config': '{bad json'}); h.run();
old = h.context.NacApp;
delete h.overrides['app-config']; h.click('Reload app');
assert.notStrictEqual(h.context.NacApp, old);
assert.strictEqual(h.document.body.children.length, 1);

h = harness();
h.document.body.appendChild(new Element('legacy-ui'));
h.run();
assert.strictEqual(h.document.body.children.length, 1);
assert.strictEqual(h.status(), 'NAC home');

h = harness({'template-example': reply('template-example', '<p>Incomplete</p>')}); h.run();
h.click('Example page'); assert.match(h.status(), /template is incomplete/);
delete h.overrides['template-example']; h.click('Retry');
assert.strictEqual(h.status(), 'Example page');

h = harness({'page-example': reply('page-example',
    'NacApp.register({id:"example",title:"Lifecycle",mount:function(c,x){' +
    'this.token={};window.mountedToken=this.token;x.params.name="changed";' +
    'x.onCleanup(function(){window.cleanupRan=true;});},' +
    'unmount:function(){window.unmountedToken=this.token;throw Error("cleanup warning");}});')});
h.run(); h.click('Example page');
var instanceToken = h.context.mountedToken;
h.click('Home');
assert.strictEqual(h.context.unmountedToken, instanceToken);
assert.strictEqual(h.context.cleanupRan, true);
assert.match(h.status(), /cleanup warning/);
h.click('Back');
assert.notStrictEqual(h.context.mountedToken, instanceToken);
h.context.NacApp.back(); h.flush();
assert.strictEqual(h.timerCount(), 0);

console.log('Framework behavior checks passed (mock DOM and WebSocket; PC only).');
