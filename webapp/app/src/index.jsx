import React from 'react';
import {render} from 'react-dom';
import App from './App';
import CarStatusPage from './pages/CarStatusPage';
import {createPlatform} from './platform';
import css from './styles';
import TapPanel from './components/TapPanel';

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
            <main className="page-only"><TapPanel><CarStatusPage /></TapPanel></main>
        </div>
    ));
}

// Local HTML preview of the full app. Native APIs are not mocked.
export function mountPreview(container) {
    const platform = {
        preview: true,
        reload: function () { window.location.reload(); },
        sendReport: function (kind, text, files, callback) {
            callback(new Error('Local preview: report displayed only; no server upload.'));
            return function () {};
        }
    };
    return mountContent(container, <App platform={platform} />);
}
