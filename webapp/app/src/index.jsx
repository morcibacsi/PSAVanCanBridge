import React from 'react';
import {render} from 'react-dom';
import App from './App';
import CarStatusPage from './pages/CarStatusPage';
import {createPlatform} from './platform';
import css from './styles';

function mountContent(container, content, cleanup) {
    function dispose() {
        if (cleanup) { cleanup(); }
        render(null, container);
    }
    try {
        render(<div className="nac-app"><style type="text/css">{css}</style>{content}</div>, container);
    } catch (error) {
        dispose();
        throw error;
    }
    return dispose;
}

// Application entry point called by the WebSocket bootloader.
export function mount(container, boot) {
    const platform = createPlatform(boot);
    return mountContent(container, <App platform={platform} />, platform.dispose);
}

// Direct page entry point for carstate.html; no bootloader or transport needed.
export function mountCarStatus(container) {
    return mountContent(container, (
        <div className="app-shell">
            <main className="page-only"><CarStatusPage /></main>
        </div>
    ));
}
