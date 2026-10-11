import React, {useEffect, useState} from 'react';

function CounterPage({name, count, increment, openDetails, leave}) {
    return (
        <section className="poc-panel" aria-label="Counter page">
            <h2>Counter</h2>
            <p>Hello, {name || 'NAC'}.</p>
            <p className="poc-number" data-testid="counter">{count}</p>
            <button type="button" onClick={increment}>Add one</button>
            <button type="button" onClick={openDetails}>Open details</button>
            <button type="button" onClick={leave}>Exit POC</button>
        </section>
    );
}

function DetailsPage({name, count, back, saveReport, sending}) {
    const [seconds, setSeconds] = useState(0);
    useEffect(() => {
        const timer = setInterval(() => setSeconds(value => value + 1), 1000);
        return () => clearInterval(timer);
    }, []);

    return (
        <section className="poc-panel" aria-label="Details page">
            <h2>Details</h2>
            <p data-testid="greeting">Hello, {name || 'NAC'}.</p>
            <p>Counter carried from the previous page: <strong>{count}</strong></p>
            <p data-testid="seconds">Seconds on this page: {seconds}</p>
            <p className="poc-muted">The timer stops when you leave and starts at zero on your next visit.</p>
            <button type="button" onClick={back}>Back to counter</button>
            <button type="button" onClick={saveReport} disabled={sending}>
                {sending ? 'Sending...' : 'Save POC report on PC'}
            </button>
        </section>
    );
}

export default function App({platform, exit}) {
    const [name, setName] = useState('NAC');
    const [count, setCount] = useState(0);
    const [page, setPage] = useState('counter');
    const [sending, setSending] = useState(false);
    const [status, setStatus] = useState('Ready. Open Details to send a report through WebSocket.');
    const [failed, setFailed] = useState(false);

    function saveReport() {
        if (sending) { return; }
        setSending(true);
        setFailed(false);
        setStatus('Sending report to PC...');
        platform.sendReport('Preact POC (no native bridge calls)\nName: ' + name +
            '\nCounter: ' + count + '\nUser agent: ' + navigator.userAgent, (error, file) => {
            setSending(false);
            setFailed(!!error);
            setStatus(error ? error.message : 'Saved on PC: ' + file);
        });
    }

    return (
        <div className="nac-poc">
            <span className="poc-badge">PREACT POC / WEBSOCKET ONLY</span>
            <h1>A small component app</h1>
            <p>JSX pages, reactive state, navigation and cleanup, loaded by the NAC bootloader.</p>
            <label>
                Your name
                <input type="text" value={name} maxLength={40}
                    onChange={event => setName(event.target.value)} aria-label="Your name" />
            </label>
            {page === 'counter' ? (
                <CounterPage name={name} count={count} increment={() => setCount(value => value + 1)}
                    openDetails={() => setPage('details')} leave={exit} />
            ) : (
                <DetailsPage name={name} count={count} back={() => setPage('counter')}
                    saveReport={saveReport} sending={sending} />
            )}
            <div className="poc-status" role="status" aria-live="polite">
                <p data-testid="report-status">{status}</p>
                {failed && <button type="button" onClick={saveReport} disabled={sending}>Retry report</button>}
            </div>
            <p className="poc-muted">Back to counter stays inside the POC. The framework Back button exits this module.</p>
        </div>
    );
}
