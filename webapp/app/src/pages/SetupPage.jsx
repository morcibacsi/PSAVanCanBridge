import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {copy, getValue, setValue, sections, options, label, range, vinText, validate, parseDraft, display,
    changes} from '../setup/model';
import Scroller from '../components/Scroller';

const pad = n => (n < 10 ? '0' : '') + n;
function stamp(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
        pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}
function timeData(d) {
    return {year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
        hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds()};
}
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
// Two-space JSON with number arrays (VIN bytes, distances) kept on one line.
function pretty(config) {
    return JSON.stringify(config, null, 2).replace(/\[\s+([\d.,\s-]*?)\s+\]/g, (all, list) => '[' + list.replace(/\s+/g, ' ') + ']');
}
function number(text) { return /^\s*\d+\s*$/.test(text) ? Number(text) : null; }
// Short option sets become inline segments; long ones open a full-view picker.
function segmented(choices) {
    return choices.length <= 4 && choices.reduce((sum, choice) => sum + choice.label.length, 0) <= 40;
}

// Responsive settings editor: list -> detail on narrow screens (NAC SD, phones),
// sidebar + detail on wide screens (NAC HD/WHD, desktop). One set of rows for all sizes.
export default function SetupPage({bridge, onExit}) {
    const [saved, setSaved] = useState(null);
    const [draft, setDraft] = useState(null);
    const [section, setSection] = useState(null);
    const [overlay, setOverlay] = useState(null);
    const [busy, setBusy] = useState('');
    const [notice, setNotice] = useState(null);
    const [clock, setClock] = useState(null);
    const [now, setNow] = useState(Date.now());
    const [manual, setManual] = useState('');
    const [wide, setWide] = useState(false);
    const root = useRef(null);
    const pending = useRef([]);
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
                    at: Date.now(), fw: t.firmware_version});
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
    useLayoutEffect(() => {
        function measure() {
            const width = (root.current && root.current.clientWidth) || window.innerWidth || 0;
            setWide(width >= 900);
        }
        measure();
        const timer = setTimeout(measure, 0); // The loader mounts into a detached container.
        window.addEventListener('resize', measure, false);
        return () => { clearTimeout(timer); window.removeEventListener('resize', measure, false); };
    }, []);

    const groups = draft ? sections(draft) : [];
    const active = groups.filter(group => group.key === (section || (wide && groups[0] ? groups[0].key : '')))[0];
    const changed = draft ? changes(saved, draft) : [];
    const issues = draft ? validate(draft) : [];
    const ticking = !!active && active.key === 'clock' && !overlay;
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
    function restart() {
        setOverlay(null); setBusy('Restarting bridge...');
        call('GET', 'reboot', null, error => {
            if (error) { fail('Restart failed')(error); return; }
            setBusy(''); setNotice({kind: 'ok', text: 'Restart requested. Reload settings when the bridge is back.'});
        });
    }
    function confirm(title, text, action, run, previous) {
        setOverlay({type: 'confirm', title, text, action, run, back: previous || null});
    }

    function row(key, title, sub, control, flags) {
        flags = flags || {};
        return <div key={key} data-path={key} onClick={flags.tap}
            className={'st-row' + (flags.changed ? ' st-changed' : '') + (flags.tap ? ' st-tap' : '') +
                (flags.stack ? ' st-stack' : '') + (flags.indent ? ' st-indent' : '')}>
            <div className="st-txt"><span className="st-lbl">{title}</span>
                {sub ? <span className={'st-tip' + (flags.bad ? ' st-bad' : '')}>{sub}</span> : null}</div>
            <div className="st-ctl">{control}</div>
        </div>;
    }
    function stepper(path, value, title) {
        const limits = range(path.replace(/\.\d+$/, ''));
        const n = typeof value === 'number' ? value : null;
        return <span className="st-step">
            <button type="button" aria-label={'Decrease ' + title} disabled={n === null || n <= limits[0]}
                onClick={() => change(path, n - 1)}>-</button>
            <input type="text" pattern="[0-9]*" aria-label={title} value={n === null ? '' : String(n)}
                onInput={event => change(path, number(event.target.value))} />
            <button type="button" aria-label={'Increase ' + title} disabled={n !== null && limits[1] !== null && n >= limits[1]}
                onClick={() => change(path, n === null ? limits[0] : n + 1)}>+</button>
        </span>;
    }
    function field(path) {
        if (path.charAt(0) === '@') { return action(path); }
        const value = getValue(draft, path);
        const info = label(path);
        const issue = issueFor(path);
        const sub = issue ? issue.message : info.tip;
        const flags = {changed: isChanged(path), bad: !!issue};
        const choices = options(draft, path);
        if (Array.isArray(value) && path !== 'VIN') {
            return [row(path, info.label, sub, null, flags)].concat(value.map((item, index) => {
                const title = info.label + ' ' + (index + 1);
                return row(path + '.' + index, 'Threshold ' + (index + 1), '', stepper(path + '.' + index, item, title),
                    {changed: isChanged(path + '.' + index), indent: true});
            }));
        }
        if (typeof value === 'boolean') {
            flags.tap = () => change(path, !value); // The whole row toggles, not only the switch.
            return row(path, info.label, sub, <button type="button" role="switch" aria-checked={value ? 'true' : 'false'}
                aria-label={info.label} className={'st-sw' + (value ? ' on' : '')}
                onClick={event => { event.stopPropagation(); change(path, !value); }} />,
            flags);
        }
        flags.stack = true; // On phones these controls move below the label.
        if (choices) {
            const current = choices.filter(choice => choice.value === value)[0];
            return row(path, info.label, sub, segmented(choices) ? <span className={'st-seg st-seg' + choices.length}>
                {choices.map(choice => <button type="button" key={choice.value} aria-pressed={choice === current ? 'true' : 'false'}
                    className={choice === current ? 'on' : ''} onClick={() => change(path, choice.value)}>{choice.label}</button>)}
            </span> : <button type="button" className="st-pick" aria-label={info.label + ': ' + (current ? current.label : value)}
                onClick={() => setOverlay({type: 'pick', path})}>{current ? current.label : 'Unknown: ' + value}</button>,
            flags);
        }
        if (typeof value === 'number' || value === null) {
            flags.stack = false;
            return row(path, info.label, sub, stepper(path, value, info.label), flags);
        }
        const vin = path === 'VIN';
        return row(path, info.label, sub, <input type={/PASSWORD/.test(path) ? 'password' : 'text'} aria-label={info.label}
            className={'st-in' + (vin ? ' st-vin' : '')} maxLength={vin ? 17 : 64} autoComplete="off" spellCheck={false}
            value={vin ? vinText(value) : value} onInput={event => change(path, vin ?
                event.target.value.toUpperCase().split('').map(char => char.charCodeAt(0)) : event.target.value)} />,
        flags);
    }
    function button(text, run, primary) {
        return <button type="button" className={primary ? 'st-primary' : ''} disabled={!!busy} onClick={run}>{text}</button>;
    }
    function action(key) {
        const rows = {
            '@readVin': () => row(key, 'Read VIN from radio', 'Uses the radio type set in Protocol.',
                button('Read VIN', () => confirm('Read VIN', 'The bridge asks the radio for its VIN. After changing the ' +
                    'destination protocol, save and restart the bridge first.' +
                    (changed.length ? ' Your unsaved changes will be saved first.' : ''), 'Read VIN', readVin))),
            '@rtc': () => row(key, 'Bridge clock', 'This device: ' + stamp(now),
                <span className="st-val">{clock ? stamp(clock.rtc + now - clock.at) : 'Unknown'}</span>),
            '@syncTime': () => row(key, 'Set from this device', 'Copies this device\'s current time to the bridge.',
                button('Sync now', () => setTime(new Date()))),
            '@manualTime': () => row(key, 'Set manually', 'YYYY-MM-DD HH:MM', <span className="st-pair">
                <input type="text" className="st-in st-time" aria-label="Manual time" placeholder="2026-01-31 08:30"
                    value={manual} onInput={event => setManual(event.target.value)} />
                {button('Set', setManualTime)}</span>, {stack: true}),
            '@firmware': () => row(key, 'Firmware version', '', <span className="st-val">{clock ? clock.fw : 'Unknown'}</span>),
            '@reload': () => row(key, 'Reload from bridge', changed.length ? 'Discards unsaved changes.' : '',
                button('Reload', () => changed.length ? confirm('Reload settings', 'Discard ' + plural(changed.length, 'unsaved change') +
                    ' and reload from the bridge?', 'Reload', () => { setOverlay(null); load('Settings reloaded.'); }) :
                    load('Settings reloaded.'))),
            '@restart': () => row(key, 'Restart bridge', 'Needed after protocol or RTC changes.',
                button('Restart', () => confirm('Restart bridge', 'The bridge restarts and is unavailable for a moment.' +
                    (changed.length ? ' Unsaved changes are not included.' : ''), 'Restart', restart))),
            '@update': () => row(key, 'Firmware update', 'Not available over this connection yet.',
                <button type="button" disabled>Update</button>),
            '@backup': () => row(key, 'Backup & restore', 'Copy or paste all settings as JSON.',
                button('Open', () => setOverlay({type: 'json', text: pretty(draft), message: ''})))
        };
        return rows[key] ? rows[key]() : null;
    }
    function summary(group) {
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
        return <nav className={'st-nav' + (wide ? '' : ' st-grid')} aria-label="Setup sections">
            {groups.map(group => {
                const count = changed.filter(path => sectionOf(path) === group).length;
                const bad = issues.some(issue => sectionOf(issue.path) === group);
                return <button type="button" key={group.key} onClick={() => open(group.key)}
                    className={'st-item' + (active === group ? ' on' : '')} aria-current={active === group ? 'page' : undefined}>
                    <span className="st-ititle">{group.title}
                        {count || bad ? <span className={'st-dot' + (bad ? ' st-bad' : '')}>{bad ? '!' : count}</span> : null}</span>
                    <span className="st-isum">{summary(group)}</span>
                </button>;
            })}
        </nav>;
    }
    function buttons(list) {
        return <div className="st-btns">{list.filter(Boolean).map(item => <button type="button" key={item[0]}
            className={item[2] ? 'st-primary' : ''} disabled={!!busy} onClick={item[1]}>{item[0]}</button>)}</div>;
    }
    function overlayView() {
        if (overlay.type === 'pick') {
            const value = getValue(draft, overlay.path);
            return <div>
                {label(overlay.path).tip ? <p className="st-msg">{label(overlay.path).tip}</p> : null}
                <div className="st-opts">{options(draft, overlay.path).map(choice => <button type="button" key={choice.value}
                    className={'st-opt' + (choice.value === value ? ' on' : '')} aria-pressed={choice.value === value ? 'true' : 'false'}
                    onClick={() => { change(overlay.path, choice.value); setOverlay(null); }}>{choice.label}</button>)}</div>
            </div>;
        }
        if (overlay.type === 'review') {
            const review = {type: 'review'};
            return <div>
                {issues.length ? <p className="st-msg st-bad">Fix {issues.length === 1 ? 'this' : 'these'} before saving:</p> : null}
                {issues.length ? <div className="st-card">{issues.map((issue, index) => row('issue' + index,
                    label(issue.path).label, issue.message, null, {bad: true, tap: jump(issue.path)}))}</div> : null}
                {changed.length ? <div className="st-card">{changed.map(path => row(path, label(path).label,
                    display(saved, path) + ' → ' + display(draft, path), null,
                    {changed: true, tap: jump(path)}))}</div> : <p className="st-msg">No unsaved changes.</p>}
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
    const status = busy || (notice ? notice.text : bridge.demo ? 'Demo bridge · not connected to a device' : 'Bridge connected');
    let content;
    if (!draft) {
        content = busy ? <p className="st-msg">{busy}</p> : <div>{buttons([['Try again', () => load(), true]])}</div>;
    } else if (overlay) { content = overlayView(); }
    else if (active) {
        content = <div><p className="st-desc">{active.description}</p><div className="st-card">{active.fields.map(field)}</div></div>;
    } else { content = nav(); }
    return <section ref={root} className={'st' + (wide ? ' st-wide' : '')} aria-label="Setup page">
        <div className="st-bar">
            <button type="button" className="st-back" aria-label="Back" onClick={back} />
            <span className="st-acts">{changed.length ? <span>
                <button type="button" className={'st-chip' + (issues.length ? ' st-bad' : '')} onClick={() => setOverlay({type: 'review'})}>
                    {issues.length ? issues.length + ' to fix' : changed.length + ' unsaved'}</button>
                <button type="button" className="st-primary" disabled={!!busy} onClick={() => save()}>Save</button>
            </span> : null}</span>
            <div className="st-head"><h1 className="st-title">{title}</h1>
                <div className={'st-sub' + (busy ? '' : notice ? ' st-' + notice.kind : '')} role="status" data-testid="setup-status">{status}</div></div>
        </div>
        {wide && draft ? <div className="st-side"><Scroller label="sections">{nav()}</Scroller></div> : null}
        <div className="st-main"><Scroller label="settings" resetKey={(overlay ? overlay.type + overlay.path : '') + (active ? active.key : '')}>
            {content}</Scroller></div>
    </section>;
}
