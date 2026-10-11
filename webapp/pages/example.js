NacApp.register({
    id: 'example',
    title: 'Example page',
    mount: function (container, context) {
        'use strict';
        var greeting;
        var counter;
        var back;
        var ticks = 0;
        var timer;
        container.innerHTML = context.template;
        greeting = container.querySelector('.example-greeting');
        counter = container.querySelector('.example-counter');
        back = container.querySelector('.example-back');
        if (!greeting || !counter || !back) { throw new Error('Example template is incomplete.'); }
        greeting.textContent = 'Hello, ' + (context.params.name || 'visitor') + '.';
        counter.textContent = 'Seconds on this page: 0';
        timer = setInterval(function () {
            ticks += 1;
            counter.textContent = 'Seconds on this page: ' + ticks;
        }, 1000);
        back.disabled = !context.canGoBack();
        back.onclick = context.back;
        context.onCleanup(function () { clearInterval(timer); back.onclick = null; });
    }
});
