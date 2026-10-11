(function () {
    'use strict';

    var previous = window.NacApp;
    var endpoint = 'ws://0xc0a86403/a';
    var shell = document.createElement('div');
    var toolbar = document.createElement('div');
    var status = document.createElement('p');
    var host = document.createElement('div');
    var registry = {};
    var cache = {};
    var config;
    var history = [];
    var current;
    var busy = false;
    var disposed = false;
    var reloadBusy = false;
    var transfers = [];
    var retryAction;
    var buttonStyle = 'display:inline-block;vertical-align:middle;font:18px sans-serif;' +
        'padding:8px 10px;margin:3px;min-height:38px;max-width:100%;box-sizing:border-box';
    var backButton = button('Back', function () { api.back(); });
    var homeButton = button('Home', function () { api.navigate(config.initialPage); });
    var reloadButton = button('Reload app', reload);
    var retryButton = button('Retry', function () { if (retryAction) { retryAction(); } });
    var api = {
        frameworkVersion: 1,
        register: register,
        navigate: function (id, params) { navigate('push', id, params); },
        replace: function (id, params) { navigate('replace', id, params); },
        back: function () {
            var entry;
            if (history.length > 1) {
                entry = history[history.length - 2];
                navigate('back', entry.id, entry.params);
            }
        },
        canGoBack: function () { return history.length > 1; },
        reload: reload,
        dispose: dispose,
        resume: function (message) {
            reloadBusy = false;
            show(message, reload);
            controls();
        }
    };

    shell.style.cssText = 'background:#17212b;color:white;font:16px sans-serif;' +
        'padding:8px;word-wrap:break-word;overflow-x:hidden';
    toolbar.appendChild(backButton);
    toolbar.appendChild(homeButton);
    toolbar.appendChild(reloadButton);
    toolbar.appendChild(retryButton);
    shell.appendChild(toolbar);
    shell.appendChild(status);
    shell.appendChild(host);
    if (!previous) {
        document.body.style.cssText = 'margin:0;background:#17212b';
        document.body.appendChild(shell);
        window.NacApp = api;
    }

    function button(label, handler) {
        var element = document.createElement('button');
        element.textContent = label;
        element.style.cssText = buttonStyle;
        element.onclick = handler;
        return element;
    }

    function message(error) {
        return error.message || String(error);
    }

    function show(text, retry) {
        status.textContent = text;
        retryAction = retry;
        retryButton.style.display = retry ? 'inline-block' : 'none';
    }

    function controls() {
        backButton.disabled = busy || reloadBusy || !api.canGoBack();
        homeButton.disabled = busy || reloadBusy || !config;
        reloadButton.disabled = busy || reloadBusy;
        retryButton.disabled = busy || reloadBusy;
    }

    // One short-lived socket per transfer; no persistent connection blocks HTTP.sys.
    function transfer(query, callback) {
        var socket;
        var timer;
        var done = false;
        function finish(error, text) {
            var index;
            if (done) { return; }
            done = true;
            clearTimeout(timer);
            if (socket) {
                socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                if (socket.readyState < 2) { socket.close(); }
            }
            index = transfers.indexOf(cancel);
            if (index !== -1) { transfers.splice(index, 1); }
            if (!disposed) { callback(error, text); }
        }
        function cancel() { finish(new Error('Transfer cancelled.')); }
        transfers.push(cancel);
        timer = setTimeout(function () { finish(new Error('PC transfer timed out.')); }, 15000);
        try {
            socket = new WebSocket(endpoint + query);
            socket.onmessage = function (event) {
                if (typeof event.data !== 'string' || event.data.length > 524288) {
                    finish(new Error('Invalid or oversized PC response.'));
                    return;
                }
                finish(null, event.data);
            };
            socket.onerror = function () { finish(new Error('Cannot connect to the PC.')); };
            socket.onclose = function () { finish(new Error('Connection closed before a response.')); };
        } catch (error) { finish(error); }
    }

    function resource(id, type, callback) {
        if (Object.prototype.hasOwnProperty.call(cache, id)) {
            callback(null, cache[id]);
            return;
        }
        transfer('?resource=' + encodeURIComponent(id), function (error, text) {
            var reply;
            if (error) { callback(error); return; }
            try {
                reply = JSON.parse(text);
                if (!reply || reply.ok !== true || reply.id !== id || reply.type !== type ||
                        typeof reply.content !== 'string') {
                    throw new Error(reply && reply.error || 'Invalid resource response.');
                }
                cache[id] = reply.content;
            } catch (parseError) { callback(parseError); return; }
            callback(null, reply.content);
        });
    }

    function register(definition) {
        if (!definition || !/^[a-z][a-z0-9-]*$/.test(definition.id) ||
                typeof definition.title !== 'string' || typeof definition.mount !== 'function' ||
                (typeof definition.unmount !== 'undefined' && typeof definition.unmount !== 'function')) {
            throw new Error('Invalid page definition.');
        }
        if (Object.prototype.hasOwnProperty.call(registry, definition.id)) {
            throw new Error('Duplicate page: ' + definition.id);
        }
        registry[definition.id] = definition;
    }

    function loadPage(id, callback) {
        var specification = config.pages[id];
        function template() {
            if (specification.template) {
                resource(specification.template, 'html', function (error, html) {
                    callback(error, registry[id], html);
                });
            } else { callback(null, registry[id], ''); }
        }
        if (Object.prototype.hasOwnProperty.call(registry, id)) { template(); return; }
        resource(specification.script, 'js', function (error, source) {
            var before = registry;
            var staged = {};
            var key;
            if (error) { callback(error); return; }
            for (key in before) {
                if (Object.prototype.hasOwnProperty.call(before, key)) { staged[key] = before[key]; }
            }
            registry = staged;
            try {
                new Function('NacApp', '"use strict";\n' + source)(api);
                if (!Object.prototype.hasOwnProperty.call(registry, id)) {
                    throw new Error('Module did not register page: ' + id);
                }
                for (key in registry) {
                    if (Object.prototype.hasOwnProperty.call(registry, key) && key !== id &&
                            !Object.prototype.hasOwnProperty.call(before, key)) {
                        throw new Error('Module must register only its configured page: ' + id);
                    }
                }
            } catch (evaluationError) {
                registry = before;
                delete cache[specification.script];
                callback(evaluationError);
                return;
            }
            template();
        });
    }

    function scope() {
        var cleanups = [];
        var closed = false;
        var context = {
            navigate: api.navigate,
            replace: api.replace,
            back: api.back,
            canGoBack: api.canGoBack,
            reload: api.reload,
            onCleanup: function (cleanup) {
                if (typeof cleanup !== 'function') { throw new Error('Cleanup must be a function.'); }
                if (closed) { cleanup(); } else { cleanups.push(cleanup); }
            },
            services: {
                openSocket: function (query) {
                    var socket = new WebSocket(endpoint + (query || ''));
                    context.onCleanup(function () {
                        socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                        if (socket.readyState < 2) { socket.close(); }
                    });
                    return socket;
                }
            }
        };
        return {
            context: context,
            close: function () {
                var warning = '';
                if (closed) { return warning; }
                closed = true;
                while (cleanups.length) {
                    try { cleanups.pop()(); } catch (error) { warning = message(error); }
                }
                return warning;
            }
        };
    }

    function release(page) {
        var warning = '';
        if (!page) { return warning; }
        try {
            if (page.definition.unmount) { page.definition.unmount.call(page.instance); }
        } catch (error) { warning = message(error); }
        return page.scope.close() || warning;
    }

    function navigate(mode, id, params, callback) {
        var entry;
        if (disposed || busy || reloadBusy) { return; }
        function fail(error) {
            busy = false;
            show('Page failed: ' + message(error), function () { navigate(mode, id, params, callback); });
            controls();
            if (callback) { callback(error); }
        }
        if (!config || !Object.prototype.hasOwnProperty.call(config.pages, id)) {
            fail(new Error('Unknown page: ' + id));
            return;
        }
        try {
            entry = {id: id, params: JSON.parse(JSON.stringify(params || {}))};
        } catch (error) { fail(new Error('Page parameters must be JSON serializable.')); return; }
        busy = true;
        show('Loading ' + id + '...');
        controls();
        loadPage(id, function (error, definition, html) {
            var destination;
            var warning;
            if (disposed) { return; }
            if (error) { fail(error); return; }
            destination = {
                definition: definition,
                instance: {},
                container: document.createElement('div'),
                scope: scope()
            };
            destination.scope.context.params = JSON.parse(JSON.stringify(entry.params));
            destination.scope.context.template = html;
            destination.scope.context.canGoBack = function () {
                return mode === 'back' ? history.length > 2 :
                    (mode === 'replace' ? history.length > 1 : history.length > 0);
            };
            try {
                definition.mount.call(destination.instance, destination.container, destination.scope.context);
            } catch (mountError) {
                release(destination);
                delete registry[id];
                delete cache[config.pages[id].script];
                if (config.pages[id].template) { delete cache[config.pages[id].template]; }
                fail(mountError);
                return;
            }
            warning = release(current);
            host.innerHTML = '';
            host.appendChild(destination.container);
            current = destination;
            if (mode === 'back') { history.pop(); }
            else if (mode === 'replace' && history.length) { history[history.length - 1] = entry; }
            else { history.push(entry); }
            destination.scope.context.canGoBack = api.canGoBack;
            busy = false;
            show(definition.title + (warning ? ' (cleanup warning: ' + warning + ')' : ''));
            controls();
            if (callback) { callback(null); }
        });
    }

    function dispose() {
        disposed = true;
        release(current);
        current = null;
        while (transfers.length) { transfers[0](); }
        if (shell.parentNode) { shell.parentNode.removeChild(shell); }
    }

    function reload() {
        if (disposed || busy || reloadBusy) { return; }
        reloadBusy = true;
        show('Reloading from PC...');
        controls();
        transfer('', function (error, source) {
            var candidate;
            if (error) { api.resume('Reload failed: ' + message(error)); return; }
            try {
                candidate = eval(source);
                if (!candidate || candidate.frameworkVersion !== 1 || candidate === api) {
                    throw new Error('PC did not send a compatible bootloader.');
                }
            } catch (evaluationError) {
                api.resume('Reload failed: ' + message(evaluationError));
            }
        });
    }

    function start() {
        if (busy || disposed) { return; }
        busy = true;
        show('Loading application configuration...');
        controls();
        resource('app-config', 'json', function (error, text) {
            var key;
            var page;
            if (!error) {
                try {
                    config = JSON.parse(text);
                    if (!config || !config.pages || typeof config.initialPage !== 'string' ||
                            !Object.prototype.hasOwnProperty.call(config.pages, config.initialPage)) {
                        throw new Error('Invalid application configuration.');
                    }
                    for (key in config.pages) {
                        if (Object.prototype.hasOwnProperty.call(config.pages, key)) {
                            page = config.pages[key];
                            if (!/^[a-z][a-z0-9-]*$/.test(key) || !page ||
                                    typeof page.script !== 'string' ||
                                    (typeof page.template !== 'undefined' && typeof page.template !== 'string')) {
                                throw new Error('Invalid page configuration: ' + key);
                            }
                        }
                    }
                } catch (configError) { error = configError; delete cache['app-config']; }
            }
            busy = false;
            if (error) { startupFailed(error); return; }
            navigate('push', config.initialPage, {}, function (navigationError) {
                if (navigationError) { startupFailed(navigationError); return; }
                if (previous) { previous.dispose(); }
                document.body.innerHTML = '';
                document.body.appendChild(shell);
                window.NacApp = api;
            });
        });
    }

    function startupFailed(error) {
        if (previous) {
            dispose();
            previous.resume('Update failed: ' + message(error));
        } else {
            show('Startup failed: ' + message(error), start);
            controls();
        }
    }

    start();
    return api;
}());
