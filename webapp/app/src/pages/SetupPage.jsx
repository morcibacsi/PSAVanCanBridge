import React, {useLayoutEffect, useRef, useState} from 'react';
import {initialConfig, getValue, setValue, sections, options, label, vinText, validate, parseDraft} from '../setup/model';
import TapChoice from '../components/TapChoice';

function SetupField({config, path, change, help}) {
    const value = getValue(config, path);
    const description = label(path);
    const choices = options(config, path);
    const id = 'setup-' + path;
    const update = next => change(path, next);
    const numeric = typeof value === 'number' || value === null;
    const numberValue = text => text.trim() === '' || !isFinite(Number(text)) ? null : Number(text);
    let control;
    if (typeof value === 'boolean') {
        control = <label className="setup-toggle" htmlFor={id}>
            <input id={id} type="checkbox" checked={value} onChange={event => update(event.target.checked)} />
            {value ? 'Enabled' : 'Disabled'}
        </label>;
    } else if (choices && choices.length) {
        control = <TapChoice id={id} label={description.label} options={choices} value={value} onChange={update} />;
    } else if (path === 'VIN') {
        control = <input id={id} type="text" maxLength={17} value={vinText(value)} autoComplete="off"
            onInput={event => update(event.target.value.toUpperCase().split('').map(char => char.charCodeAt(0)))} />;
    } else if (Array.isArray(value)) {
        control = <div className="setup-array">{value.map((number, index) => (
            <label key={index}>{index + 1}
                <input type="text" aria-label={description.label + ' ' + (index + 1)} value={number === null ? '' : number}
                    onInput={event => update(value.map((item, i) => i === index ? numberValue(event.target.value) : item))} />
            </label>
        ))}</div>;
    } else {
        control = <input id={id} type={path.indexOf('PASSWORD') !== -1 ? 'password' : 'text'}
            value={value === null ? '' : value} autoComplete="off"
            onInput={event => update(numeric ? numberValue(event.target.value) : event.target.value)} />;
    }
    return <div className="setup-field">
        <label className="setup-label" htmlFor={Array.isArray(value) && path !== 'VIN' ? undefined : id}>{description.label}</label>
        <button className="setup-field-help" type="button" aria-label={'Help: ' + description.label} onClick={help}>?</button>
        {control}
    </div>;
}

