import {render} from 'react-dom';
import {useEffect, useState} from 'react';
import App from './App';
import CarStatusPage from './pages/CarStatusPage';
import {createPlatform} from './platform';
import css from './styles';
import {readTheme, watchTheme, themeCss, previewTheme} from './theme';

// Root with the ambience-themed stylesheet. The NAC theme is read once while mounting (two
// read-only Device getters, so the first frame already has the right colours) and again on
// HMI.Settings "themeSet". A function child gets the theme (App passes it to the NAC page).
function Themed({initial, native, children}) {
    const [theme, setTheme] = useState(initial);
    useEffect(() => native ? watchTheme(() => setTheme(readTheme())) : undefined, []);
    return <div className="nac-app" data-theme={theme.key}><style type="text/css">{themeCss(css, theme)}</style>
        {typeof children === 'function' ? children(theme) : children}</div>;
}

function mountContent(container, content, cleanup, preview) {
    function dispose() {
        if (cleanup) { cleanup(); }
        render(null, container);
    }
    try {
        const theme = preview ? previewTheme(window.location && window.location.search) : readTheme();
        render(<Themed initial={theme} native={!preview}>{content}</Themed>, container);
    } catch (error) {
        dispose();
        throw error;
    }
    return dispose;
}

// Application entry point called by the WebSocket bootloader.
export function mount(container, boot) {
    const platform = createPlatform(boot);
    return mountContent(container, theme => <App platform={platform} theme={theme} />, platform.dispose);
}

// Direct page entry point for carstate.html; no bootloader or transport needed.
export function mountCarStatus(container) {
    return mountContent(container, <div className="app-shell"><CarStatusPage /></div>);
}

// Local HTML preview of the full app. Native APIs are not mocked; "?ambience=ap-3" previews
// an ambience.
export function mountPreview(container) {
    const platform = {
        preview: true,
        reload: function () { window.location.reload(); },
        sendReport: function (kind, text, files, callback) {
            callback(new Error('Local preview: report displayed only; no server upload.'));
            return function () {};
        }
    };
    return mountContent(container, <App platform={platform} />, null, true);
}
