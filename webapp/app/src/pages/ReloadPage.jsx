import {useState} from 'react';
import {Frame, Row, Button} from '../components/ui';

// Reload uses the Setup frame: back, title, status and the reload action in the top bar,
// with what the reload does listed below. Back stays disabled while a reload is pending.
export default function ReloadPage({platform, onExit}) {
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [status, setStatus] = useState(platform.preview ?
        'Ready to reload this local page.' : 'Ready to load the latest app from the PC.');
    function reload() {
        if (busy) { return; }
        setBusy(true);
        setFailed(false);
        setStatus('Loading the latest app...');
        platform.reload(error => {
            setBusy(false);
            setFailed(!!error);
            setStatus(error ? 'Reload failed: ' + error.message + ' You can retry.' : 'App reloaded.');
        });
    }
    const rows = platform.preview ? [
        ['Source', 'This HTML page and the adjacent app/dist/app.js'],
        ['Before reloading', 'Rebuild the bundle with npm.cmd run build'],
        ['Drafts', 'Unsaved drafts are discarded']
    ] : [
        ['Source', platform.endpoint || 'Startup WebSocket endpoint'],
        ['While loading', 'The current app stays usable; 15 s timeout'],
        ['On success', 'The new app replaces this one and opens Home'],
        ['On failure', 'This app is kept and Retry reload appears']
    ];
    return <Frame label="Reload app page" title="Reload app" status={status} kind={failed && 'error'} statusId="reload-status"
        onBack={onExit} backDisabled={busy} actions={<Button primary disabled={busy} onClick={reload}>
            {busy ? 'Loading...' : (failed ? 'Retry reload' : (platform.preview ? 'Reload local app' : 'Load latest app'))}</Button>}>
        <p className="st-desc">{platform.preview ? 'Reload this local preview page after a rebuild.' :
            'Download the latest app bundle from the PC and replace the running app.'}</p>
        <div className="st-card">{rows.map(row => <Row key={row[0]} label={row[0]} tip={row[1]} />)}</div>
    </Frame>;
}
