import React, {useLayoutEffect, useRef, useState} from 'react';
import {MAX_FILE_BYTES, parseDefinition, initialZones, visibleFields, hex, bytes, fieldValue, editField} from '../telecoding/model';
import TapChoice from '../components/TapChoice';

function Field({field, draft, update, details}) {
    const value = fieldValue(field, draft);
    const [text, setText] = useState(value);
    const id = 'telecoding-field-' + field.key;
    return <div className="telecoding-field">
        <label htmlFor={id}>{field.name}</label>
        <button type="button" className="telecoding-help" aria-label={'Details: ' + field.name} onClick={details}>?</button>
        {!field.supported ? <span>Unsupported type; use raw bytes.</span> : field.type === 'checkbox' ?
            <label className="telecoding-toggle"><input id={id} type="checkbox" checked={value} onChange={event => update(event.target.checked)} />{value ? 'Enabled' : 'Disabled'}</label> :
            field.type === 'combobox' ? <TapChoice id={id} label={field.name} options={field.choices} value={value} onChange={update} /> :
                <div className="telecoding-input"><input id={id} type="text" value={text} autoComplete="off" onInput={event => setText(event.target.value)} />
                    <button type="button" onClick={() => update(text)}>Apply</button></div>}
    </div>;
}

export default function TelecodingPage() {
    const [definition, setDefinition] = useState(null);
    const [zones, setZones] = useState([]);
    const [view, setView] = useState('definition');
    const [zoneIndex, setZoneIndex] = useState(0);
    const [page, setPage] = useState(0);
    const [message, setMessage] = useState('Load an ECU JSON on the PC. Local drafts only; no ECU connection.');
    const [pending, setPending] = useState(null);
    const [key, setKey] = useState(0);
    const [raw, setRaw] = useState('');
    const [detail, setDetail] = useState('');
    const [detailsBack, setDetailsBack] = useState('definition');
    const [layout, setLayout] = useState({columns: 2, height: 160});
    const reader = useRef(null);
    const edited = useRef(0);
    const alive = useRef(true);
    const body = useRef(null);
    const rawBox = useRef(null);
    useLayoutEffect(() => {
        function measure() {
            if (!body.current || !body.current.clientWidth || !body.current.clientHeight) { return; }
            const columns = Math.max(1, Math.min(2, Math.floor(body.current.clientWidth / 330)));
            const height = body.current.clientHeight;
            setLayout(current => current.columns === columns && current.height === height ? current : {columns, height});
        }
        measure();
        const timer = window.setTimeout(measure, 0);
        window.addEventListener('resize', measure, false);
        return () => {
            alive.current = false;
            window.clearTimeout(timer);
            window.removeEventListener('resize', measure, false);
            if (reader.current && reader.current.readyState === 1) { reader.current.abort(); }
        };
    }, []);
    const available = typeof window.FileReader === 'function';
    const zone = definition && definition.zones[zoneIndex];
    const state = zones[zoneIndex];
    const dirty = state && hex(state.baseline) !== hex(state.draft);
    const modified = zones.filter(item => hex(item.baseline) !== hex(item.draft)).length;
    edited.current = modified;
    const controls = zone && state ? visibleFields(zone, state.draft) : [];
    const capacity = layout.columns * Math.max(1, Math.floor((layout.height - (view === 'editor' ? 20 : 0)) / (view === 'zones' ? 60 : 72)));
    const detailLines = detail.match(/[\s\S]{1,48}/g) || [''];
    const items = view === 'zones' && definition ? definition.zones : view === 'details' ? detailLines : view === 'editor' ? controls : [];
    const perPage = view === 'details' ? Math.max(1, Math.floor(layout.height / 22)) : capacity;
    const pages = Math.max(1, Math.ceil(items.length / perPage));
    const current = Math.min(page, pages - 1);
    function navigate(next) { setView(next); setPage(0); }
    function install(next) {
        setDefinition(next); setZones(initialZones(next)); setZoneIndex(0); setKey(0); setPending(null);
        setMessage('Definition loaded. Zones are zero-filled local previews, not ECU readings.' +
            (next.external ? ' External includes are not loaded.' : '')); navigate('zones');
    }
    function load(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file || !available) { return; }
        if (file.size > MAX_FILE_BYTES) { setMessage('Definition exceeds 2 MiB.'); return; }
        if (reader.current && reader.current.readyState === 1) { reader.current.abort(); }
        const next = new window.FileReader();
        reader.current = next;
        next.onload = () => {
            if (!alive.current || reader.current !== next) { return; }
            try {
                const parsed = parseDefinition(String(next.result));
                if (edited.current) { setPending(parsed); setMessage('A new definition is ready. Replace the current local draft?'); }
                else { install(parsed); }
            } catch (error) { setMessage('Definition not loaded: ' + error.message); }
        };
        next.onerror = () => { if (alive.current && reader.current === next) { setMessage('Could not read the local file. The current draft is unchanged.'); } };
        try { next.readAsText(file); } catch (error) { setMessage('Could not read the local file. The current draft is unchanged.'); }
    }
    function replace(draft, baseline) {
        setZones(zones.map((item, index) => index === zoneIndex ? {baseline: baseline || item.baseline, draft} : item));
        setMessage('Local draft updated. Nothing has been sent to an ECU.');
    }
    function update(field, value) {
        try { replace(editField(field, state.draft, value)); } catch (error) { setMessage(error.message); }
    }
    function applyRaw(baseline) {
        try { const parsed = bytes(raw); replace(parsed, baseline ? parsed.slice() : null); } catch (error) { setMessage(error.message); }
    }
    function showDetails(text) { setDetailsBack(view === 'details' ? detailsBack : view); setDetail(text); navigate('details'); }
    return <section className="telecoding-page" aria-label="Telecoding page">
        <div className="telecoding-heading"><h1>Telecoding</h1><span>OFFLINE · Local drafts only</span></div>
        <nav className="telecoding-toolbar" aria-label="Telecoding navigation">
            <button type="button" onClick={() => navigate('definition')}>Definition</button>
            <button type="button" disabled={!definition} onClick={() => navigate('zones')}>Zones{modified ? ' (' + modified + ' edited)' : ''}</button>
            <button type="button" disabled>Read all zones</button><button type="button" disabled>Write modified zones</button>
        </nav>
        <div className="telecoding-body" ref={body}>
            {view === 'definition' && <div className="telecoding-definition">
                <label htmlFor="telecoding-file">ECU definition JSON (PC file picker)</label>
                <input id="telecoding-file" type="file" accept=".json,application/json" disabled={!available} onChange={load} />
                {!available && <p>File selection is unavailable here. Load definitions on the PC for now.</p>}
                {pending ? <div><p>Replace the current definition and discard its local drafts?</p>
                    <button type="button" onClick={() => install(pending)}>Replace draft</button>
                    <button type="button" onClick={() => { setPending(null); setMessage('Kept the current draft.'); }}>Keep current</button></div> :
                    definition ? <div><p>{definition.name} · {definition.protocol.toUpperCase()} · TX {definition.tx} / RX {definition.rx}</p>
                        {definition.keys.length > 0 && <TapChoice id="telecoding-key" label="ECU key" value={key}
                            options={definition.keys.map((item, index) => ({label: item.label, value: index}))} onChange={setKey} />}</div> :
                        <p>No definition loaded. Reads, unlocking and writes are not connected.</p>}
            </div>}
            {view === 'zones' && definition && items.slice(current * capacity, (current + 1) * capacity).map((item, i) => {
                const index = current * capacity + i;
                return <div key={item.id} className="telecoding-zone-cell" style={{width: (100 / layout.columns) + '%'}}>
                    <button type="button" onClick={() => { setZoneIndex(index); navigate('editor'); }}>
                        {item.tab} · {item.id}: {item.name}</button></div>;
            })}
            {view === 'editor' && zone && <div>
                <button type="button" className="telecoding-zone-title" onClick={() => showDetails(zone.id + ': ' + zone.name +
                    ' | ' + zone.tab + ' | ' + (dirty ? 'Draft edited' : 'Local baseline') + ' | Never read from ECU. ' +
                    (zone.controls.length - controls.length) + ' fields hidden for this byte length.')}>{zone.id}: {zone.name} · {dirty ? 'Draft edited' : 'Local baseline'} · Never read from ECU</button>
                <div className="telecoding-fields">
                    {controls.length ? controls.slice(current * capacity, (current + 1) * capacity).map(field => (
                        <div className="telecoding-field-cell" key={field.key} style={{width: (100 / layout.columns) + '%'}}>
                            <Field key={field.key + '-' + hex(state.draft)} field={field} draft={state.draft} update={value => update(field, value)}
                                details={() => showDetails(field.name + ' | Byte ' + field.byte + ' | ' + field.type +
                                    (field.lengths ? ' | Zone lengths: ' + field.lengths.join(', ') : '') +
                                    ' | ' + (field.supported ? 'Local draft only.' : 'Unsupported field type; use the raw editor.'))} />
                        </div>)) : <p>No fields apply to this byte length. Use Raw bytes to edit the local draft.</p>}
                </div>
            </div>}
            {view === 'raw' && state && <div className="telecoding-raw">
                <label htmlFor="telecoding-raw">Zone {zone.id}: local hex bytes ({state.draft.length} bytes)</label>
                <textarea id="telecoding-raw" ref={rawBox} value={raw} spellCheck={false} onInput={event => setRaw(event.target.value)} />
                <div><button type="button" onClick={() => { rawBox.current.scrollTop -= Math.max(1, rawBox.current.clientHeight - 20); }}>Previous lines</button>
                    <button type="button" onClick={() => { rawBox.current.scrollTop += Math.max(1, rawBox.current.clientHeight - 20); }}>Next lines</button>
                    <button type="button" onClick={() => applyRaw(false)}>Apply draft</button><button type="button" onClick={() => applyRaw(true)}>Set local baseline</button></div>
            </div>}
            {view === 'details' && <p className="telecoding-details">{detailLines.slice(current * perPage, (current + 1) * perPage).join('\n')}</p>}
        </div>
        <nav className="telecoding-controls" aria-label="Telecoding paging">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous page</button>
            <span>{current + 1} / {pages}</span>
            <button type="button" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next page</button>
            {view === 'editor' && <><button type="button" onClick={() => { setRaw(hex(state.draft)); navigate('raw'); }}>Raw bytes</button>
                <button type="button" onClick={() => replace(state.baseline.slice())}>Reset zone</button></>}
            {(view === 'raw' || view === 'details') && <button type="button" onClick={() => navigate(view === 'details' ? detailsBack : 'editor')}>{view === 'details' ? 'Back' : 'Back to fields'}</button>}
        </nav>
        <div className="telecoding-status"><span role="status" data-testid="telecoding-status">{message}</span>
            <button type="button" onClick={() => showDetails(message)}>Message</button></div>
    </section>;
}
