import {useEffect, useRef, useState} from 'react';
import {Row, Segments, Buttons, Value} from '../components/ui';
import {DEFAULT_AP_IP, URL_LIMIT, FACTORY_URL, ipError, startUrl, hexHost, byteLength} from './nacUrl';

// NAC app section: the bridge firmware runs the diagnostic sequence as a job. POST nacUrl
// starts it and answers at once (never retried); GET nacUrl reports {state, step, steps,
// result}. The page polls once per second only while a job runs and stops on done/failed
// and on unmount. A few failed polls in a row end the wait; polling is read-only.
export const POLL_INTERVAL = 1000;
const POLL_FAILURES = 3;
const VERBS = {read: 'Reading the NAC', set: 'Writing to the NAC', restore: 'Restoring the factory page',
    restart: 'Restarting the NAC'};
function merge(base, changes) {
    const next = {};
    Object.keys(base).forEach(key => { next[key] = base[key]; });
    Object.keys(changes).forEach(key => { next[key] = changes[key]; });
    return next;
}
export const nacVerb = action => VERBS[action] || 'NAC job';

export function useNacApp(call) {
    const [job, setJob] = useState(null);
    const [info, setInfo] = useState({apIp: null, staIp: null, current: null, offer: false, restarted: false});
    const [choice, setChoice] = useState('ap');
    const [custom, setCustom] = useState('');
    const timer = useRef(null);
    const alive = useRef(true);
    const readOnce = useRef(false);
    useEffect(() => () => { alive.current = false; clearTimeout(timer.current); }, []);

    const running = !!job && (job.state === 'starting' || job.state === 'running');
    function fail(action, message) {
        setJob({action, state: 'failed', error: message});
        if (action === 'read') { setInfo(current => merge(current, {current: 'unavailable'})); }
    }
    function finish(action, status) {
        const result = status.result || {};
        setJob({action, state: 'done', step: status.steps, steps: status.steps});
        setInfo(current => action === 'restart' ? merge(current, {restarted: !!result.restartRequested}) :
            merge(current, {current: result.kind ? result : 'unavailable', offer: action !== 'read'}));
    }
    function poll(action, failures) {
        timer.current = setTimeout(() => call('GET', 'nacUrl', null, (error, status) => {
            if (!alive.current) { return; }
            if (error || !status || typeof status !== 'object') {
                if (failures + 1 >= POLL_FAILURES) {
                    fail(action, 'Lost contact with the bridge' + (error ? ': ' + error.message : '.'));
                } else { poll(action, failures + 1); }
                return;
            }
            setInfo(current => merge(current, {apIp: status.apIp || current.apIp, staIp: status.staIp || null}));
            if (status.action && status.action !== action) { fail(action, 'The bridge is running another NAC job.'); }
            else if (status.state === 'running') {
                setJob({action, state: 'running', step: status.step, steps: status.steps});
                poll(action, 0);
            } else if (status.state === 'done') { finish(action, status); }
            else { fail(action, status.error || 'The bridge reports no running NAC job.'); }
        }), POLL_INTERVAL);
    }
    function start(action, ip) {
        if (running) { return; }
        clearTimeout(timer.current);
        readOnce.current = true;
        setJob({action, state: 'starting', step: 0, steps: 0});
        setInfo(current => merge(current, {offer: false, restarted: false}));
        call('POST', 'nacUrl', ip ? {action, ip} : {action}, error => {
            if (!alive.current) { return; }
            if (error) { fail(action, error.message); return; }
            poll(action, 0);
        });
    }
    const ap = info.apIp || DEFAULT_AP_IP;
    const picked = choice === 'sta' && !info.staIp ? 'ap' : choice;
    const error = picked === 'custom' ? ipError(custom) : '';
    const ip = picked === 'custom' ? (error ? null : custom.trim()) : picked === 'sta' ? info.staIp : ap;
    return {job, info, running, choice: picked, custom, error, ip, ap,
        setChoice, setCustom, start,
        // Reads once when the section first opens; Read reads again.
        autoRead: () => { if (!readOnce.current) { start('read'); } },
        later: () => setInfo(current => merge(current, {offer: false}))};
}

function currentText(current) {
    if (current === 'unavailable') { return ['Unavailable', 'unavailable']; }
    if (!current) { return ['Not read yet', 'unread']; }
    if (current.kind === 'bridge') { return ['This bridge' + (current.ip ? ' (' + current.ip + ')' : ''), 'ok']; }
    if (current.kind === 'factory') { return ['Factory page', 'ok']; }
    return ['Other', 'ok'];
}
export function nacSummary(nac, allowed) {
    if (!allowed) { return 'Needs the AEE2010 destination protocol'; }
    if (nac.running) { return nacVerb(nac.job.action) + (nac.job.steps ? ' · step ' + nac.job.step + ' of ' + nac.job.steps : ''); }
    return 'Current URL: ' + currentText(nac.info.current)[0];
}

