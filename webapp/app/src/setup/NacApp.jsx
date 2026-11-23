import {useEffect, useRef, useState} from 'react';
import {Row, Segments, Buttons, Value} from '../components/ui';
import {DEFAULT_AP_IP, URL_LIMIT, FACTORY_URL, ipError, startUrl, loaderUrl, hexHost, byteLength, endpointIp} from './nacUrl';
import {LOADER_VERSION} from './loader';
import {nativeSettings, createLoaderStore} from './nacSettings';

// NAC app section: the bridge firmware runs the diagnostic sequence as a job. POST nacUrl
// starts it and answers at once (never retried); GET nacUrl reports {state, step, steps,
// result}. The page polls once per second only while a job runs and stops on done/failed
// and on unmount. A few failed polls in a row end the wait; polling is read-only.
//
// Two start-up modes share this section. Direct writes the tap-to-load start-up URL. With
// loader stores a loader in the NAC's System.Settings and writes a short bootstrap to URL_PSA
// so the NAC shows its own Loading screen and retries until the bridge's app arrives. The
// loader install/verify/remove run as native System.Settings calls, only on the NAC. When the
// user runs step 1 (Connect) in loader mode the bridge remembers the wizard (RAM), so the NAC
// resumes the setup after the restart; the address is taken from the connection the app loaded
// from, so it matches the one picked in step 1.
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

