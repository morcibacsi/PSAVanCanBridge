import {useLayoutEffect, useRef, useState} from 'react';
import {bridgeNames, collectBrowserDetails, collectBridgeReport, collectDeviceInfo,
    collectBridgeSnapshot, collectCapabilities, collectWrapperExport} from '../diagnostics';
import {Frame, Row, Choice, Options, Button} from '../components/ui';

const BRIDGES = bridgeNames.map(name => ({value: name, label: name}));

export default function DiagnosticsPage({platform, onExit}) {
    const [selected, setSelected] = useState('Device');
    const [picking, setPicking] = useState(false);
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
    // [button, row label, help, run]
    const actions = [
        ['Inspect', 'Selected bridge', "Bridge types and the selected bridge's member names.", () => inspect(selected)],
        ['Device info', 'Device getters', 'Brand, hardware and software release.',
            () => upload({kind: 'device-info', text: collectDeviceInfo()})],
        ['Send bridges', 'All bridges', 'Member names of every bridge.', () => upload({kind: 'bridge-snapshot', text: collectBridgeSnapshot()})],
        ['Capabilities', 'Browser capabilities', 'Browser and JavaScript feature checks.',
            () => upload({kind: 'bridge-inspection', text: collectCapabilities()})],
        ['Export JS', 'Bridge wrappers', 'Accessible wrapper sources. Factory files are unavailable.', () => upload(collectWrapperExport())]
    ];

    return <Frame label="Diagnostics page" title={picking ? 'Native bridge' : 'Diagnostics'} status={status} kind={failed && 'error'}
        statusId="report-status" onBack={picking ? () => setPicking(false) : onExit} resetKey={picking}
        actions={failed ? <Button primary disabled={sending} onClick={() => upload(lastReport.current)}>Retry report</Button> : null}>
        {picking ? <Options choices={BRIDGES} value={selected} onPick={name => {
            setPicking(false); setSelected(name); inspect(name);
        }} /> : <div>
            <div className="st-card">
                <Row label="Native bridge" tip="Choosing a bridge inspects it and sends the report." stack>
                    <Choice label="Native bridge" choices={BRIDGES} value={selected} onPick={setSelected}
                        onOpen={() => { if (!sending) { setPicking(true); } }} /></Row>
                {actions.map(action => <Row key={action[0]} label={action[1]} tip={action[2]}>
                    <Button disabled={sending} onClick={action[3]}>{action[0]}</Button></Row>)}
            </div>
            <pre data-testid="diagnostics-output">{output}</pre>
            <p className="st-desc">Browser details</p>
            <pre data-testid="browser-details">{details}</pre>
        </div>}
    </Frame>;
}
