import React from 'react';
import {render} from 'react-dom';
import App from './App';
import {createPlatform} from './platform';
import css from './styles';

// NacApp is provided by the loader's module evaluator, not a network import.
NacApp.register({
    id: 'preact-poc',
    title: 'Preact proof of concept',
    mount(container, context) {
        const style = document.createElement('style');
        const appRoot = document.createElement('div');
        const platform = createPlatform(context);
        style.type = 'text/css';
        style.textContent = css;
        container.appendChild(style);
        container.appendChild(appRoot);
        context.onCleanup(() => {
            platform.dispose();
            render(null, appRoot);
        });
        render(<App platform={platform} exit={() => {
            if (context.canGoBack()) { context.back(); }
            else { context.replace('home'); }
        }} />, appRoot);
    }
});
