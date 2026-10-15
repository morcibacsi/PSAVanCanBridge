import {useLayoutEffect, useRef, useState} from 'react';
import {MAX_FILE_BYTES, parseDefinition, initialZones, visibleFields, hex, bytes, fieldValue, editField, zoneTitle, stepValue}
    from '../telecoding/model';
import Scroller from '../components/Scroller';
import useWide from '../components/useWide';

const OFFLINE = 'Offline · Local drafts only, no ECU connection';
const RESULTS = 40;
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : /h$/.test(word) ? 'es' : 's');
const spaced = list => hex(list).replace(/(..)(?!$)/g, '$1 ');
const clip = (text, length) => text.length > length ? text.slice(0, length - 1) + '…' : text;
// Short option sets become inline segments; long ones open a full-view picker (as in Setup).
const segmented = choices => choices.length <= 4 && choices.reduce((sum, choice) => sum + choice.label.length, 0) <= 40;

// Definition-driven ECU editor in the Setup layout. Many zones are reached in steps:
// group (definition tab) -> zone -> setting rows, plus Find across every setting name.
export default function TelecodingPage({onExit}) {
    const [definition, setDefinition] = useState(null);
    const [zones, setZones] = useState([]);
    const [section, setSection] = useState(null);
    const [zoneIndex, setZoneIndex] = useState(null);
    const [overlay, setOverlay] = useState(null);
    const [texts, setTexts] = useState({});
    const [focus, setFocus] = useState(null);
    const [key, setKey] = useState(0);
    const [message, setMessage] = useState(null);
    const root = useRef(null);
    const reader = useRef(null);
    const edited = useRef(0);
    const alive = useRef(true);
    const wide = useWide(root);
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
        note('Definition loaded. Zones are zero-filled local previews, not ECU readings.' +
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
        setZones(list => list.map((item, i) => i === index ? {baseline: baseline || item.baseline, draft} : item));
        setTexts({});
    }
    function edit(field, value) {
        editField(field, state.draft, value);
        const index = zoneIndex;
        setZones(list => list.map((item, i) => {
            if (i !== index) { return item; }
            try { return {baseline: item.baseline, draft: editField(field, item.draft, value)}; } catch (error) { return item; }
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

    function row(id, title, sub, control, flags) {
        flags = flags || {};
        return <div key={id} data-path={id} onClick={flags.tap}
            className={'st-row' + (flags.changed ? ' st-changed' : '') + (flags.tap ? ' st-tap' : '') +
                (flags.stack ? ' st-stack' : '') + (flags.hit ? ' tc-hit' : '')}>
            <div className="st-txt"><span className="st-lbl">{title}</span>
                {sub ? <span className={'st-tip' + (flags.bad ? ' st-bad' : '')}>{sub}</span> : null}</div>
            <div className="st-ctl">{control}</div>
        </div>;
    }
    function button(text, run, disabled, primary) {
        return <button type="button" className={primary ? 'st-primary' : ''} disabled={!!disabled} onClick={run}>{text}</button>;
    }
    function buttons(list) {
        return <div className="st-btns">{list.map(item => <button type="button" key={item[0]} className={item[2] ? 'st-primary' : ''}
            onClick={item[1]}>{item[0]}</button>)}</div>;
    }
    function pick(title, choices, value, choose) {
        setOverlay({type: 'pick', title, choices, value, choose});
    }
    function choice(title, choices, value, choose) {
        const selected = choices.filter(option => option.value === value)[0];
        return segmented(choices) ? <span className={'st-seg st-seg' + choices.length}>{choices.map(option =>
            <button type="button" key={option.value} className={option === selected ? 'on' : ''}
                aria-pressed={option === selected ? 'true' : 'false'} onClick={() => choose(option.value)}>{option.label}</button>)}</span> :
            <button type="button" className="st-pick" aria-label={title + ': ' + (selected ? selected.label : 'unknown')}
                onClick={() => pick(title, choices, value, choose)}>{selected ? selected.label : 'Unknown: ' + value.toString(16).toUpperCase()}</button>;
    }
    function field(item) {
        const value = fieldValue(item, state.draft);
        const changed = state.baseline.length === state.draft.length ? fieldValue(item, state.baseline) !== value : true;
        const entry = texts[item.key];
        const id = 'telecoding-field-' + item.key;
        const flags = {changed, bad: !!(entry && entry.error), hit: focus === 'f' + item.key};
        const tip = entry && entry.error ? entry.error : 'Byte ' + item.byte + (item.masked ? ' · mask ' +
            item.mask.toString(16).toUpperCase() : item.range > 1 ? '–' + (item.byte + item.range - 1) : '');
        if (!item.supported) { return row('f' + item.key, item.name, 'Unsupported type "' + item.type + '"; use Raw bytes.', null, flags); }
        if (item.type === 'checkbox') {
            flags.tap = () => update(item, !value);
            return row('f' + item.key, item.name, tip, <button type="button" role="switch" id={id} aria-checked={value ? 'true' : 'false'}
                aria-label={item.name} className={'st-sw' + (value ? ' on' : '')}
                onClick={event => { event.stopPropagation(); update(item, !value); }} />, flags);
        }
        flags.stack = true;
        if (item.type === 'combobox') { return row('f' + item.key, item.name, tip, choice(item.name, item.choices, value, next => update(item, next)), flags); }
        const text = entry ? entry.text : value;
        if (item.masked && !item.ascii) {
            const down = stepValue(item, state.draft, -1);
            const up = stepValue(item, state.draft, 1);
            flags.stack = false;
            return row('f' + item.key, item.name, tip, <span className="st-step">
                <button type="button" aria-label={'Decrease ' + item.name} disabled={down === null} onClick={() => update(item, down)}>-</button>
                <input type="text" id={id} aria-label={item.name} value={text} autoComplete="off" onInput={event => type(item, event.target.value)} />
                <button type="button" aria-label={'Increase ' + item.name} disabled={up === null} onClick={() => update(item, up)}>+</button>
            </span>, flags);
        }
        return row('f' + item.key, item.name, tip, <input type="text" id={id} aria-label={item.name} value={text} autoComplete="off"
            spellCheck={false} className={'st-in' + (item.ascii ? '' : ' tc-hex')} onInput={event => type(item, event.target.value)} />, flags);
    }

    function fileRow(title) {
        return row('@file', title, available ? 'Choose a JSON file on this PC. Nothing is uploaded or sent to an ECU.' :
            'File selection is unavailable here. Load definitions on a PC for now.',
        <input type="file" id="telecoding-file" className="tc-file" accept=".json,application/json" disabled={!available}
            onChange={load} />, {stack: true});
    }
    function ecu() {
        if (!definition) {
            return <div><p className="st-desc">Load an ECU definition to browse its zones and edit local drafts. Reading,
                unlocking and writing ECUs is not connected yet.</p>
            <div className="st-card">{fileRow('ECU definition JSON')}</div>
            <p className="st-msg">No definition loaded.</p></div>;
        }
        const keys = definition.keys.map((item, index) => ({label: item.label, value: index}));
        return <div><p className="st-desc">Zones start zero-filled: they are local previews, never ECU readings.</p>
            <div className="st-card">
                {row('@name', 'ECU', definition.protocol.toUpperCase() + ' · TX ' + definition.tx + ' / RX ' + definition.rx,
                    <span className="st-val">{clip(definition.name, 40)}</span>)}
                {row('@size', 'Content', definition.external ? 'External includes are not loaded.' : '',
                    <span className="st-val">{plural(definition.zones.length, 'zone')} · {plural(definition.zones
                        .reduce((sum, item) => sum + item.controls.length, 0), 'setting')}</span>)}
                {keys.length ? row('@key', 'ECU key', 'Selecting a key does not unlock anything yet.',
                    choice('ECU key', keys, key, setKey), {stack: true}) : null}
            </div>
            <div className="st-card">
                {row('@read', 'Read all zones', 'No ECU connection yet.', button('Read', null, true))}
                {row('@write', 'Write modified zones', 'No ECU connection yet.', button('Write', null, true))}
            </div>
            <div className="st-card">{fileRow('Load another definition')}</div>
        </div>;
    }
    function zoneItems(list) {
        return <nav className="st-nav st-grid" aria-label="Zones">{list.map(index => {
            const item = definition.zones[index];
            return <button type="button" key={item.id} data-zone={item.id} className="st-item" onClick={() => openZone(index)}>
                <span className="st-ititle"><span className="tc-id">{item.id}</span>{zoneTitle(item)}
                    {dirty(index) ? <span className="st-dot">✎</span> : null}</span>
                <span className="st-isum">{plural(item.controls.length, 'setting')}{item.controls.length ? ' · ' +
                    item.controls.slice(0, 3).map(control => control.name).join(' · ') : ''}</span>
            </button>;
        })}</nav>;
    }
    function zoneView() {
        const controls = visibleFields(zone, state.draft);
        const hidden = zone.controls.length - controls.length;
        return <div>
            <p className="st-desc">{zone.id} · {zone.name} · {plural(state.draft.length, 'byte')} · {dirty(zoneIndex) ? 'Edited draft' : 'Local baseline'}
                {hidden ? ' · ' + plural(hidden, 'setting') + ' hidden for this byte length' : ''}</p>
            {controls.length ? <div className="st-card">{controls.map(field)}</div> :
                <p className="st-msg">No settings apply to this byte length. Use Raw bytes to edit the local draft.</p>}
            <div className="st-card">
                {row('@raw', 'Raw bytes', clip(spaced(state.draft), 48), button('Edit', () => setOverlay({type: 'raw', text: spaced(state.draft)})))}
                {row('@reset', 'Reset zone', 'Return to the local baseline.', button('Reset', () => {
                    replace(state.baseline.slice()); note('Zone reset to its local baseline.');
                }, !dirty(zoneIndex)))}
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
                return row('hit' + n, hit.field ? hit.field.name : zoneTitle(item) + ' (zone)',
                    item.id + ' · ' + zoneTitle(item) + ' · ' + item.tab, null, {tap: () => openZone(hit.index, hit.field && hit.field.key)});
            })}</div> : null}
        </div>;
    }
    function overlayView() {
        if (overlay.type === 'find') { return find(); }
        if (overlay.type === 'pick') {
            return <div className="st-opts">{overlay.choices.map(option => <button type="button" key={option.value}
                className={'st-opt' + (option.value === overlay.value ? ' on' : '')} aria-pressed={option.value === overlay.value ? 'true' : 'false'}
                onClick={() => { setOverlay(null); overlay.choose(option.value); }}>{option.label}</button>)}</div>;
        }
        if (overlay.type === 'raw') {
            const lines = Math.ceil(overlay.text.length / 48) + 1;
            return <div>
                <p className="st-msg">Zone {zone.id} as hexadecimal bytes ({state.draft.length} now, up to 4096). Spaces are ignored.
                    Set local baseline also makes these bytes the comparison baseline.</p>
                <textarea id="telecoding-raw" className="tc-hex" aria-label="Raw bytes" rows={Math.max(3, lines)} value={overlay.text}
                    spellCheck={false} onInput={event => setOverlay({type: 'raw', text: event.target.value})} />
                {overlay.error ? <p className="st-msg st-bad" role="alert">{overlay.error}</p> : null}
                {buttons([['Apply draft', () => applyRaw(false), true], ['Set local baseline', () => applyRaw(true)]])}
            </div>;
        }
        if (overlay.type === 'review') {
            return <div>
                <p className="st-msg">Edited zones differ from their local baseline. Nothing has been written to an ECU.</p>
                {modified.length ? <div className="st-card">{modified.map(index => {
                    const item = definition.zones[index];
                    return row('z' + item.id, item.id + ' · ' + zoneTitle(item), clip(spaced(zones[index].baseline), 26) + ' → ' +
                        clip(spaced(zones[index].draft), 26), null, {changed: true, tap: () => openZone(index)});
                })}</div> : <p className="st-msg">No edited zones.</p>}
                {modified.length ? buttons([['Discard all edits', () => confirm('Discard edits', 'Return every zone to its local baseline?',
                    'Discard', () => {
                        setZones(zones.map(item => ({baseline: item.baseline, draft: item.baseline.slice()})));
                        setOverlay(null); setTexts({}); note('All zones returned to their local baseline.');
                    })]]) : null}
            </div>;
        }
        return <div><p className="st-msg">{overlay.text}</p>
            {buttons([[overlay.action, overlay.run, true], [overlay.cancel, () => {
                setOverlay(overlay.back || null);
                if (overlay.cancel === 'Keep current') { note('Kept the current draft.'); }
            }]])}</div>;
    }
    function nav() {
        const items = [{key: 'ecu', title: 'ECU definition', summary: definition ? definition.name : 'No definition loaded'}]
            .concat(groups.map(entry => ({key: entry.key, title: entry.key, count: entry.zones.filter(dirty).length,
                summary: plural(entry.zones.length, 'zone') + ' · ' + plural(entry.zones.reduce((sum, index) =>
                    sum + definition.zones[index].controls.length, 0), 'setting')})));
        return <nav className={'st-nav' + (wide ? '' : ' st-grid')} aria-label="Telecoding sections">{items.map(item =>
            <button type="button" key={item.key} onClick={() => open(item.key)} className={'st-item' + (current === item.key ? ' on' : '')}
                aria-current={current === item.key ? 'page' : undefined}>
                <span className="st-ititle">{item.title}{item.count ? <span className="st-dot">{item.count}</span> : null}</span>
                <span className="st-isum">{item.summary}</span>
            </button>)}</nav>;
    }

    const titles = {find: 'Find setting', review: 'Edited zones'};
    const title = overlay ? overlay.title || titles[overlay.type] || 'Raw bytes · ' + zone.id :
        zone ? zoneTitle(zone) : current === 'ecu' ? 'ECU definition' : group ? group.key : 'Telecoding';
    let content;
    if (overlay) { content = overlayView(); }
    else if (zone) { content = zoneView(); }
    else if (current === 'ecu') { content = ecu(); }
    else if (group) { content = <div><p className="st-desc">{plural(group.zones.length, 'zone')} in this group.</p>{zoneItems(group.zones)}</div>; }
    else { content = nav(); }
    return <section ref={root} className={'st' + (wide ? ' st-wide' : '')} aria-label="Telecoding page">
        <div className="st-bar">
            <button type="button" className="st-back" aria-label="Back" onClick={back} />
            <span className="st-acts">
                {modified.length ? <button type="button" className="st-chip" onClick={() => setOverlay({type: 'review'})}>
                    {modified.length + ' edited'}</button> : null}
                {definition ? <button type="button" className="st-chip" onClick={() => setOverlay({type: 'find', query: ''})}>Find</button> : null}
            </span>
            <div className="st-head"><h1 className="st-title">{title}</h1>
                <div className={'st-sub' + (message ? ' st-' + message.kind : '')} role="status" data-testid="telecoding-status">
                    {message ? message.text : OFFLINE}</div></div>
        </div>
        {wide ? <div className="st-side"><Scroller label="sections">{nav()}</Scroller></div> : null}
        <div className="st-main"><Scroller label="telecoding" resetKey={(overlay ? overlay.type : '') + current + (zone ? zone.id : '')}>
            {content}</Scroller></div>
    </section>;
}
