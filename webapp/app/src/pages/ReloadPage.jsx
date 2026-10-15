import React, {useState} from 'react';

export default function ReloadPage({platform, onBusy}) {
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [status, setStatus] = useState('Ready to load the latest app from the PC.');
    function reload() {
        if (busy) { return; }
        setBusy(true);
        setFailed(false);
        onBusy(true);
        setStatus('Loading the latest app...');
        platform.reload(error => {
            setBusy(false);
            onBusy(false);
            setFailed(!!error);
            setStatus(error ? 'Reload failed: ' + error.message + ' You can retry.' : 'App reloaded.');
        });
    }
    return (
        <section aria-label="Reload app page">
            <h1>Reload app</h1>
            <div className="app-panel">
                <p>{platform.preview ? 'Rebuild the bundle, then reload this local page. Unsaved drafts will be discarded.' :
                    'The current app stays available until the replacement is ready. Successful reload returns to Home.'}</p>
                <button type="button" onClick={reload} disabled={busy}>
                    {busy ? 'Loading...' : (failed ? 'Retry reload' : (platform.preview ? 'Reload local app' : 'Load latest app'))}
                </button>
                <p role="status" aria-live="polite" data-testid="reload-status">{status}</p>
            </div>
        </section>
    );
}
