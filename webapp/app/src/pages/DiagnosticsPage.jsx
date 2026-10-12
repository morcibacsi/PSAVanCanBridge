import React, {useLayoutEffect, useRef, useState} from 'react';
import {bridgeNames, collectBrowserDetails, collectBridgeReport, collectDeviceInfo,
    collectBridgeSnapshot, collectCapabilities, collectWrapperExport} from '../diagnostics';

export default function DiagnosticsPage({platform}) {
    const [selected, setSelected] = useState('Device');
    const [details] = useState(collectBrowserDetails);
    const [output, setOutput] = useState('Choose a bridge, then Inspect. Reports are sent to PC.');
    const [sending, setSending] = useState(false);
    const [status, setStatus] = useState('Reports can be saved on your PC.');
    const [failed, setFailed] = useState(false);
    const lastReport = useRef(null);
    const cancel = useRef(null);
    const alive = useRef(true);
    useLayoutEffect(() => () => {
        alive.current = false;
        if (cancel.current) { cancel.current(); }
    }, []);

    function upload(report) {
        if (sending) { return; }
        lastReport.current = report;
        setOutput(report.text);
        setSending(true);
        setFailed(false);
        setStatus('Sending report to PC...');
        cancel.current = platform.sendReport(report.kind, report.text, report.files, (error, file) => {
            if (!alive.current) { return; }
            setSending(false);
            setFailed(!!error);
            setStatus(error ? error.message + ' You can retry.' : 'Saved on PC: ' + file);
        });
    }
    function inspect(name) { upload({kind: 'bridge-inspection', text: collectBridgeReport(name)}); }

    return (
        <section aria-label="Diagnostics page">
            <h1>Diagnostics</h1>
            <div className="diagnostics-columns">
                <div className="diagnostics-tools">
                    <div className="app-panel">
                        <label>
                            Native bridge
                            <select aria-label="Native bridge" value={selected} disabled={sending}
                                onChange={event => { setSelected(event.target.value); inspect(event.target.value); }}>
                                {bridgeNames.map(name => <option key={name} value={name}>{name}</option>)}
                            </select>
                        </label>
                        <div>
                            <button type="button" onClick={() => inspect(selected)} disabled={sending}>Inspect</button>
                            <button type="button" onClick={() => upload({kind: 'device-info', text: collectDeviceInfo()})}
                                disabled={sending}>Device info</button>
                            <button type="button" onClick={() => upload({kind: 'bridge-snapshot', text: collectBridgeSnapshot()})}
                                disabled={sending}>Send bridges</button>
                            <button type="button" onClick={() => upload({kind: 'bridge-inspection', text: collectCapabilities()})}
                                disabled={sending}>Capabilities</button>
                            <button type="button" onClick={() => upload(collectWrapperExport())} disabled={sending}>Export JS</button>
                        </div>
                        <p className="app-muted">Export JS saves accessible bridge wrappers. Factory files are unavailable.</p>
                        <div className="report-status" role="status" aria-live="polite">
                            <p data-testid="report-status">{status}</p>
                            {failed && <button type="button" onClick={() => upload(lastReport.current)} disabled={sending}>Retry report</button>}
                        </div>
                        <pre data-testid="diagnostics-output">{output}</pre>
                    </div>
                </div>
                <div className="diagnostics-details">
                    <div className="app-panel">
                        <h2>Browser details</h2>
                        <pre data-testid="browser-details">{details}</pre>
                    </div>
                </div>
            </div>
        </section>
    );
}
