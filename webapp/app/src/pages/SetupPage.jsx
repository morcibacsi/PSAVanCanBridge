import {useEffect, useRef, useState} from 'react';
import {copy, getValue, setValue, sections, options, label, range, itemLabel, vinText, validate, parseDraft, display,
    changes, nacApp} from '../setup/model';
import {useNacApp, NacAppView, nacSummary} from '../setup/NacApp';
import {updateUrl, uploadBlocker, uploadFirmware} from '../setup/firmwareUpdate';
import {stamp, plural} from '../format';
import {useWide, Frame, Nav, Dot, Row, Switch, Choice, Options, Stepper, Buttons, Button} from '../components/ui';

const PROJECT_URL = 'https://github.com/morcibacsi/PSAVanCanBridge';

function timeData(d) {
    return {year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
        hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds()};
}
// Two-space JSON with number arrays (VIN bytes, distances) kept on one line.
function pretty(config) {
    return JSON.stringify(config, null, 2).replace(/\[\s+([\d.,\s-]*?)\s+\]/g, (all, list) => '[' + list.replace(/\s+/g, ' ') + ']');
}
function number(text) { return /^\s*\d+\s*$/.test(text) ? Number(text) : null; }

// Responsive settings editor: list -> detail on narrow screens (NAC SD, phones),
// sidebar + detail on wide screens (NAC HD/WHD, desktop). One set of rows for all sizes.
export default function SetupPage({bridge, onExit, resume}) {
    const [saved, setSaved] = useState(null);
    const [draft, setDraft] = useState(null);
    const [section, setSection] = useState(null);
    const [overlay, setOverlay] = useState(null);
    const [busy, setBusy] = useState('');
    const [notice, setNotice] = useState(null);
    const [clock, setClock] = useState(null);
    const [now, setNow] = useState(Date.now());
    const [manual, setManual] = useState('');
    const [wide, root] = useWide();
    const pending = useRef([]);
    const picker = useRef(null);
    const alive = useRef(true);

    // Every bridge request is cancelled when the page closes; late answers are ignored.
    function call(method, path, data, done) {
        let cancel = null;
        cancel = bridge.request(method, path, data, (error, result) => {
            pending.current = pending.current.filter(item => item !== cancel);
            if (alive.current) { done(error, result); }
        });
        pending.current.push(cancel);
    }
    function fail(prefix) { return error => { setBusy(''); setNotice({kind: 'error', text: prefix + ': ' + error.message}); }; }
    function readTime() {
        call('GET', 'time', null, (error, t) => {
            if (!error && t) {
                setClock({rtc: new Date(t.year, t.month - 1, t.day, t.hour, t.minute, t.second).getTime(),
                    at: Date.now(), fw: t.firmware_version, chip: typeof t.chip === 'string' ? t.chip : null});
            }
        });
    }
    function load(message) {
        setBusy('Loading settings...');
        call('GET', 'config.json', null, (error, data) => {
            if (error) { fail('Could not load settings')(error); return; }
            setBusy(''); setSaved(data); setDraft(copy(data));
            setNotice(message ? {kind: 'ok', text: message} : null);
        });
        readTime();
    }
    useEffect(() => {
        load();
        return () => {
            alive.current = false;
            pending.current.forEach(cancel => cancel());
        };
    }, []);
    const nac = useNacApp(call, {endpoint: bridge.endpoint});
    // Resume the loader wizard when the NAC reopened the app mid-setup: open NAC app in With
    // loader mode with the step-1 address preselected. Runs once, after the settings load.
    const resumedRef = useRef(false);
    useEffect(() => {
        if (resume && draft && !resumedRef.current) {
            resumedRef.current = true;
            setSection('nac-app');
            setOverlay(null);
            // Only auto-run when the section is usable (saved AEE2010); otherwise just open it.
            const group = nacApp(saved);
            if (group && group.allowed) { nac.resume(resume.ip); }
        }
    }, [resume, !!draft]);
    // The NAC app section follows the saved settings, not the draft; it sits before Device.
    const nacGroup = nacApp(saved);
    const groups = draft ? sections(draft) : [];
    if (draft && nacGroup) { groups.splice(groups.length - 1, 0, nacGroup); }
    const active = groups.filter(group => group.key === (section || (wide && groups[0] ? groups[0].key : '')))[0];
    const changed = draft ? changes(saved, draft) : [];
    const issues = draft ? validate(draft) : [];
    const ticking = !!active && active.key === 'clock' && !overlay;
    const nacOpen = !!active && active.key === 'nac-app' && !overlay;
    useEffect(() => { if (nacOpen && nacGroup.allowed) { nac.autoRead(); } }, [nacOpen]);
    useEffect(() => {
        if (!ticking) { return undefined; }
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [ticking]);

    const sectionOf = path => groups.filter(group => group.fields.some(field => path === field ||
        path.indexOf(field + '.') === 0))[0];
    const issueFor = path => issues.filter(issue => issue.path === path)[0];
    const isChanged = path => saved && JSON.stringify(getValue(saved, path)) !== JSON.stringify(getValue(draft, path));

    // Hidden settings have no section to jump to; their rows are informational only.
    const jump = path => sectionOf(path) ? () => open(sectionOf(path).key) : undefined;
    // Functional update: several input events can arrive before Preact re-renders.
    function change(path, value) { setDraft(current => setValue(current, path, value)); setNotice(null); }
    function open(key) { setSection(key); setOverlay(null); }
    function back() {
        if (nac.running) { return; }
        if (overlay) { setOverlay(overlay.back || null); }
        else if (active && !wide) { setSection(null); }
        else if (changed.length) { setOverlay({type: 'leave'}); }
        else { onExit(); }
    }
    function save(after) {
        if (issues.length) { setOverlay({type: 'review'}); return; }
        const payload = copy(draft);
        setBusy('Saving...');
        call('POST', 'config', payload, error => {
            if (error) { fail('Save failed')(error); return; }
            setBusy(''); setSaved(payload);
            setNotice({kind: 'ok', text: 'Saved. Protocol changes apply after a restart.'});
            if (after) { after(); }
        });
    }
    function setTime(date) {
        setBusy('Setting clock...');
        call('POST', 'time', timeData(date), error => {
            if (error) { fail('Clock not set')(error); return; }
            setBusy(''); setNotice({kind: 'ok', text: 'Bridge clock set to ' + stamp(date.getTime()) + '.'});
            readTime();
        });
    }
    function setManualTime() {
        const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/.exec(manual);
        const date = m && new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
        if (!date || date.getMonth() !== m[2] - 1 || date.getDate() !== +m[3]) {
            setNotice({kind: 'error', text: 'Enter the time as YYYY-MM-DD HH:MM.'});
            return;
        }
        setTime(date);
    }
    function readVin() {
        setOverlay(null);
        const read = () => {
            setBusy('Reading VIN from radio...');
            call('GET', 'getVin', {radioType: draft.RADIO_TYPE}, error => {
                if (error) { fail('VIN not read')(error); return; }
                load('VIN read from the radio.');
            });
        };
        // Same order as the firmware page: store the current settings first.
        if (changed.length) { save(read); } else { read(); }
    }
    // One car state read per tap: the bridge reports the speed per 1000 rpm once it has been steady.
    function learnGear(index) {
        setBusy('Reading gear ' + (index + 1) + '...');
        call('GET', 'carstate.json', null, (error, data) => {
            if (error) { fail('Gear not learned')(error); return; }
            setBusy('');
            const ratio = data && data.ManualGearRatio;
            if (typeof ratio !== 'number' || !(ratio > 0)) {
                setNotice({kind: 'error', text: 'No steady reading. Drive in gear ' + (index + 1) +
                    ' at a steady speed with the clutch released, then tap Learn again.'});
                return;
            }
            change('MANUAL_GEAR_RATIOS.' + index, ratio);
            setNotice({kind: 'ok', text: 'Gear ' + (index + 1) + ' learned: ' + (ratio / 10).toFixed(1) +
                ' km/h per 1000 rpm. Save when done.'});
        });
    }
    function restart() {
        setOverlay(null); setBusy('Restarting bridge...');
        call('GET', 'reboot', null, error => {
            if (error) { fail('Restart failed')(error); return; }
            setBusy(''); setNotice({kind: 'ok', text: 'Restart requested. Reload settings when the bridge is back.'});
        });
    }
    // Firmware update: pick the .bin here, confirm, then post it over HTTP.
    function pickFirmware(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) { return; }
        confirm('Firmware update', 'Upload ' + file.name + ' (' + Math.ceil(file.size / 1024) + ' KB)? The bridge ' +
            'installs it and restarts; settings are kept. Keep this page open until it finishes.', 'Update',
            () => updateFirmware(file));
    }
    function updateFirmware(file) {
        setOverlay(null); setNotice(null); setBusy('Uploading firmware...');
        let cancel = null;
        cancel = uploadFirmware(window, updateUrl(bridge.endpoint), file, clock && clock.chip, fraction => {
            if (alive.current) {
                setBusy(fraction < 1 ? 'Uploading firmware ' + Math.floor(fraction * 100) + '%...' : 'Installing firmware...');
            }
        }, error => {
            pending.current = pending.current.filter(item => item !== cancel);
            if (!alive.current) { return; }
            if (error) { fail('Firmware update failed')(error); return; }
            setBusy(''); setNotice({kind: 'ok', text: 'Firmware installed. The bridge restarts; reload this page when it is back.'});
        });
        pending.current.push(cancel);
    }
    function confirm(title, text, action, run, previous) {
        setOverlay({type: 'confirm', title, text, action, run, back: previous || null});
    }

    function stepper(path, value, title) {
        const limits = range(path.replace(/\.\d+$/, ''));
        const n = typeof value === 'number' ? value : null;
        return <Stepper numeric label={title} text={n === null ? '' : String(n)} down={n !== null && n > limits[0]}
            up={n === null || limits[1] === null || n < limits[1]} onInput={text => change(path, number(text))}
            onStep={step => change(path, n === null ? limits[0] : n + step)} />;
    }
    function field(path) {
        if (path.charAt(0) === '@') { return action(path); }
        const value = getValue(draft, path);
        const info = label(path);
        const issue = issueFor(path);
        const tip = issue ? issue.message : info.tip;
        const choices = options(draft, path);
        if (Array.isArray(value) && path !== 'VIN') {
            return [<Row key={path} path={path} label={info.label} tip={tip} bad={!!issue} changed={isChanged(path)} />]
                .concat(value.map((item, index) => <Row key={path + '.' + index} path={path + '.' + index} mods="st-indent"
                    label={itemLabel(path, index)} changed={isChanged(path + '.' + index)}>
                    {stepper(path + '.' + index, item, info.label + ' ' + (index + 1))}
                    {path === 'MANUAL_GEAR_RATIOS' ? <span className="st-learn">
                        <Button disabled={busy} onClick={() => learnGear(index)}>Learn</Button></span> : null}</Row>));
        }
        const flags = {key: path, path, label: info.label, tip, bad: !!issue, changed: isChanged(path)};
        if (typeof value === 'boolean') {
            // The whole row toggles, not only the switch.
            return <Row {...flags} onTap={() => change(path, !value)}>
                <Switch on={value} label={info.label} onToggle={() => change(path, !value)} /></Row>;
        }
        if (choices) {
            return <Row {...flags} stack><Choice label={info.label} choices={choices} value={value}
                onPick={next => change(path, next)} onOpen={() => setOverlay({type: 'pick', path})} /></Row>;
        }
        if (typeof value === 'number' || value === null) { return <Row {...flags}>{stepper(path, value, info.label)}</Row>; }
        const vin = path === 'VIN';
        return <Row {...flags} stack><input type={/PASSWORD/.test(path) ? 'password' : 'text'} aria-label={info.label}
            className={'st-in' + (vin ? ' st-vin' : '')} maxLength={vin ? 17 : 64} autoComplete="off" spellCheck={false}
            value={vin ? vinText(value) : value} onInput={event => change(path, vin ?
                event.target.value.toUpperCase().split('').map(char => char.charCodeAt(0)) : event.target.value)} /></Row>;
    }
    function action(key) {
        const button = (text, run) => <Button disabled={busy} onClick={run}>{text}</Button>;
        const rows = {
            '@readVin': ['Read VIN from radio', 'Uses the radio type set in Protocol.',
                button('Read VIN', () => confirm('Read VIN', 'The bridge asks the radio for its VIN. After changing the ' +
                    'destination protocol, save and restart the bridge first.' +
                    (changed.length ? ' Your unsaved changes will be saved first.' : ''), 'Read VIN', readVin))],
            '@rtc': ['Bridge clock', 'This device: ' + stamp(now),
                <span className="st-val">{clock ? stamp(clock.rtc + now - clock.at) : 'Unknown'}</span>],
            '@syncTime': ['Set from this device', 'Copies this device\'s current time to the bridge.',
                button('Sync now', () => setTime(new Date()))],
            '@manualTime': ['Set manually', 'YYYY-MM-DD HH:MM', <span className="st-pair">
                <input type="text" className="st-in st-time" aria-label="Manual time" placeholder="2026-01-31 08:30"
                    value={manual} onInput={event => setManual(event.target.value)} />
                {button('Set', setManualTime)}</span>, true],
            '@firmware': ['Firmware version', clock && clock.chip ? 'Chip: ' + clock.chip : '',
                <span className="st-val">{clock ? clock.fw : 'Unknown'}</span>],
            // Plain text on the NAC: it has no internet and leaving the page drops the app.
            '@about': ['About', 'PSA VAN-CAN Bridge by morcibacsi', window.Device ?
                <span className="st-val">{PROJECT_URL.replace('https://', '')}</span> :
                <a className="st-val" href={PROJECT_URL} target="_blank" rel="noopener noreferrer">{PROJECT_URL.replace('https://', '')}</a>, true],
            '@reload': ['Reload from bridge', changed.length ? 'Discards unsaved changes.' : '',
                button('Reload', () => changed.length ? confirm('Reload settings', 'Discard ' + plural(changed.length, 'unsaved change') +
                    ' and reload from the bridge?', 'Reload', () => { setOverlay(null); load('Settings reloaded.'); }) :
                    load('Settings reloaded.'))],
            '@restart': ['Restart bridge', 'Needed after protocol or RTC changes.',
                button('Restart', () => confirm('Restart bridge', 'The bridge restarts and is unavailable for a moment.' +
                    (changed.length ? ' Unsaved changes are not included.' : ''), 'Restart', restart))],
            '@update': ['Firmware update', uploadBlocker(window, bridge) || 'Upload the firmware .bin built for this bridge.',
                <span><input type="file" ref={picker} accept=".bin,application/octet-stream" className="st-file"
                    aria-label="Firmware file" onChange={pickFirmware} />
                    <Button disabled={busy || !!uploadBlocker(window, bridge)}
                        onClick={() => picker.current && picker.current.click()}>Update</Button></span>],
            '@backup': ['Backup & restore', 'Copy or paste all settings as JSON.',
                button('Open', () => setOverlay({type: 'json', text: pretty(draft), message: ''}))]
        };
        const item = rows[key];
        return item ? <Row key={key} path={key} label={item[0]} tip={item[1]} stack={item[3]}>{item[2]}</Row> : null;
    }
    function nacConfirm(title, text, verb, run) {
        confirm(title, text, verb, () => { setOverlay(null); setNotice(null); run(); });
    }
    function summary(group) {
        if (group.key === 'nac-app') { return nacSummary(nac, group.allowed); }
        if (group.key === 'clock') { return clock ? 'RTC ' + stamp(clock.rtc + now - clock.at).slice(0, 16) : 'RTC time unknown'; }
        if (group.key === 'device') { return 'Firmware ' + (clock ? clock.fw : 'unknown'); }
        if (group.key === 'protocol') {
            return display(draft, 'SOURCE_PROTOCOL') + ' → ' + display(draft, 'DESTINATION_PROTOCOL') +
                ' · ' + display(draft, 'RADIO_TYPE');
        }
        const data = group.fields.filter(path => path.charAt(0) !== '@');
        const flags = data.filter(path => typeof getValue(draft, path) === 'boolean');
        if (flags.length === data.length) { return flags.filter(path => getValue(draft, path)).length + ' of ' + flags.length + ' on'; }
        return data.filter(path => flags.indexOf(path) === -1).map(path => display(draft, path))
            .filter((text, index, list) => list.indexOf(text) === index).slice(0, 3).join(' · ');
    }
    function nav() {
        return <Nav label="Setup sections" grid={!wide} active={active && active.key} onOpen={open} items={groups.map(group => {
            const count = changed.filter(path => sectionOf(path) === group).length;
            const bad = issues.some(issue => sectionOf(issue.path) === group);
            return {key: group.key, title: group.title, summary: summary(group),
                badge: count || bad ? <Dot kind={bad ? 'st-bad' : ''}>{bad ? '!' : count}</Dot> : null};
        })} />;
    }
    function buttons(list) {
        return <Buttons list={list.map(item => item && [item[0], item[1], item[2], !!busy])} />;
    }
    function overlayView() {
        if (overlay.type === 'pick') {
            return <div>
                {label(overlay.path).tip ? <p className="st-msg">{label(overlay.path).tip}</p> : null}
                <Options choices={options(draft, overlay.path)} value={getValue(draft, overlay.path)}
                    onPick={value => { change(overlay.path, value); setOverlay(null); }} />
            </div>;
        }
        if (overlay.type === 'review') {
            const review = {type: 'review'};
            return <div>
                {issues.length ? <p className="st-msg st-bad">Fix {issues.length === 1 ? 'this' : 'these'} before saving:</p> : null}
                {issues.length ? <div className="st-card">{issues.map((issue, index) => <Row key={'issue' + index} path={'issue' + index}
                    label={label(issue.path).label} tip={issue.message} bad onTap={jump(issue.path)} />)}</div> : null}
                {changed.length ? <div className="st-card">{changed.map(path => <Row key={path} path={path} label={label(path).label}
                    tip={display(saved, path) + ' → ' + display(draft, path)} changed onTap={jump(path)} />)}</div> :
                    <p className="st-msg">No unsaved changes.</p>}
                {buttons([changed.length && ['Discard changes', () => confirm('Discard changes', 'All unsaved changes will be lost.',
                    'Discard', () => { setDraft(copy(saved)); setOverlay(null); }, review)],
                ['Save', () => save(() => setOverlay(null)), true]])}
            </div>;
        }
        if (overlay.type === 'leave') {
            return <div>
                <p className="st-msg">{plural(changed.length, 'unsaved change')} will be lost if you leave now.</p>
                {buttons([['Save and leave', () => save(onExit), true], ['Discard and leave', onExit],
                    ['Keep editing', () => setOverlay(null)]])}
            </div>;
        }
        if (overlay.type === 'confirm') {
            return <div><p className="st-msg">{overlay.text}</p>
                {buttons([[overlay.action, overlay.run, true], ['Cancel', () => setOverlay(overlay.back)]])}</div>;
        }
        const lines = overlay.text.split('\n').reduce((sum, line) => sum + Math.ceil((line.length + 1) / 56), 0);
        return <div>
            <p className="st-msg">Copy this text to keep a backup, or paste a backup and apply it. Applied settings stay
                unsaved until you save. The text includes the Wi-Fi password if one is set.</p>
            <textarea aria-label="Settings JSON" rows={Math.max(4, lines + 1)} value={overlay.text} spellCheck={false}
                onInput={event => setOverlay({type: 'json', text: event.target.value, message: ''})} />
            {overlay.message ? <p className="st-msg st-bad" role="alert">{overlay.message}</p> : null}
            {buttons([['Apply', () => {
                try { setDraft(parseDraft(overlay.text, draft)); setOverlay(null); setNotice({kind: 'ok', text: 'Backup applied. Review and save.'}); }
                catch (error) { setOverlay({type: 'json', text: overlay.text, message: 'Not applied: ' + error.message}); }
            }, true], ['Show current settings', () => setOverlay({type: 'json', text: pretty(draft), message: ''})]])}
        </div>;
    }

    const titles = {review: 'Review changes', leave: 'Unsaved changes', json: 'Backup & restore'};
    const title = overlay ? (overlay.type === 'pick' ? label(overlay.path).label : overlay.title || titles[overlay.type]) :
        active ? active.title : 'Bridge setup';
    let content;
    if (!draft) {
        content = busy ? <p className="st-msg">{busy}</p> : buttons([['Try again', () => load(), true]]);
    } else if (overlay) { content = overlayView(); }
    else if (active && active.key === 'nac-app') {
        content = <div><p className="st-desc">{active.description}</p>
            <NacAppView nac={nac} allowed={active.allowed} reason={active.reason} busy={busy} onConfirm={nacConfirm}
                onLater={onExit} /></div>;
    } else if (active) {
        content = <div><p className="st-desc">{active.description}</p><div className="st-card">{active.fields.map(field)}</div></div>;
    } else { content = nav(); }
    const nacStatus = nac.running ? nacSummary(nac, true) : '';
    return <Frame root={root} wide={wide} label="Setup page" title={title} statusId="setup-status" onBack={back}
        backDisabled={nac.running}
        status={busy || nacStatus || (notice ? notice.text : bridge.demo ? 'Demo bridge · not connected to a device' : 'Bridge connected')}
        kind={busy || nacStatus ? '' : notice && notice.kind} nav={draft && nav()}
        resetKey={(overlay ? overlay.type + overlay.path : '') + (active ? active.key : '')}
        actions={changed.length ? <span>
            <button type="button" className={'st-chip' + (issues.length ? ' st-bad' : '')} onClick={() => setOverlay({type: 'review'})}>
                {issues.length ? issues.length + ' to fix' : changed.length + ' unsaved'}</button>
            <Button primary disabled={busy} onClick={() => save()}>Save</Button>
        </span> : null}>{content}</Frame>;
}