// The section body. Confirmations go through the Setup page's in-page confirm view.
export function NacAppView({nac, allowed, reason, busy, onWrite, onRestore, onRestart}) {
    const job = nac.job;
    if (nac.running) {
        const percent = job.steps ? Math.round(100 * Math.min(job.step, job.steps) / job.steps) : 0;
        return <div className="na-prog" data-testid="nac-progress">
            <p className="st-msg">{nacVerb(job.action)}... Keep the ignition on.</p>
            <div className="na-bar"><span className="na-fill" style={{width: percent + '%'}} /></div>
            <p className="st-msg na-step" data-testid="nac-step">{job.steps ? 'Step ' + job.step + ' of ' + job.steps : 'Starting...'}</p>
        </div>;
    }
    const current = nac.info.current;
    const [kind, status] = currentText(current);
    const url = nac.ip ? startUrl(nac.ip) : null;
    const off = !allowed || !!busy;
    const choices = [{value: 'ap', label: 'Bridge Wi-Fi'}].concat(nac.info.staIp ? [{value: 'sta', label: 'Home network'}] : [],
        [{value: 'custom', label: 'Custom'}]);
    const tips = {ap: 'The bridge\'s own Wi-Fi: ' + nac.ap + '.',
        sta: 'Home network: ' + nac.info.staIp + '. Give the bridge a fixed address in the router.',
        custom: 'An address where the NAC reaches the bridge.'};
    return <div>
        {!allowed ? <p className="st-msg st-bad" data-testid="nac-reason">{reason}</p> : null}
        {job && job.state === 'failed' ? <p className="st-msg st-bad" role="alert" data-testid="nac-error">
            {nacVerb(job.action)} failed: {job.error}</p> : null}
        {nac.info.offer ? <div data-testid="nac-offer">
            <p className="st-msg na-ok">Written and verified. The NAC uses the new page after a restart.</p>
            <Buttons list={[['Restart NAC now', onRestart, true, off], ['Later', nac.later]]} />
        </div> : null}
        {nac.info.restarted ? <p className="st-msg na-ok" data-testid="nac-restarted">
            Restart requested. The NAC screen turns off and comes back in about a minute.</p> : null}
        <div className="st-card">
            <Row path="nac.current" label="Current URL" tip={<span>
                <Value id="nac-current" status={status}>{kind}</Value>
                {current && current.url ? <span className="na-url">{current.url}</span> : null}</span>}>
                <button type="button" disabled={off} onClick={() => nac.start('read')}>Read</button>
            </Row>
            <Row path="nac.address" label="Address" tip={tips[nac.choice]} stack>
                <Segments choices={choices} value={nac.choice} onPick={nac.setChoice} />
            </Row>
            {nac.choice === 'custom' ? <Row path="nac.custom" label="Custom address" tip={nac.error || 'IPv4, for example 192.168.1.50'}
                bad={!!nac.error && !!nac.custom} stack>
                <input type="text" className="st-in" aria-label="Custom address" placeholder="192.168.1.50" autoComplete="off"
                    spellCheck={false} maxLength={15} value={nac.custom} onInput={event => nac.setCustom(event.target.value)} />
            </Row> : null}
            <Row path="nac.preview" label="Preview" tip={<span className="na-url" data-testid="nac-preview">
                {url || 'Choose a valid address.'}</span>}>
                <span className="st-val" data-testid="nac-bytes">{url ? byteLength(url) + '/' + URL_LIMIT + ' bytes' : ''}</span>
            </Row>
        </div>
        <Buttons list={[['Write to NAC', onWrite, true, off || !url], ['Restore factory page', onRestore, false, off]]} />
    </div>;
}

export function writeText(ip) {
    return 'The bridge writes the start-up URL for ' + ip + ' (' + hexHost(ip) + ') to the NAC and reads it back. ' +
        'Keep the ignition on until it finishes.';
}
export function restoreText() {
    return 'The bridge writes the factory start-up page (' + FACTORY_URL + ') back to the NAC and reads it back. ' +
        'Keep the ignition on until it finishes.';
}
export const RESTART_TEXT = 'The NAC screen turns off and restarts in about a minute. If this page runs on the NAC, it closes.';
