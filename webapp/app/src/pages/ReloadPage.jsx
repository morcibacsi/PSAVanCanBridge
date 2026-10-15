import React, {useState} from 'react';
import Scroller from '../components/Scroller';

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
    return <section className="st" aria-label="Reload app page">
        <div className="st-bar">
            <button type="button" className="st-back" aria-label="Back" onClick={onExit} disabled={busy} />
            <span className="st-acts"><button type="button" className="st-primary" onClick={reload} disabled={busy}>
                {busy ? 'Loading...' : (failed ? 'Retry reload' : (platform.preview ? 'Reload local app' : 'Load latest app'))}
            </button></span>
            <div className="st-head"><h1 className="st-title">Reload app</h1>
                <div className={'st-sub' + (failed ? ' st-error' : '')} role="status" aria-live="polite"
                    data-testid="reload-status">{status}</div></div>
        </div>
        <div className="st-main"><Scroller label="reload">
            <p className="st-desc">{platform.preview ? 'Reload this local preview page after a rebuild.' :
                'Download the latest app bundle from the PC and replace the running app.'}</p>
            <div className="st-card">{rows.map(row => <div key={row[0]} className="st-row">
                <div className="st-txt"><span className="st-lbl">{row[0]}</span><span className="st-tip">{row[1]}</span></div>
            </div>)}</div>
        </Scroller></div>
    </section>;
}
