import {useEffect, useRef} from 'react';
import {pageDocument} from './nacPage';

// The NAC settings page (nacPage.js) in a full-screen iframe over the app. The page is written
// into the iframe (no URL to load: it stays in this page's origin, so the NAC app service accepts
// its requests), then told the ambience colours, since an iframe has no Device or HMI objects:
// {type: 'nac-open', theme} once, {type: 'nac-theme', theme} on each change. Its Back posts
// 'nac-close'; onClose(error) also hears a page that couldn't be written.
export default function NacFrame({page, theme, onClose}) {
    const frame = useRef(null);
    const close = useRef(onClose);
    close.current = onClose;
    const shown = useRef(theme);  // the theme the page was last told
    function post(type) {
        try { frame.current.contentWindow.postMessage({type, theme: theme.palette}, '*'); } catch (error) { /* closing */ }
    }
    useEffect(() => {
        function onMessage(event) {
            if (event.data === 'nac-close') { close.current(null); }
        }
        window.addEventListener('message', onMessage);
        try {
            const doc = frame.current.contentDocument;
            doc.open();
            doc.write(pageDocument(page));
            doc.close();
        } catch (error) {
            setTimeout(() => close.current(error), 0);
        }
        post('nac-open');
        return () => window.removeEventListener('message', onMessage);
    }, []);
    useEffect(() => {
        if (shown.current !== theme) {
            shown.current = theme;
            post('nac-theme');
        }
    }, [theme]);
    return <iframe ref={frame} className="app-nacpage" title="NAC apps" data-testid="nac-page" />;
}