export function useNacApp(call, options) {
    const opts = options || {};
    // The native System.Settings store, resolved once; null off the NAC (preview, phones).
    const store = useRef(undefined);
    if (store.current === undefined) {
        const resolved = opts.settings || nativeSettings();
        store.current = resolved ? createLoaderStore(resolved) : null;
    }
    const onNac = !!store.current;
    // On the NAC the default address is the one the app was reached at (step 1 wrote it), unless
    // that is the NAC itself: the app served by the NAC app service (127.0.0.1) says nothing about
    // the bridge's address. Then the bridge named in the current start page is preselected
    // once it is read (below).
    const startIp = useRef(undefined);
    if (startIp.current === undefined) {
        const reached = onNac ? endpointIp(opts.endpoint) : null;
        startIp.current = reached && !/^127\./.test(reached) ? reached : null;
    }

    const [job, setJob] = useState(null);
    const [info, setInfo] = useState({apIp: null, staIp: null, current: null, offer: false, offerKind: null, restarted: false});
    const [choice, setChoiceState] = useState(startIp.current ? 'custom' : 'ap');
    const [custom, setCustomState] = useState(startIp.current || '');
    // Once the address is chosen (by the user or the wizard), nothing preselects over it.
    const addressTouched = useRef(false);
    function setChoice(next) { addressTouched.current = true; setChoiceState(next); }
    function setCustom(next) { addressTouched.current = true; setCustomState(next); }
    const [modeState, setModeState] = useState('direct');
    const [resumed, setResumed] = useState(false);
    // When the NAC resumes the wizard it completes it hands-off: 'off' | 'running' | 'done' | 'error'.
    const [autoPhase, setAutoPhase] = useState('off');
    const [loader, setLoader] = useState({status: 'unknown', version: null, busy: false, error: null});
    const timer = useRef(null);
    const alive = useRef(true);
    const readOnce = useRef(false);
    const loaderReadOnce = useRef(false);
    const loaderCancel = useRef(null);
    const modeTouched = useRef(false);
    const lastPurpose = useRef(null);
    const autoInstallTried = useRef(false);
    const autoActivateTried = useRef(false);
    useEffect(() => () => {
        alive.current = false;
        clearTimeout(timer.current);
        if (loaderCancel.current) { loaderCancel.current(); }
    }, []);

    const running = !!job && (job.state === 'starting' || job.state === 'running');
    function setMode(next) { modeTouched.current = true; setModeState(next); }
    function fail(action, message) {
        setJob({action, state: 'failed', error: message});
        if (action === 'read') { setInfo(current => merge(current, {current: 'unavailable'})); }
    }
    function finish(action, status) {
        const result = status.result || {};
        setJob({action, state: 'done', step: status.steps, steps: status.steps});
        setInfo(current => action === 'restart' ? merge(current, {restarted: !!result.restartRequested}) :
            merge(current, {current: result.kind ? result : 'unavailable',
                offer: action !== 'read', offerKind: action === 'read' ? null : lastPurpose.current}));
        // On the first read, show the mode that is actually installed unless the user chose one.
        if (action === 'read' && !modeTouched.current && result.kind) {
            setModeState(result.kind === 'loader' ? 'loader' : 'direct');
        }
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
    // writeMode 'loader' writes the loader bootstrap; omitted/'direct' writes the tap-to-load URL.
    // wizard marks a loader-wizard Connect, so the bridge remembers it for the NAC to resume.
    function start(action, ip, writeMode, wizard) {
        if (running) { return; }
        clearTimeout(timer.current);
        readOnce.current = true;
        if (action === 'set') { lastPurpose.current = wizard ? 'connect' : writeMode === 'loader' ? 'activate' : 'write'; }
        setJob({action, state: 'starting', step: 0, steps: 0});
        setInfo(current => merge(current, {offer: false, offerKind: null, restarted: false}));
        let data;
        if (action === 'set') {
            data = {action: action, ip: ip};
            if (writeMode === 'loader') { data.mode = 'loader'; }
            if (wizard) { data.wizard = true; }
        } else { data = ip ? {action: action, ip: ip} : {action: action}; }
        call('POST', 'nacUrl', data, error => {
            if (!alive.current) { return; }
            if (error) { fail(action, error.message); return; }
            poll(action, 0);
        });
    }
    function readLoader() {
        if (!store.current) { return; }
        loaderReadOnce.current = true;
        loaderCancel.current = store.current.read((error, found) => {
            if (!alive.current) { return; }
            if (error) { setLoader({status: 'unknown', version: null, busy: false, error: error.message}); return; }
            setLoader({status: found.status, version: found.version, busy: false, error: null});
        });
    }
    function run(method) {
        if (!store.current || loader.busy || running) { return; }
        setLoader(current => merge(current, {busy: true, error: null}));
        loaderCancel.current = method(store.current, (error, found) => {
            if (!alive.current) { return; }
            if (error) { setLoader(current => merge(current, {busy: false, error: error.message})); return; }
            setLoader({status: found.status, version: found.version, busy: false, error: null});
        });
    }
    const ap = info.apIp || DEFAULT_AP_IP;
    // No address from the connection: preselect the bridge the current start page names, as the
    // matching choice when it is one of the bridge's own addresses.
    useEffect(() => {
        const current = info.current;
        if (addressTouched.current || startIp.current || !current || typeof current !== 'object' || !current.ip ||
            (current.kind !== 'bridge' && current.kind !== 'loader')) { return; }
        if (info.staIp && current.ip === info.staIp) { setChoiceState('sta'); }
        else if (current.ip === ap) { setChoiceState('ap'); }
        else { setChoiceState('custom'); setCustomState(current.ip); }
    }, [info.current, info.staIp, ap]);
    const picked = choice === 'sta' && !info.staIp ? 'ap' : choice;
    const error = picked === 'custom' ? ipError(custom) : '';
    const ip = picked === 'custom' ? (error ? null : custom.trim()) : picked === 'sta' ? info.staIp : ap;
    // Hands-off completion on the NAC: once the reads settle, install (and verify) the loader,
    // then activate it, one step at a time. Each side effect runs once; a failure stops here and
    // the manual step list stays available. Never activates unless the install verified.
    useEffect(() => {
        if (autoPhase !== 'running' || running || loader.busy) { return; }
        if (loader.status === 'unknown' || info.current === null) { return; }
        const active = info.current !== 'unavailable' && info.current.kind === 'loader';
        if (active) { setAutoPhase('done'); return; }
        if (loader.error || (job && job.state === 'failed')) { setAutoPhase('error'); return; }
        if (loader.status === 'installed') {
            if (!autoActivateTried.current && ip) { autoActivateTried.current = true; start('set', ip, 'loader'); }
            return;
        }
        if (!autoInstallTried.current) { autoInstallTried.current = true; run((s, done) => s.install(done)); }
    }, [autoPhase, loader.status, loader.busy, loader.error, info.current, running, job, ip]);
    return {job, info, running, choice: picked, custom, error, ip, ap, mode: modeState, onNac, loader, resumed,
        auto: autoPhase, setChoice, setCustom, setMode, start,
        restart: () => start('restart'),
        installLoader: () => run((s, done) => s.install(done)),
        removeLoader: () => run((s, done) => s.remove(done)),
        // Called when the NAC resumes the wizard after the step-1 restart: force loader mode and
        // preselect the address the step wrote (the connection's address).
        resume: resumeIp => {
            modeTouched.current = true;
            setModeState('loader');
            setResumed(true);
            setAutoPhase('running');
            if (resumeIp) { setChoice('custom'); setCustom(resumeIp); }
        },
        dismissWizard: () => { setResumed(false); setAutoPhase('off'); call('POST', 'nacUrl', {action: 'wizardClear'}, () => {}); },
        // Reads once when the section first opens; Read reads again. The stored loader is read
        // once too when the page runs on the NAC.
        autoRead: () => {
            if (!readOnce.current) { start('read'); }
            if (store.current && !loaderReadOnce.current) { readLoader(); }
        }};
}

function currentText(current) {
    if (current === 'unavailable') { return ['Unavailable', 'unavailable']; }
    if (!current) { return ['Not read yet', 'unread']; }
    if (current.kind === 'bridge') { return ['This bridge' + (current.ip ? ' (' + current.ip + ')' : ''), 'ok']; }
    if (current.kind === 'loader') { return ['Loader' + (current.ip ? ' · this bridge (' + current.ip + ')' : ''), 'ok']; }
    if (current.kind === 'factory') { return ['Factory page', 'ok']; }
    return ['Other', 'ok'];
}
// The installed start-up mode in the user's words, for the mode row.
function installedMode(current) {
    if (!current || current === 'unavailable') { return current === 'unavailable' ? 'unavailable' : 'not read yet'; }
    if (current.kind === 'loader') { return 'With loader'; }
    if (current.kind === 'bridge') { return 'Direct'; }
    if (current.kind === 'factory') { return 'the factory page'; }
    return 'another page';
}
export function nacSummary(nac, allowed) {
    if (!allowed) { return 'Needs the AEE2010 destination protocol'; }
    if (nac.running) { return nacVerb(nac.job.action) + (nac.job.steps ? ' · step ' + nac.job.step + ' of ' + nac.job.steps : ''); }
    return 'Current URL: ' + currentText(nac.info.current)[0];
}

const MARKS = {done: '✓', active: '●', todo: '○'};
// One step of the With-loader list.
function StepRow({n, title, mark, badge, note, button}) {
    return <div className={'na-s na-' + mark} data-testid={'nac-step-' + n}>
        <span className="na-s-head"><span className="na-s-mark">{MARKS[mark]}</span>
            <span className="na-s-title">{n}. {title}</span>
            {badge ? <span className="na-s-state" data-testid={'nac-step-' + n + '-state'}>{badge}</span> : null}</span>
        {note ? <span className="na-s-note">{note}</span> : null}
        {button ? <div className="na-s-act"><Buttons list={[button]} /></div> : null}
    </div>;
}

// The step list for With-loader mode. onConfirm(title, text, verb, run) opens the Setup confirm view.
function LoaderSteps({nac, off, onConfirm}) {
    const current = nac.info.current;
    const installed = nac.loader.status === 'installed';
    const outdated = nac.loader.status === 'outdated';
    const loaderBusy = nac.loader.busy;
    const onNac = nac.onNac;
    const activeLoader = !!current && current.kind === 'loader';
    const busyOrJob = loaderBusy || nac.running;
    const connect = () => onConfirm('Connect the NAC to the bridge', connectText(nac.ip), 'Write',
        () => nac.start('set', nac.ip, 'direct', true));
    const install = () => onConfirm(outdated ? 'Update the loader' : 'Install the loader',
        installText(outdated), outdated ? 'Update' : 'Install', () => nac.installLoader());
    const removeLoader = () => onConfirm('Remove the loader', removeLoaderText(), 'Remove', () => nac.removeLoader());
    const activate = () => onConfirm('Activate the loader', activateText(nac.ip), 'Activate',
        () => nac.start('set', nac.ip, 'loader'));

    const step2Badge = loaderBusy ? 'Working…' : installed ? 'Installed (v' + nac.loader.version + ')' :
        outdated ? 'Outdated' : onNac ? 'Not installed' : '';
    return <div className="na-steps" data-testid="nac-steps">
        <StepRow n={1} title="Connect the NAC to the bridge" mark={onNac ? 'done' : 'active'}
            badge={onNac ? 'done' : ''}
            note={onNac ? '' : 'Writes the tap-to-load page for the address above. Then tap Restart NAC, open Connected Apps and tap the blank screen once to load the app here on the NAC.'}
            button={onNac ? null : ['Connect', connect, false, off || !nac.ip]} />
        <StepRow n={2} title="Install the loader on the NAC" mark={installed ? 'done' : onNac ? 'active' : 'todo'}
            badge={step2Badge}
            note={!onNac ? 'Open this page on the NAC to continue.' :
                activeLoader && !installed ? 'The stored loader is missing after a restart; install it again (save durability caveat).' : ''}
            button={installed ? ['Remove', removeLoader, false, busyOrJob] :
                [outdated ? 'Update loader' : 'Install loader', install, true, off || !onNac || busyOrJob]} />
        <StepRow n={3} title="Activate the loader" mark={activeLoader ? 'done' : installed ? 'active' : 'todo'}
            badge={activeLoader ? 'Loader active' : ''}
            note={activeLoader ? (onNac && installed ? 'Verified after restart.' : 'Restart the NAC to use it.') :
                installed ? 'Writes the loader bootstrap for the address above. Then tap Restart NAC.' : 'Install the loader first.'}
            button={!activeLoader && installed ? ['Activate', activate, true, off || !nac.ip || nac.running] : null} />
    </div>;
}

function offerText(kind) {
    if (kind === 'connect') {
        return 'Connected. Restart the NAC, open Connected Apps and tap the blank screen once — the setup then continues here on the NAC.';
    }
    if (kind === 'activate') {
        return 'Loader written and verified. Restart the NAC; it then shows its own Loading screen and opens the app by itself.';
    }
    return 'Written and verified. The NAC uses the new page after a restart: tap Restart NAC.';
}

// The section body. Confirmations go through the Setup page's in-page confirm view (onConfirm).
export function NacAppView({nac, allowed, reason, busy, onConfirm, onLater}) {
    const job = nac.job;
    if (nac.running) {
        const percent = job.steps ? Math.round(100 * Math.min(job.step, job.steps) / job.steps) : 0;
        return <div className="na-prog" data-testid="nac-progress">
            <p className="st-msg">{nacVerb(job.action)}... Keep the ignition on.</p>
            <div className="na-bar"><span className="na-fill" style={{width: percent + '%'}} /></div>
            <p className="st-msg na-step" data-testid="nac-step">{job.steps ? 'Step ' + job.step + ' of ' + job.steps : 'Starting...'}</p>
        </div>;
    }
    // Resuming on the NAC: the wizard finishes hands-off, then offers the final restart.
    if (nac.auto === 'running') {
        return <div className="na-prog" data-testid="nac-auto">
            <p className="st-msg">Setting up the loader on the NAC... Keep the ignition on.</p>
            <p className="st-msg na-step">Installing the loader.</p>
        </div>;
    }
    if (nac.auto === 'done') {
        return <div>
            <p className="st-msg na-ok" data-testid="nac-auto-done">The loader is installed and active on the NAC. Restart the
                NAC now to start using it, or do it later.</p>
            <Buttons list={[['Restart NAC', () => nac.restart(), true, false], ['Later', onLater, false, false]]} />
        </div>;
    }
    const current = nac.info.current;
    const [kind, status] = currentText(current);
    const loaderMode = nac.mode === 'loader';
    const activeLoader = !!current && current.kind === 'loader';
    // While resuming a setup started on the PC/phone, keep the focus on the steps: the start-up
    // mode, current URL and address rows would only distract (the address is already known).
    const focused = nac.resumed && !activeLoader;
    const url = nac.ip ? (loaderMode ? loaderUrl(nac.ip) : startUrl(nac.ip)) : null;
    const off = !allowed || !!busy;
    const choices = [{value: 'ap', label: 'Bridge Wi-Fi'}].concat(nac.info.staIp ? [{value: 'sta', label: 'Home network'}] : [],
        [{value: 'custom', label: 'Custom'}]);
    const tips = {ap: 'The bridge\'s own Wi-Fi: ' + nac.ap + '.',
        sta: 'Home network: ' + nac.info.staIp + '. Give the bridge a fixed address in the router.',
        custom: 'An address where the NAC reaches the bridge.'};
    const write = () => onConfirm('Write to NAC', writeText(nac.ip), 'Write', () => nac.start('set', nac.ip));
    const restore = () => onConfirm('Restore factory page', restoreText(), 'Restore', () => nac.start('restore'));
    const restart = () => onConfirm('Restart NAC', restartText(loaderMode && !activeLoader), 'Restart NAC', () => nac.start('restart'));
    return <div>
        {!allowed ? <p className="st-msg st-bad" data-testid="nac-reason">{reason}</p> : null}
        {nac.resumed && !activeLoader ? <p className="st-msg na-ok" data-testid="nac-resumed">
            Loaded on the NAC. Continue the setup below: install the loader (step 2), then activate it.
            <button type="button" className="na-link" onClick={nac.dismissWizard}>Not now</button></p> : null}
        {job && job.state === 'failed' ? <p className="st-msg st-bad" role="alert" data-testid="nac-error">
            {nacVerb(job.action)} failed: {job.error}</p> : null}
        {nac.loader.error ? <p className="st-msg st-bad" role="alert" data-testid="nac-loader-error">
            The NAC loader: {nac.loader.error}</p> : null}
        {nac.info.offer ? <p className="st-msg na-ok" data-testid="nac-offer">{offerText(nac.info.offerKind)}</p> : null}
        {nac.info.restarted ? <p className="st-msg na-ok" data-testid="nac-restarted">
            Restart requested. The NAC screen turns off and comes back in about a minute.</p> : null}
        {!focused ? <div className="st-card">
            <Row path="nac.current" label="Current URL" tip={<span>
                <Value id="nac-current" status={status}>{kind}</Value>
                {current && current.url ? <span className="na-url">{current.url}</span> : null}</span>}>
                <button type="button" disabled={off} onClick={() => nac.start('read')}>Read</button>
            </Row>
            <Row path="nac.mode" label="Start-up mode" tip={<span data-testid="nac-mode-tip">
                {'Installed on the NAC: ' + installedMode(current) + '. '}
                {loaderMode ? 'With loader shows a Loading screen and retries until the app arrives.' :
                    'Direct opens the app when you tap the Connected Apps page (blank until you tap).'}</span>} stack>
                <Segments choices={[{value: 'direct', label: 'Direct'}, {value: 'loader', label: 'With loader'}]}
                    value={nac.mode} onPick={nac.setMode} />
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
        </div> : null}
        {loaderMode ? <LoaderSteps nac={nac} off={off} onConfirm={onConfirm} /> : null}
        {loaderMode ?
            <Buttons list={[['Restore factory page', restore, false, off], ['Restart NAC', restart, false, off]]} /> :
            <Buttons list={[['Write to NAC', write, true, off || !url], ['Restore factory page', restore, false, off],
                ['Restart NAC', restart, false, off]]} />}
    </div>;
}

export function writeText(ip) {
    return 'The bridge writes the start-up URL for ' + ip + ' (' + hexHost(ip) + ') to the NAC and reads it back. ' +
        'Keep the ignition on until it finishes.';
}
export function connectText(ip) {
    return 'The bridge writes the tap-to-load start-up URL for ' + ip + ' (' + hexHost(ip) + ') to the NAC and reads it back. ' +
        'After it finishes, tap Restart NAC, open Connected Apps and tap the blank screen once to load the app here on the NAC. ' +
        'Keep the ignition on until it finishes.';
}
export function activateText(ip) {
    return 'The bridge writes the loader bootstrap for ' + ip + ' (' + hexHost(ip) + ') to the NAC and reads it back. ' +
        'At start-up the NAC then shows its own Loading screen and retries until the app arrives. ' +
        'Keep the ignition on until it finishes.';
}
export function installText(outdated) {
    return (outdated ? 'The app replaces the loader stored on the NAC' : 'The app stores the loader on the NAC') +
        ' (version ' + LOADER_VERSION + '), waits for the save to settle and reads it back to verify.';
}
export function removeLoaderText() {
    return 'The app removes the loader from the NAC\'s settings. This does not change the start-up URL; use Restore ' +
        'factory page or write a Direct URL to change what the NAC opens.';
}
export function restoreText() {
    return 'The bridge writes the factory start-up page (' + FACTORY_URL + ') back to the NAC and reads it back. ' +
        'Keep the ignition on until it finishes.';
}
export const RESTART_TEXT = 'The NAC screen turns off and restarts in about a minute. If this page runs on the NAC, it closes.';
export function restartText(withTap) {
    return RESTART_TEXT + (withTap ?
        ' After it restarts, open Connected Apps and tap the blank screen once to load the app; the setup then continues on the NAC.' : '');
}
