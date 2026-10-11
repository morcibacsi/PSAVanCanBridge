NacApp.register({
    id: 'home',
    title: 'NAC home',
    mount: function (container, context) {
        'use strict';
        var heading = document.createElement('h1');
        var description = document.createElement('p');
        var example = document.createElement('button');
        var diagnostics = document.createElement('button');
        var style = 'display:inline-block;font:18px sans-serif;padding:10px;margin:4px;min-height:44px';
        heading.textContent = 'NAC application';
        description.textContent = 'Pages load from the PC. Use Back to return to the previous page.';
        example.textContent = 'Example page';
        example.style.cssText = style;
        diagnostics.textContent = 'Diagnostics';
        diagnostics.style.cssText = style;
        example.onclick = function () { context.navigate('example', {name: 'NAC'}); };
        diagnostics.onclick = function () { context.navigate('diagnostics'); };
        context.onCleanup(function () { example.onclick = diagnostics.onclick = null; });
        container.appendChild(heading);
        container.appendChild(description);
        container.appendChild(example);
        container.appendChild(diagnostics);
    }
});
