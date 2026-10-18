import {useLayoutEffect, useRef, useState} from 'react';
import {MAX_FILE_BYTES, parseDefinition, initialZones, visibleFields, hex, bytes, fieldValue, editField, zoneTitle, stepValue}
    from '../telecoding/model';
import {plural, clip} from '../format';
import {useWide, Frame, Nav, Dot, Row, Switch, Choice, Options, Stepper, Buttons, Button, Chip} from '../components/ui';
import {defaultBridgeUrl} from '../telecoding/transport';
import useDiagnostics from '../telecoding/useDiagnostics';

const LINK_STATUS = {closed: 'Not connected · Local drafts only', connecting: 'Connecting to the bridge…', open: 'Connected to the bridge'};
const RESULTS = 40;
const spaced = list => hex(list).replace(/(..)(?!$)/g, '$1 ');

// Definition-driven ECU editor in the Setup layout. Many zones are reached in steps:
// group (definition tab) -> zone -> setting rows, plus Find across every setting name.
export default function TelecodingPage({platform, onExit}) {
    const [definition, setDefinition] = useState(null);
    const [zones, setZones] = useState([]);
    const [section, setSection] = useState(null);
    const [zoneIndex, setZoneIndex] = useState(null);
    const [overlay, setOverlay] = useState(null);
    const [texts, setTexts] = useState({});
    const [focus, setFocus] = useState(null);
    const [key, setKey] = useState(0);
    const [message, setMessage] = useState(null);
    const [url, setUrl] = useState(() => defaultBridgeUrl(platform && platform.endpoint, window.location));
    const diag = useDiagnostics();
    const loaded = useRef(null);
    loaded.current = definition;
    const reader = useRef(null);
    const edited = useRef(0);
    const alive = useRef(true);
    const [wide, root] = useWide();
    useLayoutEffect(() => () => {
        alive.current = false;
        if (reader.current && reader.current.readyState === 1) { reader.current.abort(); }
    }, []);
    // Find jumps to a setting: scroll its row to the top of the settings view (after the Scroller reset).
    useLayoutEffect(() => {
        let node = focus && root.current ? root.current.querySelector('[data-path="' + focus + '"]') : null;
        const top = node ? node.offsetTop : 0;
        while (node && !/\bsc-body\b/.test(node.className)) { node = node.parentNode; }
        if (node) { node.scrollTop = Math.max(0, top - 8); }
    }, [focus, zoneIndex]);

    const available = typeof window.FileReader === 'function';
    const dirty = index => hex(zones[index].baseline) !== hex(zones[index].draft);
    const modified = definition ? definition.zones.map((item, index) => index).filter(dirty) : [];
    edited.current = modified.length;
    const groups = [];
    if (definition) {
        definition.zones.forEach((item, index) => {
            let group = groups.filter(entry => entry.key === item.tab)[0];
            if (!group) { group = {key: item.tab, zones: []}; groups.push(group); }
            group.zones.push(index);
        });
    }
    const current = section || (wide || !definition ? 'ecu' : null);
    const group = groups.filter(entry => entry.key === current)[0];
    const zone = definition && zoneIndex !== null ? definition.zones[zoneIndex] : null;
    const state = zone ? zones[zoneIndex] : null;

    function note(text, kind) { setMessage({kind: kind || 'ok', text}); }
    function open(next) { setSection(next); setZoneIndex(null); setOverlay(null); setFocus(null); }
    function openZone(index, field) {
        setSection(definition.zones[index].tab); setZoneIndex(index); setTexts({}); setOverlay(null);
        setFocus(typeof field === 'string' ? 'f' + field : null);
    }
    function confirm(title, text, action, run, cancel) {
        setOverlay({type: 'confirm', title, text, action, run, cancel: cancel || 'Cancel', back: overlay});
    }
    function back() {
        if (diag.busy) { return; }
        if (overlay) { setOverlay(overlay.back || null); }
        else if (zone) { setZoneIndex(null); setFocus(null); }
        else if (section && !wide && definition) { setSection(null); }
        else if (modified.length) {
            confirm('Leave Telecoding', 'Discard ' + plural(modified.length, 'edited zone') + '? Local drafts are not kept after leaving.',
                'Discard and leave', onExit);
        } else { onExit(); }
    }

    function install(next) {
        setDefinition(next); setZones(initialZones(next)); setKey(0); setSection(null); setZoneIndex(null);
        setOverlay(null); setTexts({}); setFocus(null);
        note('Definition loaded. Zones are zero-filled until read from the ECU.' +
            (next.external ? ' External includes are not loaded.' : ''));
    }
    function load(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file || !available) { return; }
        if (file.size > MAX_FILE_BYTES) { note('Definition exceeds 2 MiB.', 'error'); return; }
        if (reader.current && reader.current.readyState === 1) { reader.current.abort(); }
        const next = new window.FileReader();
        reader.current = next;
        const failed = () => note('Could not read the local file. The current draft is unchanged.', 'error');
        next.onload = () => {
            if (!alive.current || reader.current !== next) { return; }
            try {
                const parsed = parseDefinition(String(next.result));
                if (edited.current) {
                    confirm('Replace definition', 'Load ' + parsed.name + ' and discard ' + plural(edited.current, 'edited zone') + '?',
                        'Replace draft', () => install(parsed), 'Keep current');
                } else { install(parsed); }
            } catch (error) { note('Definition not loaded: ' + error.message, 'error'); }
        };
        next.onerror = () => { if (alive.current && reader.current === next) { failed(); } };
        try { next.readAsText(file); } catch (error) { failed(); }
    }

    // Zone edits. Validate against the rendered draft, then apply to the latest one:
    // several input events can arrive before Preact re-renders.
    function replace(draft, baseline) {
        const index = zoneIndex;
        setZones(list => list.map((item, i) => i === index ? {baseline: baseline || item.baseline, draft,
            ecu: baseline ? false : item.ecu} : item));
        setTexts({});
    }
    function edit(field, value) {
        editField(field, state.draft, value);
        const index = zoneIndex;
        setZones(list => list.map((item, i) => {
            if (i !== index) { return item; }
            try { return {baseline: item.baseline, draft: editField(field, item.draft, value), ecu: item.ecu}; } catch (error) { return item; }
        }));
    }
    function update(field, value) {
        try { edit(field, value); setTexts({}); setMessage(null); } catch (error) { note(error.message, 'error'); }
    }
    function type(field, text) {
        let error = '';
        try { edit(field, text); } catch (problem) { error = problem.message; }
        setTexts(list => {
            const result = {};
            Object.keys(list).forEach(name => { result[name] = list[name]; });
            result[field.key] = {text, error};
            return result;
        });
    }
    function applyRaw(baseline) {
        try {
            const parsed = bytes(overlay.text);
            replace(parsed, baseline ? parsed.slice() : null); setOverlay(null);
            note(baseline ? 'Local baseline set. Nothing has been sent to an ECU.' : 'Local draft updated. Nothing has been sent to an ECU.');
        } catch (error) { setOverlay({type: 'raw', text: overlay.text, error: error.message}); note(error.message, 'error'); }
    }

    // ECU traffic goes through useDiagnostics; this page only maps zones to bytes and back.
    // A zone counts as read (`ecu`) while its baseline holds the bytes last read from the ECU.
    const target = () => ({protocol: definition.protocol, tx: definition.tx, rx: definition.rx});
    const readable = index => !!zones[index].ecu;
    function connect() {
        diag.connect(url.replace(/^\s+|\s+$/g, ''), error => note(error ? 'Connection failed: ' + error.message :
            'Connected to the bridge.', error ? 'error' : 'ok'));
    }
    function setZone(source, id, next) {
        if (loaded.current !== source) { return; }
        const index = source.zones.map(item => item.id).indexOf(String(id).toUpperCase());
        setZones(list => list.map((item, i) => i === index ? next(item) : item));
    }
    function summary(done, failed, verb) {
        return verb + ' ' + plural(done.length, 'zone') + (failed.length ? '; ' + failed.length + ' failed: ' +
            clip(failed.join(', '), 30) + ' (see Log)' : '') + '.';
    }
    function readEcu(indexes) {
        const source = definition;
        function run() {
            const failed = [];
            const read = [];
            setOverlay(null); setTexts({}); setMessage(null);
            diag.read(target(), indexes.map(index => source.zones[index].id), (id, error, data) => {
                let parsed = null;
                if (!error) { try { parsed = bytes(data); } catch (problem) { parsed = null; } }
                if (!parsed) { failed.push(id); return; }
                read.push(id);
                setZone(source, id, () => ({baseline: parsed, draft: parsed.slice(), ecu: true}));
            }, error => {
                if (error) { note('Read failed: ' + error.message, 'error'); return; }
                note(summary(read, failed, 'Read'), failed.length ? 'error' : 'ok');
            });
        }
        const replaced = indexes.filter(dirty);
        if (replaced.length) {
            confirm('Read from ECU', 'Reading replaces ' + plural(replaced.length, 'edited zone') + ' with the bytes from the ECU.',
                'Read and replace', run);
        } else { run(); }
    }
    function writeEcu(indexes) {
        const source = definition;
        const targets = indexes.filter(index => dirty(index) && readable(index));
        const skipped = indexes.filter(index => dirty(index) && !readable(index));
        if (!targets.length) {
            note(skipped.length ? 'Edited zones must be read from the ECU before they can be written.' : 'No edited zones to write.', 'error');
            return;
        }
        const keyItem = source.keys[key];
        const ids = targets.map(index => source.zones[index].id);
        const text = 'Write ' + plural(targets.length, 'zone') + ' (' + clip(ids.join(', '), 60) + ') to ' + clip(source.name, 40) + '. ' +
            (keyItem ? 'The ECU is unlocked with key "' + keyItem.label + '". ' : 'No key: the ECU is not unlocked. ') +
            (source.protocol === 'uds' ? 'A traceability record is written afterwards. ' : '') +
            (skipped.length ? plural(skipped.length, 'edited zone') + ' not read from the ECU will be skipped. ' : '') +
            'Keep the ignition on until it finishes.';
        confirm('Write to ECU', text, 'Write to ECU', () => {
            const payload = targets.map(index => ({id: source.zones[index].id, hex: hex(zones[index].draft), expect: hex(zones[index].baseline)}));
            const failed = [];
            setOverlay(null); setTexts({}); setMessage(null);
            diag.write(target(), {key: keyItem ? keyItem.value : '', zones: payload}, (id, error) => {
                if (error) { failed.push(id); return; }
                // The baseline becomes the bytes actually written, even if the draft was edited meanwhile.
                const sent = payload.filter(entry => entry.id === id)[0];
                setZone(source, id, item => ({baseline: bytes(sent.hex), draft: item.draft, ecu: true}));
            }, (error, result) => {
                if (error) { note('Write failed: ' + error.message + ' Nothing more was written.', 'error'); return; }
                const trace = result.traceability === null ? '' : result.traceability === 'ok' ? ' Traceability written.' :
                    ' Traceability failed: ' + result.traceability;
                note(summary(result.written, failed, 'Wrote') + trace, failed.length || (result.traceability && result.traceability !== 'ok') ?
                    'error' : 'ok');
            });
        });
    }

    function pick(title, choices, value, choose) {
        setOverlay({type: 'pick', title, choices, value, choose});
    }
    function choice(title, choices, value, choose) {
        return <Choice label={title} choices={choices} value={value} unknown={value.toString(16).toUpperCase()} onPick={choose}
            onOpen={() => pick(title, choices, value, choose)} />;
    }
    function field(item) {
        const value = fieldValue(item, state.draft);
        const entry = texts[item.key];
        const id = 'telecoding-field-' + item.key;
        const flags = {key: item.key, path: 'f' + item.key, label: item.name, bad: !!(entry && entry.error),
            changed: state.baseline.length === state.draft.length ? fieldValue(item, state.baseline) !== value : true,
            mods: focus === 'f' + item.key ? 'tc-hit' : '',
            tip: entry && entry.error ? entry.error : 'Byte ' + item.byte + (item.masked ? ' · mask ' +
                item.mask.toString(16).toUpperCase() : item.range > 1 ? '–' + (item.byte + item.range - 1) : '')};
        if (!item.supported) { return <Row {...flags} tip={'Unsupported type "' + item.type + '"; use Raw bytes.'} />; }
        if (item.type === 'checkbox') {
            return <Row {...flags} onTap={() => update(item, !value)}>
                <Switch id={id} on={value} label={item.name} onToggle={() => update(item, !value)} /></Row>;
        }
        if (item.type === 'combobox') { return <Row {...flags} stack>{choice(item.name, item.choices, value, next => update(item, next))}</Row>; }
        const text = entry ? entry.text : value;
        if (item.masked && !item.ascii) {
            const down = stepValue(item, state.draft, -1);
            const up = stepValue(item, state.draft, 1);
            return <Row {...flags}><Stepper id={id} label={item.name} text={text} down={down !== null} up={up !== null}
                onStep={step => update(item, step < 0 ? down : up)} onInput={next => type(item, next)} /></Row>;
        }
        return <Row {...flags} stack><input type="text" id={id} aria-label={item.name} value={text} autoComplete="off"
            spellCheck={false} className={'st-in' + (item.ascii ? '' : ' tc-hex')} onInput={event => type(item, event.target.value)} /></Row>;
    }

    function fileRow(title) {
        return <Row path="@file" label={title} stack tip={available ? 'Choose a JSON file on this PC. Nothing is uploaded or sent to an ECU.' :
            'File selection is unavailable here. Load definitions on a PC for now.'}>
            <input type="file" id="telecoding-file" className="tc-file" accept=".json,application/json" disabled={!available}
                onChange={load} /></Row>;
    }
    function connection() {
        const open = diag.state === 'open';
        return <div className="st-card">
            <Row label="Bridge WebSocket" stack tip="Diagnostic socket of the bridge; defaults to /ws on the host this app was opened from.">
                <input type="text" id="telecoding-url" className="st-in" aria-label="Bridge WebSocket URL" value={url} autoComplete="off"
                    spellCheck={false} disabled={diag.state !== 'closed'} onInput={event => setUrl(event.target.value)} /></Row>
            <Row label="Connection" tip={LINK_STATUS[diag.state]}>
                {open ? <Button disabled={diag.busy} onClick={diag.disconnect}>Disconnect</Button> :
                    <Button primary disabled={diag.state !== 'closed' || !/^wss?:\/\/\S+$/.test(url)} onClick={connect}>Connect</Button>}</Row>
            <Row label="Log" tip={diag.log.length ? plural(diag.log.length, 'line') : 'Commands and replies appear here.'}>
                <Button onClick={() => setOverlay({type: 'log'})}>Show</Button></Row>
        </div>;
    }
    function ecu() {
        if (!definition) {
            return <div><p className="st-desc">Load an ECU definition to browse its zones, read them from the ECU through the
                bridge and write edited zones back.</p>
            <div className="st-card">{fileRow('ECU definition JSON')}</div>
            {connection()}
            <p className="st-msg">No definition loaded.</p></div>;
        }
        const keys = definition.keys.map((item, index) => ({label: item.label, value: index}));
        const ready = diag.state === 'open' && !diag.busy;
        const writable = modified.filter(readable).length;
        return <div><p className="st-desc">Zones stay zero-filled until they are read from the ECU. Only zones read from the ECU can be
            written.</p>
            <div className="st-card">
                <Row label="ECU" tip={definition.protocol.toUpperCase() + ' · TX ' + definition.tx + ' / RX ' + definition.rx}>
                    <span className="st-val">{clip(definition.name, 40)}</span></Row>
                <Row label="Content" tip={definition.external ? 'External includes are not loaded.' : ''}>
                    <span className="st-val">{plural(definition.zones.length, 'zone')} · {plural(definition.zones
                        .reduce((sum, item) => sum + item.controls.length, 0), 'setting')}</span></Row>
                {keys.length ? <Row label="ECU key" tip="Unlocks the ECU before writing." stack>
                    {choice('ECU key', keys, key, setKey)}</Row> : null}
            </div>
            {connection()}
            <div className="st-card">
                <Row label="Read all zones" tip={diag.state === 'open' ? 'Replaces baselines and drafts with the ECU data.' : 'Connect first.'}>
                    <Button disabled={!ready} onClick={() => readEcu(definition.zones.map((item, index) => index))}>Read</Button></Row>
                <Row label="Write modified zones" tip={diag.state !== 'open' ? 'Connect first.' : writable ? plural(writable, 'edited zone') +
                    ' read from the ECU.' : 'Edit zones read from the ECU first.'}>
                    <Button disabled={!ready || !writable} onClick={() => writeEcu(modified)}>Write</Button></Row>
            </div>
            <div className="st-card">{fileRow('Load another definition')}</div>
        </div>;
    }
    function zoneView() {
        const controls = visibleFields(zone, state.draft);
        const hidden = zone.controls.length - controls.length;
        return <div>
            <p className="st-desc">{zone.id} · {zone.name} · {plural(state.draft.length, 'byte')} · {(dirty(zoneIndex) ? 'Edited draft' : 'Unchanged') +
                (state.ecu ? ' · read from the ECU' : ' · not read from the ECU')}
                {hidden ? ' · ' + plural(hidden, 'setting') + ' hidden for this byte length' : ''}</p>
            {controls.length ? <div className="st-card">{controls.map(field)}</div> :
                <p className="st-msg">No settings apply to this byte length. Use Raw bytes to edit the local draft.</p>}
            <div className="st-card">
                <Row label="Raw bytes" tip={clip(spaced(state.draft), 48)}>
                    <Button onClick={() => setOverlay({type: 'raw', text: spaced(state.draft)})}>Edit</Button></Row>
                <Row label="ECU" tip={diag.state !== 'open' ? 'Connect on the ECU definition page first.' : state.ecu ?
                    'Read again, or write the edited draft.' : 'Read this zone before writing it.'}>
                    <span className="st-pair">
                        <Button disabled={diag.state !== 'open' || diag.busy} onClick={() => readEcu([zoneIndex])}>Read</Button>
                        <Button disabled={diag.state !== 'open' || diag.busy || !state.ecu || !dirty(zoneIndex)}
                            onClick={() => writeEcu([zoneIndex])}>Write</Button></span></Row>
                <Row label="Reset zone" tip="Return to the baseline."><Button disabled={!dirty(zoneIndex)} onClick={() => {
                    replace(state.baseline.slice()); note('Zone reset to its baseline.');
                }}>Reset</Button></Row>
            </div>
        </div>;
    }
    function find() {
        const query = overlay.query.replace(/^\s+|\s+$/g, '').toLowerCase();
        const hits = [];
        if (query.length > 1) {
            definition.zones.forEach((item, index) => {
                if ((item.id + ' ' + item.name + ' ' + zoneTitle(item)).toLowerCase().indexOf(query) !== -1) { hits.push({index}); }
                item.controls.forEach(control => {
                    if (control.name.toLowerCase().indexOf(query) !== -1) { hits.push({index, field: control}); }
                });
            });
        }
        return <div>
            <input type="text" className="st-in tc-find" aria-label="Find setting" placeholder="Setting, zone or ID"
                value={overlay.query} autoComplete="off" spellCheck={false} onInput={event => setOverlay({type: 'find', query: event.target.value})} />
            <p className="st-msg" data-testid="telecoding-hits">{query.length < 2 ? 'Type at least two characters.' : hits.length ?
                plural(hits.length, 'match') + (hits.length > RESULTS ? ' · showing ' + RESULTS + '; refine the search' : '') : 'No matches.'}</p>
            {hits.length ? <div className="st-card">{hits.slice(0, RESULTS).map((hit, n) => {
                const item = definition.zones[hit.index];
                return <Row key={n} path={'hit' + n} label={hit.field ? hit.field.name : zoneTitle(item) + ' (zone)'}
                    tip={item.id + ' · ' + zoneTitle(item) + ' · ' + item.tab} onTap={() => openZone(hit.index, hit.field && hit.field.key)} />;
            })}</div> : null}
        </div>;
    }
    function overlayView() {
        if (overlay.type === 'find') { return find(); }
        if (overlay.type === 'log') {
            return <div>
                {diag.log.length ? <div className="st-card tc-log" data-testid="telecoding-log">{diag.log.map((line, n) =>
                    <div key={n} className="tc-line">{line}</div>)}</div> : <p className="st-msg">No commands sent yet.</p>}
                <Buttons list={[diag.log.length && ['Clear log', diag.clearLog]]} />
            </div>;
        }
        if (overlay.type === 'pick') {
            return <Options choices={overlay.choices} value={overlay.value} onPick={value => { setOverlay(null); overlay.choose(value); }} />;
        }
        if (overlay.type === 'raw') {
            const lines = Math.ceil(overlay.text.length / 48) + 1;
            return <div>
                <p className="st-msg">Zone {zone.id} as hexadecimal bytes ({state.draft.length} now, up to 4096). Spaces are ignored.
                    Set local baseline also makes these bytes the comparison baseline, so the zone counts as not read from the ECU.</p>
                <textarea id="telecoding-raw" className="tc-hex" aria-label="Raw bytes" rows={Math.max(3, lines)} value={overlay.text}
                    spellCheck={false} onInput={event => setOverlay({type: 'raw', text: event.target.value})} />
                {overlay.error ? <p className="st-msg st-bad" role="alert">{overlay.error}</p> : null}
                <Buttons list={[['Apply draft', () => applyRaw(false), true], ['Set local baseline', () => applyRaw(true)]]} />
            </div>;
        }
        if (overlay.type === 'review') {
            return <div>
                <p className="st-msg">Edited zones differ from their baseline. Zones marked ECU were read from the ECU and can be written.</p>
                {modified.length ? <div className="st-card">{modified.map(index => {
                    const item = definition.zones[index];
                    return <Row key={item.id} path={'z' + item.id} label={item.id + ' · ' + zoneTitle(item) + (readable(index) ? ' · ECU' : '')} changed
                        tip={clip(spaced(zones[index].baseline), 26) + ' → ' + clip(spaced(zones[index].draft), 26)}
                        onTap={() => openZone(index)} />;
                })}</div> : <p className="st-msg">No edited zones.</p>}
                <Buttons list={[modified.length && ['Discard all edits', () => confirm('Discard edits', 'Return every zone to its local baseline?',
                    'Discard', () => {
                        setZones(zones.map(item => ({baseline: item.baseline, draft: item.baseline.slice(), ecu: item.ecu})));
                        setOverlay(null); setTexts({}); note('All zones returned to their local baseline.');
                    })]]} />
            </div>;
        }
        return <div><p className="st-msg">{overlay.text}</p>
            <Buttons list={[[overlay.action, overlay.run, true], [overlay.cancel, () => {
                setOverlay(overlay.back || null);
                if (overlay.cancel === 'Keep current') { note('Kept the current draft.'); }
            }]]} /></div>;
    }
    function nav() {
        return <Nav label="Telecoding sections" grid={!wide} active={current} onOpen={open} items={[{key: 'ecu', title: 'ECU definition',
            summary: definition ? definition.name : 'No definition loaded'}].concat(groups.map(entry => {
            const count = entry.zones.filter(dirty).length;
            return {key: entry.key, title: entry.key, badge: count ? <Dot>{count}</Dot> : null,
                summary: plural(entry.zones.length, 'zone') + ' · ' + plural(entry.zones.reduce((sum, index) =>
                    sum + definition.zones[index].controls.length, 0), 'setting')};
        }))} />;
    }

    const titles = {find: 'Find setting', review: 'Edited zones', log: 'Bridge log'};
    let content;
    if (overlay) { content = overlayView(); }
    else if (zone) { content = zoneView(); }
    else if (current === 'ecu') { content = ecu(); }
    else if (group) {
        content = <div><p className="st-desc">{plural(group.zones.length, 'zone')} in this group.</p>
            <Nav label="Zones" grid onOpen={id => openZone(definition.zones.map(item => item.id).indexOf(id))}
                items={group.zones.map(index => {
                    const item = definition.zones[index];
                    return {key: item.id, title: <span><span className="tc-id">{item.id}</span>{zoneTitle(item)}</span>,
                        badge: dirty(index) ? <Dot>✎</Dot> : null, summary: plural(item.controls.length, 'setting') +
                            (item.controls.length ? ' · ' + item.controls.slice(0, 3).map(control => control.name).join(' · ') : '')};
                })} /></div>;
    } else { content = nav(); }
    return <Frame root={root} wide={wide} label="Telecoding page" onBack={back} backDisabled={diag.busy} nav={nav()}
        title={overlay ? overlay.title || titles[overlay.type] || 'Raw bytes · ' + zone.id :
            zone ? zoneTitle(zone) : current === 'ecu' ? 'ECU definition' : group ? group.key : 'Telecoding'}
        status={diag.busy ? diag.step + '…' : message ? message.text : LINK_STATUS[diag.state]}
        kind={diag.busy ? '' : message && message.kind} statusId="telecoding-status"
        resetKey={(overlay ? overlay.type : '') + current + (zone ? zone.id : '')}
        actions={<span>{modified.length ? <Chip onClick={() => setOverlay({type: 'review'})}>{modified.length + ' edited'}</Chip> : null}
            {definition ? <Chip onClick={() => setOverlay({type: 'find', query: ''})}>Find</Chip> : null}</span>}>
        {content}</Frame>;
}
