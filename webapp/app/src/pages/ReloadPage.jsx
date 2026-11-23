import {useState} from 'react';
import {Frame, Row, Button, Nav} from '../components/ui';

// Reload uses the Setup frame: back, title, status and the reload action in the top bar,
// with what the reload does listed below. Back stays disabled while a reload is pending.
export default function ReloadPage({platform, onOpen, onExit}) {
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [status, setStatus] = useState(platform.preview ?
        'Ready to reload this local page.' : 'Ready to load the app from the bridge.');
    function reload() {
        if (busy) { return; }
        setBusy(true);
        setFailed(false);
        setStatus('Loading the latest app...');
        platform.reload(error => {
            setBusy(false);
            setFailed(!!error);
            setStatus(error ? 'Reload failed: ' + error.message + ' You can retry.' : 'App reloaded.');
        }, stage => {
            // served by the NAC app service: it first checks the bridge for a newer app
            if (stage === 'checking') { setStatus('Checking the bridge for a newer app...'); }
        });
    }
    const rows = platform.preview ? [
        ['Source', 'This HTML page and the adjacent app/dist/app.js'],
        ['Before reloading', 'Rebuild the bundle with npm.cmd run build'],
        ['Drafts', 'Unsaved drafts are discarded']
    ] : [
        ['Source', platform.endpoint || 'Startup WebSocket endpoint'],
        ['While loading', 'Progress is kept; automatically reconnect after 15 s without data'],
        ['On success', 'The new app replaces this one and opens Home'],
        ['On failure', 'This app is kept and Retry reload appears']
    ];
    return <Frame label="Reload app page" title="Reload app" status={status} kind={failed && 'error'} statusId="reload-status"
        onBack={onExit} backDisabled={busy} actions={<Button primary disabled={busy} onClick={reload}>
            {busy ? 'Loading...' : (failed ? 'Retry reload' : (platform.preview ? 'Reload local app' : 'Load latest app'))}</Button>}>
        <Nav label="More tools" grid onOpen={key => { if (!busy) { onOpen(key); } }} items={[
            {key: 'carStatus', title: 'Car status', summary: 'Fuel, range, mileage and VIN.'},
            {key: 'diagnostics', title: 'Diagnostics', summary: 'Native bridges and browser tests.'}]} />
        <h2 className="st-sec">Reload</h2>
        <p className="st-desc">{platform.preview ? 'Reload this local preview page after a rebuild.' :
            'Download the latest app bundle and replace the running app.'}</p>
        <div className="st-card">{rows.map(row => <Row key={row[0]} label={row[0]} tip={row[1]} />)}</div>
    </Frame>;
}
