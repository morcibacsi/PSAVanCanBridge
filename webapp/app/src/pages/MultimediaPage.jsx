import {useEffect, useRef, useState} from 'react';
import {readMultimedia} from '../multimedia/model';
import {time} from '../format';
import {Frame, Segments} from '../components/ui';

export const LIVE_INTERVAL = 3000;
// How long a command reply stays in the status line before the read status returns.
const NOTE_MS = 4000;
const ok = reading => reading.status === 'ok';
const shown = reading => ok(reading) ? reading.value : '';

// Remote-control button: a CSS-drawn icon, plus a visible label for the side buttons.
function Key({mods, icon, label, text, hit, disabled, onTap}) {
    return <button type="button" className={mods + (hit ? ' mm-hit' : '')} aria-label={label} disabled={disabled}
        onClick={onTap}><span className={'mm-i mm-i-' + icon} aria-hidden="true"><i /><b /></span>
        {text ? <span className="mm-k">{label}</span> : null}</button>;
}

// Now playing from the native Media or Radio domain. Reads happen when the page opens, on
// Refresh, and every few seconds while Live is on (the default; the user can switch it off).
// Readings stay on the device.
export default function MultimediaPage({onExit, bridge}) {
    const [data, setData] = useState(null);
    const [read, setRead] = useState(null);
    const [view, setView] = useState(null);
    const [live, setLive] = useState(true);
    const alive = useRef(true);
    const [active, setActive] = useState(null);
    const [note, setNote] = useState(null);
    const pending = useRef(null);
    const cooldown = useRef(null);
    const noteTimer = useRef(null);
    const sending = useRef(false);
    const controlsAvailable = bridge && !bridge.demo;

    function say(text, kind) {
        clearTimeout(noteTimer.current);
        setNote({text, kind});
        noteTimer.current = kind ? setTimeout(() => { noteTimer.current = null; if (alive.current) { setNote(null); } }, NOTE_MS) : null;
    }
    function control(action, label) {
        if (!controlsAvailable || sending.current) { return; }
        sending.current = true;
        setActive(action);
        say('Sending ' + label.toLowerCase() + '…', '');
        pending.current = bridge.request('POST', 'multimediaControl', {action}, (error, result) => {
            if (!alive.current) { return; }
            pending.current = null;
            if (error) { say(error.message, 'error'); } else if (result && result.accepted === true) {
                say(label + ' accepted', 'ok');
            } else { say('Unexpected reply; command outcome unknown.', 'error'); }
            // Firmware owns release. Avoid another tap during its press/release gap.
            cooldown.current = setTimeout(() => {
                cooldown.current = null;
                sending.current = false;
                setActive(null);
            }, 350);
        });
    }

    function refresh() {
        if (!alive.current) { return; }
        setData(readMultimedia()); setRead(new Date());
    }
    // First read after the page is attached, never while the app mounts detached.
    useEffect(() => {
        const timer = setTimeout(refresh, 0);
        return () => {
            alive.current = false; clearTimeout(timer);
            if (pending.current) { pending.current(); }
            clearTimeout(cooldown.current); clearTimeout(noteTimer.current);
        };
    }, []);
    useEffect(() => {
        if (!live) { return undefined; }
        const timer = setInterval(refresh, LIVE_INTERVAL);
        return () => clearInterval(timer);
    }, [live]);

    const source = view || (data ? data.source : 'media');
    function hero() {
        if (!data) { return <div className="mm-hero"><p className="st-msg">Reading…</p></div>; }
        if (source === 'radio') {
            const r = data.radio;
            const flags = [['rds', 'RDS'], ['ta', 'TA'], ['pty', 'PTY']].filter(flag => ok(r[flag[0]]) && r[flag[0]].value !== 'No');
            return <div className="mm-hero" data-testid="mm-now">
                <span className="mm-art mm-band">{ok(r.band) ? r.band.value : 'Radio'}</span>
                <div className="mm-info">
                    <span className="mm-tags">
                        {ok(r.preset) && r.preset.value !== 'None' ? <span className="mm-tag">Preset {r.preset.value}</span> : null}
                        {flags.map(flag => <span key={flag[0]} className="mm-tag mm-on">{flag[1]}{flag[0] === 'pty' &&
                            r.pty.value !== 'Yes' ? ' ' + r.pty.value.replace('Code ', '') : ''}</span>)}
                    </span>
                    <span className="mm-big">{shown(r.frequency) || 'No frequency'}</span>
                    <span className="mm-title">{shown(r.name) || (ok(r.band) ? r.band.value + ' radio' : 'Radio')}</span>
                    {shown(r.text) ? <span className="mm-line">{r.text.value}</span> : null}
                </div>
            </div>;
        }
        const m = data.media;
        const state = ok(m.state) ? m.state.value : '';
        const details = [shown(m.artist), shown(m.album)].filter(Boolean).join(' · ');
        return <div className="mm-hero" data-testid="mm-now">
            <span className={'mm-art mm-' + (state === 'Playing' ? 'play' : state === 'Paused' ? 'pause' : 'stop')} aria-hidden="true" />
            <div className="mm-info">
                <span className="mm-tags">
                    {ok(m.type) ? <span className="mm-tag">{m.type.value}</span> : null}
                    {state ? <span className={'mm-tag' + (state === 'Playing' ? ' mm-on' : '')}>{state}</span> : null}
                </span>
                <span className="mm-title">{shown(m.track) || 'No track information'}</span>
                {details ? <span className="mm-line">{details}</span> : null}
                {shown(m.folder) ? <span className="mm-line mm-dim">{m.folder.value}</span> : null}
                {data.progress !== null ? <span className="mm-track">Track {m.number.value} of {m.total.value}
                    <span className="db-meter"><span className="db-fill" style={{width: Math.round(data.progress * 100) + '%'}} /></span>
                </span> : null}
            </div>
        </div>;
    }

    // Mute pauses media players, so the centre key follows the detected active source,
    // not the Media/Radio view. Both send the same command.
    const pauses = data && data.source === 'media';
    const off = !controlsAvailable || active !== null;
    const key = (action, label, mods, icon, text) => <Key mods={mods} icon={icon} label={label} text={text}
        hit={active === action} disabled={off} onTap={() => control(action, label)} />;
    const status = note ? note.text : (read ? 'Read at ' + time(read) + (live ? ' · Live every ' + LIVE_INTERVAL / 1000 + ' s' : '') :
        'Not read yet') + (data ? ' · Active source: ' + (data.source === 'radio' ? 'Radio' : 'Media') : '') +
        (controlsAvailable ? '' : ' · Demo bridge: remote controls unavailable');

    return <Frame label="Multimedia page" title="Multimedia" statusId="mm-status" kind={note && note.kind} onBack={onExit}
        resetKey={source} status={status} actions={<span className="mm-acts">
            <Segments choices={[{value: 'media', label: 'Media'}, {value: 'radio', label: 'Radio'}]} value={source} onPick={setView} />
            <button type="button" role="switch" aria-checked={live ? 'true' : 'false'} aria-label="Live update"
                className={'mm-live' + (live ? ' on' : '')} onClick={() => setLive(!live)}>Live</button>
            <button type="button" className="mm-refresh" aria-label="Refresh" onClick={refresh}>
                <span className="mm-i mm-i-refresh" aria-hidden="true" /></button>
        </span>}>
        {hero()}
        <div className={'mm-deck' + (active !== null ? ' mm-busy' : '')} role="group" aria-label="Remote media controls">
            <span className="mm-mid">
                {key('previous', 'Previous', 'mm-round', 'prev')}
                {key('mute', pauses ? 'Play/pause' : 'Mute', 'mm-round mm-main', pauses ? 'pp' : 'mute')}
                {key('next', 'Next', 'mm-round', 'next')}
            </span>
            <span className="mm-side mm-left">{key('source', 'Source', 'mm-pill mm-wide', 'src', true)}</span>
            <span className="mm-side mm-right">
                {key('volumeDown', 'Volume −', 'mm-pill', 'vdn', true)}
                {key('volumeUp', 'Volume +', 'mm-pill', 'vup', true)}
            </span>
        </div>
    </Frame>;
}
