import {useEffect, useRef, useState} from 'react';
import {openLink} from './transport';
import {readZones, writeZones} from './diagnostic';
import {time} from '../format';

const LOG_LINES = 300;

// The page's only entry to the ECU: connection state, a bounded text log, the current step
// and read/write runs. It owns the socket and cancels everything on unmount, so the page never
// touches the transport or the diagnostic sequences directly.
export default function useDiagnostics() {
    const [state, setState] = useState('closed');
    const [step, setStep] = useState('');
    const [log, setLog] = useState([]);
    const link = useRef(null);
    const cancel = useRef(null);
    const alive = useRef(true);
    const attempt = useRef(0);
    useEffect(() => () => {
        alive.current = false;
        if (cancel.current) { cancel.current(); }
        if (link.current) { link.current.close(); }
    }, []);

    function append(direction, text) {
        if (!alive.current) { return; }
        setLog(list => list.concat([time(new Date()) + ' ' + direction + ' ' + text]).slice(-LOG_LINES));
    }
    function connect(url, done) {
        if (link.current || !alive.current) { return; }
        const id = ++attempt.current;
        const current = () => alive.current && attempt.current === id;
        setState('connecting');
        link.current = openLink(url, {onLog: append, onClose: () => {
            if (!current()) { return; }
            link.current = null; setState('closed');
        }}, error => {
            if (!current()) { return; }
            if (error) { link.current = null; setState('closed'); } else { setState('open'); }
            done(error);
        });
    }
    function disconnect() {
        attempt.current += 1;
        if (link.current) { link.current.close(); link.current = null; }
        setState('closed');
    }
    function run(start, args, onZone, done) {
        if (!link.current || cancel.current) { done(new Error('Not connected to the bridge.')); return; }
        let finished = false;
        setStep('Starting');
        const stop = start.apply(null, [link.current].concat(args, [{
            onStep: text => { if (alive.current) { setStep(text); append('·', text); } },
            onZone: (id, error, data) => {
                if (!alive.current) { return; }
                if (error) { append('!', 'Zone ' + id + ': ' + error.message); }
                onZone(id, error, data);
            }
        }, (error, result) => {
            finished = true;
            cancel.current = null;
            if (!alive.current) { return; }
            setStep('');
            if (error) { append('!', error.message); }
            done(error, result);
        }]));
        if (!finished) { cancel.current = stop; }
    }
    return {
        state, step, log, busy: !!step,
        connect, disconnect, clearLog: () => setLog([]),
        // ecu: {protocol, tx, rx}; see diagnostic.js for the events and results.
        read: (ecu, ids, onZone, done) => run(readZones, [ecu, ids], onZone, done),
        write: (ecu, options, onZone, done) => run(writeZones, [ecu, options], onZone, done)
    };
}