export default function SetupPage() {
    const [config, setConfig] = useState(initialConfig);
    const [tab, setTab] = useState('protocol');
    const [view, setView] = useState('edit');
    const [menuPage, setMenuPage] = useState(0);
    const [index, setIndex] = useState(0);
    const [dirty, setDirty] = useState(false);
    const [message, setMessage] = useState('Sample settings only. No device is connected.');
    const [json, setJson] = useState('');
    const [manualTime, setManualTime] = useState('');
    const [reset, setReset] = useState(false);
    const [text, setText] = useState({title: '', content: '', page: 0, back: 'menu'});
    const jsonBox = useRef(null);
    const screen = useRef(null);
    const [layout, setLayout] = useState({columns: 2, rows: 2});
    // Measure available space, not device identities. Cards have a bounded height
    // so pagination always contains whole controls, including array inputs.
    useLayoutEffect(() => {
        function measure() {
            if (!screen.current || !screen.current.clientWidth || !screen.current.clientHeight) { return; }
            const columns = Math.max(1, Math.min(2, Math.floor(screen.current.clientWidth / 330)));
            const rows = Math.max(1, Math.floor((screen.current.clientHeight - 12) / 88));
            setLayout(current => current.columns === columns && current.rows === rows ? current : {columns, rows});
        }
        measure();
        const timer = window.setTimeout(measure, 0); // The loader mounts into a detached container.
        window.addEventListener('resize', measure, false);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('resize', measure, false);
        };
    }, []);
    const groups = sections(config);
    const menu = groups.concat([
        {key: 'device', title: 'Device & clock'},
        {key: 'draft', title: 'Review draft'},
        {key: 'json', title: 'Import / export'}
    ]);
    const pageCount = Math.ceil(menu.length / 4);
    const currentMenuPage = Math.min(menuPage, pageCount - 1);
    const active = groups.filter(group => group.key === tab)[0];
    const capacity = layout.columns * layout.rows;
    const fieldPages = active ? Math.ceil(active.fields.length / capacity) : 1;
    const fieldIndex = active ? Math.min(index, fieldPages - 1) * capacity : index;
    const deviceActions = [
        {title: 'Device status', note: 'Firmware and RTC time: not connected.', button: 'Read device status'},
        {title: 'Sync RTC', note: 'Set the bridge clock using the current local time.', button: 'Sync RTC now'},
        {title: 'Manual RTC time', note: 'Enter YYYY-MM-DD HH:MM:SS.', button: 'Set manual time'},
        {title: 'Read radio VIN', note: 'Save and restart after protocol changes before reading the radio VIN.', button: 'Read VIN from radio'},
        {title: 'Restart bridge', note: 'Device commands are not connected yet.', button: 'Reboot bridge'},
        {title: 'Firmware update', note: 'Binary upload and restart handling will be added with the command protocol.', button: 'Update firmware'}
    ];
    const total = active ? fieldPages : tab === 'device' ? deviceActions.length : 1;
    const item = Math.min(index, total - 1);
    const lines = [];
    text.content.split('\n').forEach(line => {
        const wrapped = line.match(/[\s\S]{1,40}/g) || [''];
        lines.push.apply(lines, wrapped);
    });
    const chunks = [];
    for (let line = 0; line < lines.length; line += 5) { chunks.push(lines.slice(line, line + 5).join('\n')); }
    const title = view === 'menu' ? 'Bridge setup' : view === 'text' ? text.title :
        active ? active.title : tab === 'json' ? 'Draft JSON' : tab === 'device' ? deviceActions[item].title : 'Review draft';
    function open(key) {
        setTab(key); setIndex(0); setView('edit'); setReset(false);
        if (key === 'json') { setJson(JSON.stringify(config, null, 2)); }
    }
    function showText(title, content) {
        setText({title, content, page: 0, back: view === 'text' ? text.back : view}); setView('text');
    }
    function change(path, value) {
        setConfig(setValue(config, path, value)); setDirty(true);
        setMessage('Draft changed. Nothing has been sent to the device.');
    }
    function check() {
        const errors = validate(config);
        const result = errors.length ? errors.join('\n') : 'Draft is valid. Device saving is not connected yet.';
        setMessage(result); showText('Draft validation', result);
    }
    function importJson() {
        try {
            setConfig(parseDraft(json, config)); setDirty(true);
            setMessage('JSON loaded into the sample draft. Nothing has been saved to a device.');
        } catch (error) { setMessage('Import failed: ' + error.message); }
    }
    function moveJson(direction) {
        const box = jsonBox.current;
        box.scrollTop += direction * Math.max(1, box.clientHeight - 24);
    }
    function fieldHelp(field) {
        showText('Setting help', label(field).label + '\n\n' +
            (label(field).tip || (active && active.description) || 'No additional help.'));
    }
    return <section className={'setup-page' + (view === 'menu' ? ' setup-selecting' : '')} aria-label="Setup page">
        <div className="setup-heading">
            <h1>{title}</h1><span className="setup-sample">SAMPLE</span>
            <span className="app-muted">{dirty ? 'Draft edited' : 'Not connected'}</span>
        </div>
        <nav className="setup-sidebar" aria-label="Setup sections">
            {menu.map(group => <button type="button" key={group.key} aria-current={tab === group.key ? 'page' : undefined}
                onClick={() => open(group.key)}>{group.title}</button>)}
        </nav>
        <div className="setup-screen" ref={screen}>
            {view === 'menu' && <nav className="setup-menu" aria-label="Setup sections">
                {menu.slice(currentMenuPage * 4, currentMenuPage * 4 + 4).map(group => (
                    <button type="button" key={group.key} onClick={() => open(group.key)}>{group.title}</button>
                ))}
            </nav>}
            {view === 'text' && <p className="setup-explanation">{chunks[text.page]}</p>}
            {view === 'edit' && active && <div className="setup-fields">
                {active.fields.slice(fieldIndex, fieldIndex + capacity).map(field => <div className="setup-field-cell" key={field}
                    style={{width: (100 / layout.columns) + '%'}}>
                    <SetupField config={config} path={field} change={change} help={() => fieldHelp(field)} />
                </div>)}
            </div>}
            {view === 'edit' && tab === 'device' && <div>
                <p className="app-muted">{deviceActions[item].note}</p>
                {item === 2 && <input type="text" aria-label="Manual RTC time" value={manualTime}
                    onInput={event => setManualTime(event.target.value)} />}
                <button type="button" disabled>{deviceActions[item].button}</button>
            </div>}
            {view === 'edit' && tab === 'draft' && (reset ? <div>
                <p>Discard this draft and restore the sample settings?</p>
                <button type="button" onClick={() => {
                    setConfig(initialConfig()); setDirty(false); setReset(false);
                    setMessage('Sample settings restored. No device is connected.');
                }}>Discard draft</button>
                <button type="button" onClick={() => setReset(false)}>Keep editing</button>
            </div> : <div>
                <p>Sample draft only. Changes are lost when you leave Setup.</p>
                <button type="button" onClick={check}>Validate draft</button>
                <button type="button" disabled>Save to device</button>
                <button type="button" onClick={() => setReset(true)}>Reset sample</button>
            </div>)}
            {view === 'edit' && tab === 'json' && <div className="setup-json-editor">
                <textarea id="setup-json" aria-label="Draft JSON" ref={jsonBox} value={json} wrap="soft" spellCheck={false}
                    onInput={event => setJson(event.target.value)} />
                <div className="setup-json-actions">
                    <button type="button" onClick={() => moveJson(-1)}>Previous JSON lines</button>
                    <button type="button" onClick={() => moveJson(1)}>Next JSON lines</button>
                    <button type="button" onClick={importJson}>Import draft JSON</button>
                    <button type="button" onClick={() => setJson(JSON.stringify(config, null, 2))}>Show current draft</button>
                </div>
            </div>}
        </div>
        <nav className="setup-step-controls" aria-label="Setup navigation">
            {view === 'menu' ? <>
                <button type="button" disabled={currentMenuPage === 0} onClick={() => setMenuPage(currentMenuPage - 1)}>Previous sections</button>
                <span>Sections {currentMenuPage + 1} / {pageCount}</span>
                <button type="button" disabled={currentMenuPage === pageCount - 1} onClick={() => setMenuPage(currentMenuPage + 1)}>Next sections</button>
            </> : view === 'text' ? <>
                <button type="button" onClick={() => setView(text.back)}>Back</button>
                <button type="button" disabled={text.page === 0} onClick={() => setText({...text, page: text.page - 1})}>Previous text</button>
                <span>{text.page + 1} / {chunks.length}</span>
                <button type="button" disabled={text.page === chunks.length - 1} onClick={() => setText({...text, page: text.page + 1})}>Next text</button>
            </> : <>
                <button type="button" onClick={() => { setView('menu'); setReset(false); }}>Sections</button>
                <button type="button" disabled={item === 0} onClick={() => setIndex(item - 1)}>Previous page</button>
                <span>Page {item + 1} / {total}</span>
                <button type="button" disabled={item === total - 1} onClick={() => setIndex(item + 1)}>Next page</button>
                <button type="button" onClick={() => showText('Help', active ?
                    active.title + '\n\n' + (active.description || 'Use the ? button beside a setting for help with that field.') :
                    tab === 'json' ? 'Copy JSON to export or paste to import. JSON includes Wi-Fi credentials if entered. No data is sent to a device.' :
                    'Device commands are not connected. Sample edits are discarded when you leave Setup.')}>Help</button>
            </>}
        </nav>
        <div className="setup-feedback">
            <p role="status" aria-live="polite" data-testid="setup-status">{message}</p>
            <button type="button" onClick={() => showText('Message', message)}>Message</button>
        </div>
    </section>;
}
