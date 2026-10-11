NacApp.register({
    id: 'diagnostics',
    title: 'NAC diagnostics',
    mount: function (container, context) {
        'use strict';

        var timers = [];
        var setTimeout = function (handler, delay) {
            var timer = window.setTimeout(handler, delay);
            timers.push(timer);
            return timer;
        };
        context.onCleanup(function () {
            var i;
            var elements = container.getElementsByTagName('*');
            for (i = 0; i < timers.length; i += 1) { window.clearTimeout(timers[i]); }
            for (i = 0; i < elements.length; i += 1) {
                elements[i].onclick = elements[i].onchange = null;
            }
        });
        var root = document.createElement('div');
        var title = document.createElement('h1');
        var status = document.createElement('p');
        var toolbar = document.createElement('div');
        var controlStyle = 'display:inline-block;vertical-align:middle;' +
            'font:18px sans-serif;padding:8px 10px;margin:3px;min-height:38px;' +
            'max-width:100%;box-sizing:border-box';
        var reloadButton = document.createElement('button');
        var inspectButton = document.createElement('button');
        var infoButton = document.createElement('button');
        var sendButton = document.createElement('button');
        var exportButton = document.createElement('button');
        var capabilityButton = document.createElement('button');
        var reportStatus = document.createElement('p');
        var sending = false;
        var bridgeSelect = document.createElement('select');
        var bridgeOutput = document.createElement('pre');
        var bridgeNames = ['Device', 'System', 'HMI', 'Car', 'AIRQ', 'Navi',
            'Navigation', 'Connectivity', 'Radio', 'Media', 'MediaAudio', 'Phone',
            'Privacy', 'Testing'];
        var details = document.createElement('pre');

        root.style.cssText = 'width:100%;word-wrap:break-word';
        title.textContent = 'NAC tools';
        title.style.cssText = 'font:bold 20px sans-serif;margin:0 0 4px';
        status.textContent = 'Loaded from PC.';
        status.style.cssText = 'font:14px sans-serif;margin:4px 0';
        toolbar.style.cssText = 'margin:0 -3px';
        reportStatus.style.cssText = 'font:14px sans-serif;margin:4px 0;word-wrap:break-word';
        reloadButton.textContent = 'Reload app';
        reloadButton.style.cssText = controlStyle;
        reloadButton.onclick = context.reload;
        details.style.cssText = 'white-space:pre-wrap;word-wrap:break-word;' +
            'font:12px sans-serif;margin:6px 0';
        details.textContent = 'Browser date: ' + new Date().toString() + '\n' +
            'Page protocol: ' + location.protocol + '\n' +
            'WebSocket: ' + typeof window.WebSocket + '\n' +
            'User agent: ' + navigator.userAgent;

        function collectBridgeReport(selected) {
            var lines = [];
            var bridge;
            var members = [];
            var key;
            var i;
            for (i = 0; i < bridgeNames.length; i += 1) {
                try {
                    lines.push(bridgeNames[i] + ': ' + typeof window[bridgeNames[i]]);
                } catch (error) {
                    lines.push(bridgeNames[i] + ': ' + (error.message || String(error)));
                }
            }
            lines.push('', selected + ' member names:');
            try {
                bridge = window[selected];
                if (bridge === null || typeof bridge === 'undefined') {
                    lines.push('Not exposed to this page.');
                } else {
                    for (key in bridge) {
                        members.push(key);
                        if (members.length >= 200) {
                            break;
                        }
                    }
                    members.sort();
                    lines.push(members.length ? members.join(', ') :
                        'No enumerable names; native methods may still exist.');
                }
            } catch (error) {
                lines.push('Inspection failed: ' + (error.message || String(error)));
            }
            if (members.length >= 200) {
                lines.push('List limited to 200 names.');
            }
            return lines.join('\n');
        }

        function sendReport(kind, text, files) {
            var socket;
            var timer;
            var finished = false;
            if (sending) {
                return;
            }
            sending = true;
            sendButton.disabled = true;
            reportStatus.textContent = 'Sending report to PC...';
            function finish(message) {
                if (finished) {
                    return;
                }
                finished = true;
                clearTimeout(timer);
                sending = false;
                sendButton.disabled = false;
                reportStatus.textContent = message;
                if (socket && socket.readyState < 2) {
                    socket.close();
                }
            }
            try {
                socket = context.services.openSocket('?report=1');
                socket.onopen = function () {
                    try {
                        socket.send(JSON.stringify({kind: kind, text: text, files: files}));
                    } catch (error) {
                        finish('Send failed: ' + (error.message || String(error)));
                    }
                };
                socket.onmessage = function (event) {
                    try {
                        var ack = JSON.parse(event.data);
                        finish(ack.ok === true ? 'Saved on PC: ' + ack.file :
                            'PC did not confirm saving. Retry Send all bridges to PC.');
                    } catch (error) {
                        finish('Unexpected PC reply. Restart the updated server and retry.');
                    }
                };
                socket.onerror = function () {
                    finish('Cannot send to PC. Check the server and retry.');
                };
                socket.onclose = function () {
                    finish('Connection closed without save confirmation. Retry.');
                };
                timer = setTimeout(function () {
                    finish('Report timed out. Check the server and retry.');
                }, 15000);
            } catch (error) {
                finish('Cannot start report: ' + (error.message || String(error)));
            }
        }

        function bridgeReport() {
            var text = collectBridgeReport(bridgeSelect.value);
            bridgeOutput.textContent = text;
            sendReport('bridge-inspection', text);
        }

        inspectButton.textContent = 'Inspect';
        inspectButton.title = 'Inspect the selected bridge and send its member names to PC';
        inspectButton.style.cssText = controlStyle;
        inspectButton.onclick = bridgeReport;
        bridgeSelect.style.cssText = controlStyle + ';width:145px';
        (function () {
            var i;
            var option;
            for (i = 0; i < bridgeNames.length; i += 1) {
                option = document.createElement('option');
                option.value = bridgeNames[i];
                option.textContent = bridgeNames[i];
                bridgeSelect.appendChild(option);
            }
            bridgeSelect.value = 'Device';
        }());
        bridgeSelect.onchange = bridgeReport;
        infoButton.textContent = 'Device info';
        infoButton.style.cssText = controlStyle;
        function collectDeviceInfo() {
            var bridge;
            var bridgeName;
            var methods = ['GetCarBrand', 'GetHardwareRelease', 'GetSoftwareRelease'];
            var lines = [];
            var i;
            try {
                bridgeName = window.Device ? 'Device' : 'System';
                bridge = window[bridgeName];
                if (!bridge) {
                    return 'Device and System are not exposed to this page.';
                }
                for (i = 0; i < methods.length; i += 1) {
                    try {
                        if (typeof bridge[methods[i]] === 'undefined') {
                            lines.push(bridgeName + '.' + methods[i] + ': not exposed');
                        } else {
                            lines.push(bridgeName + '.' + methods[i] + '(): ' +
                                String(bridge[methods[i]]()));
                        }
                    } catch (error) {
                        lines.push(methods[i] + ': ' + (error.message || String(error)));
                    }
                }
                return lines.join('\n');
            } catch (error) {
                return 'Device info failed: ' + (error.message || String(error));
            }
        }
        infoButton.onclick = function () {
            var text = collectDeviceInfo();
            bridgeOutput.textContent = text;
            sendReport('device-info', text);
        };
        sendButton.textContent = 'Send bridges';
        sendButton.title = 'Send all bridge member lists to PC';
        sendButton.style.cssText = controlStyle;
        sendButton.onclick = function () {
            var lines = [details.textContent, collectDeviceInfo()];
            var i;
            if (sending) {
                return;
            }
            for (i = 0; i < bridgeNames.length; i += 1) {
                lines.push(collectBridgeReport(bridgeNames[i]));
            }
            sendReport('bridge-snapshot', lines.join('\n\n'));
        };
        reportStatus.textContent = 'Reports can be saved on your PC.';
        capabilityButton.textContent = 'Capabilities';
        capabilityButton.title = 'Send browser capabilities to PC';
        capabilityButton.style.cssText = controlStyle;
        capabilityButton.onclick = function () {
            var lines = ['Browser capability inventory (not a vulnerability test)',
                details.textContent, collectDeviceInfo()];
            var features = ['ArrayBuffer', 'Uint8Array', 'Float64Array', 'DataView',
                'Map', 'Set', 'WeakMap', 'Symbol', 'Proxy', 'Promise', 'Reflect',
                'WebAssembly', 'Worker', 'WebGLRenderingContext', 'SharedArrayBuffer'];
            var syntax = [
                {name: 'arrow functions', source: 'return (() => 1);'},
                {name: 'let declarations', source: 'let x = 1;'},
                {name: 'class declarations', source: 'class X {}'},
                {name: 'destructuring', source: 'var [x] = [1];'}
            ];
            var i;
            if (sending || exportButton.disabled) {
                return;
            }
            for (i = 0; i < features.length; i += 1) {
                try {
                    lines.push(features[i] + ': ' + typeof window[features[i]]);
                } catch (error) {
                    lines.push(features[i] + ': inaccessible');
                }
            }
            for (i = 0; i < syntax.length; i += 1) {
                try {
                    // Parse a tiny function without executing it or stressing the engine.
                    new Function(syntax[i].source);
                    lines.push(syntax[i].name + ': parses');
                } catch (error) {
                    lines.push(syntax[i].name + ': ' + (error.name || 'unavailable'));
                }
            }
            lines.push('appVersion: ' + navigator.appVersion,
                'platform: ' + navigator.platform, 'vendor: ' + navigator.vendor);
            sendReport('bridge-inspection', lines.join('\n'));
        };
        exportButton.textContent = 'Export JS';
        exportButton.title = 'Export factory JavaScript and bridge wrappers to PC';
        exportButton.style.cssText = controlStyle;
        exportButton.onclick = function () {
            var files = [];
            var lines = [];
            var sources = [];
            var key;
            var value;
            var name;
            var i;
            var source;
            var paths = [
                {name: 'factory-index.html', url: 'file:///usr/share/brw/local/index.html'},
                {name: 'factory-scripts.min.js', url: 'file:///usr/share/brw/local/js/scripts.min.js'}
            ];
            if (sending || exportButton.disabled) {
                return;
            }
            exportButton.disabled = true;
            sendButton.disabled = true;
            inspectButton.disabled = true;
            infoButton.disabled = true;
            bridgeSelect.disabled = true;
            reportStatus.textContent = 'Reading factory JavaScript...';
            try {
                for (i = 0; i < bridgeNames.length; i += 1) {
                    name = bridgeNames[i];
                    if (window[name]) {
                        for (key in window[name]) {
                            try {
                                value = window[name][key];
                                if (typeof value === 'function') {
                                    source = String(value);
                                    if (source.indexOf('[native code]') === -1) {
                                        sources.push('// ' + name + '.' + key + '\n' + source);
                                    }
                                }
                            } catch (memberError) {
                                lines.push(name + '.' + key + ': source unavailable');
                            }
                        }
                    }
                }
                if (typeof window.continentalGetPosition === 'function') {
                    sources.push('// global continentalGetPosition\n' + String(window.continentalGetPosition));
                } else {
                    lines.push('continentalGetPosition: not accessible as a global');
                }
                files.push({name: 'navigation-wrappers.txt', text: sources.join('\n\n')});
                lines.push('Bridge/helper JavaScript sources: ' + sources.length);
            } catch (error) {
                lines.push('Wrapper export failed: ' + (error.message || String(error)));
            }
            function readNext(index) {
                var xhr;
                var timer;
                var done = false;
                if (index >= paths.length) {
                    exportButton.disabled = false;
                    sendButton.disabled = false;
                    inspectButton.disabled = false;
                    infoButton.disabled = false;
                    bridgeSelect.disabled = false;
                    bridgeOutput.textContent = lines.join('\n');
                    sendReport('javascript-files', lines.join('\n'), files);
                    return;
                }
                function complete(message, content) {
                    if (done) {
                        return;
                    }
                    done = true;
                    clearTimeout(timer);
                    lines.push(paths[index].url + ': ' + message);
                    if (typeof content === 'string') {
                        files.push({name: paths[index].name, text: content});
                    }
                    readNext(index + 1);
                }
                try {
                    xhr = new XMLHttpRequest();
                    context.onCleanup(function () {
                        done = true;
                        xhr.onreadystatechange = xhr.onerror = null;
                        xhr.abort();
                    });
                    xhr.open('GET', paths[index].url, true);
                    xhr.onreadystatechange = function () {
                        if (xhr.readyState === 4 && !done) {
                            try {
                                if ((xhr.status === 0 || xhr.status === 200) && xhr.responseText) {
                                    complete('read ' + xhr.responseText.length + ' characters', xhr.responseText);
                                } else {
                                    complete('no source returned (status ' + xhr.status + ')');
                                }
                            } catch (error) {
                                complete('read failed: ' + (error.message || String(error)));
                            }
                        }
                    };
                    xhr.onerror = function () {
                        complete('read blocked or unavailable');
                    };
                    timer = setTimeout(function () {
                        complete('read timed out');
                        xhr.abort();
                    }, 8000);
                    xhr.send(null);
                } catch (error) {
                    complete('read failed: ' + (error.message || String(error)));
                }
            }
            readNext(0);
        };
        bridgeOutput.style.cssText = 'white-space:pre-wrap;word-wrap:break-word;' +
            'font:15px sans-serif;line-height:1.25;max-height:160px;overflow:auto;' +
            'border:1px solid #64748b;padding:6px;margin:6px 0';
        bridgeOutput.textContent = 'Choose a bridge, then Inspect. Reports are sent to PC.';
        root.appendChild(title);
        root.appendChild(status);
        toolbar.appendChild(reloadButton);
        toolbar.appendChild(bridgeSelect);
        toolbar.appendChild(inspectButton);
        toolbar.appendChild(infoButton);
        toolbar.appendChild(sendButton);
        toolbar.appendChild(exportButton);
        toolbar.appendChild(capabilityButton);
        root.appendChild(toolbar);
        root.appendChild(reportStatus);
        root.appendChild(bridgeOutput);
        root.appendChild(details);
        container.appendChild(root);
    }
});
