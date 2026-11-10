import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {readMultimedia, fromBridge, phoneFromBridge, hasNativeMedia, radioExtras} from '../multimedia/model';
import {time} from '../format';
import {Frame, Segments, LiveSwitch, RefreshButton} from '../components/ui';

export const LIVE_INTERVAL = 1000;
// How long a command reply stays in the status line before the read status returns.
const NOTE_MS = 4000;
const ok = reading => reading.status === 'ok';
const shown = reading => ok(reading) ? reading.value : '';
// Readings only the bridge reports (the native getters have no ensemble or tuner state).
const extra = reading => reading && ok(reading) ? reading.value : '';
const DAB = /^(DA?B|DMB)/i;

// Remote-control button: a CSS-drawn icon, plus a visible label for the side buttons.
function Key({mods, icon, label, text, hit, disabled, onTap}) {
    return <button type="button" className={mods + (hit ? ' mm-hit' : '')} aria-label={label} disabled={disabled}
        onClick={onTap}><span className={'mm-i mm-i-' + icon} aria-hidden="true"><i /><b /></span>
        {text ? <span className="mm-k">{label}</span> : null}</button>;
}

// Scroll speed of a track name wider than the card, in px per second. The first fifth of each
// loop holds the start still so the beginning stays readable (see the mm-tk keyframes).
export const TICKER_SPEED = 40;
const TICKER_HOLD = 0.2;
// Track names wider than the card scroll sideways on one line instead of wrapping. While
// scrolling the run holds the text twice, each copy padded by the same gap, so moving it by
// half its width (one copy) loops without a jump.
function Ticker({text}) {
    const box = useRef(null);
    const first = useRef(null);
    const [travel, setTravel] = useState(0);
    function measure() {
        if (!box.current || !first.current) { return; }
        const width = first.current.offsetWidth;
        const next = width > box.current.clientWidth + 1 ? width : 0;
        setTravel(current => current === next ? current : next);
    }
    useLayoutEffect(measure, [text]);
    useLayoutEffect(() => {
        window.addEventListener('resize', measure, false);
        return () => window.removeEventListener('resize', measure, false);
    }, []);
    const seconds = travel ? ((travel + 48) / TICKER_SPEED / (1 - TICKER_HOLD)).toFixed(1) + 's' : '';
    return <span className="mm-title mm-tk" ref={box} title={text}>
        <span className={'mm-tk-run' + (travel ? ' mm-tk-on' : '')}
            style={travel ? '-webkit-animation-duration:' + seconds + ';animation-duration:' + seconds : ''}>
            <span className="mm-tk-c"><span ref={first}>{text}</span></span>
            {travel ? <span className="mm-tk-c" aria-hidden="true">{text}</span> : null}
        </span>
    </span>;
}

// Now playing as the head unit reports it on the destination CAN bus (GET multimedia), or on
// the NAC from the native Media and Radio getters. Reads happen when the page opens, on Refresh
// and every second while Live is on (the default; the user can switch it off). The call banner
// always comes from the bridge. Readings stay on the device.
export default function MultimediaPage({onExit, bridge}) {
    const [data, setData] = useState(null);
    const [read, setRead] = useState(null);
    const [view, setView] = useState(null);
    const [live, setLive] = useState(true);
    const [phone, setPhone] = useState(null);
    const [bus, setBus] = useState(null);
    const alive = useRef(true);
    const poll = useRef(null);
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

    // One bridge read at a time: a slow reply is not stacked with the next tick's request.
    function refresh() {
        if (!alive.current) { return; }
        const native = hasNativeMedia();
        if (native) { setData(readMultimedia()); setRead(new Date()); }
        if (!bridge || poll.current) { return; }
        poll.current = bridge.request('GET', 'multimedia', null, (error, result) => {
            poll.current = null;
            if (!alive.current) { return; }
            if (error) {
                setBus({error: error.message});
                if (!native) { setRead(new Date()); }
                return;
            }
            const reading = fromBridge(result);
            setBus({reading});
            setPhone(phoneFromBridge(result));
            if (!native) { setData(reading); setRead(new Date()); }
        });
    }
    // First read after the page is attached, never while the app mounts detached.
    useEffect(() => {
        const timer = setTimeout(refresh, 0);
        return () => {
            alive.current = false; clearTimeout(timer);
            if (pending.current) { pending.current(); }
            if (poll.current) { poll.current(); }
            clearTimeout(cooldown.current); clearTimeout(noteTimer.current);
        };
    }, []);
    useEffect(() => {
        if (!live) { return undefined; }
        const timer = setInterval(refresh, LIVE_INTERVAL);
        return () => clearInterval(timer);
    }, [live]);

    const source = view || (data ? data.source : 'media');
    // Volume and mute come from the bus; the native getters have none.
    const audio = bus && bus.reading;
    const audioTags = audio ? [audio.mute ? <span key="mute" className="mm-tag mm-on">Muted</span> : null,
        audio.volume !== null ? <span key="vol" className="mm-tag">Volume {audio.volume}</span> : null] : null;
    // Like the EMF's phone screen; a phone reported as disconnected shows nothing stale.
    const phoneShown = phone && phone.available && phone.connected !== false;
    const phoneTags = phoneShown ? [phone.operator ? <span key="op" className="mm-tag">{phone.operator}</span> : null,
        phone.signal !== null ? <span key="sig" className="mm-tag">Signal {phone.signal}%</span> : null,
        phone.battery !== null ? <span key="bat" className="mm-tag">Battery {phone.battery}%</span> : null] : null;
    function callBanner() {
        if (!phone || phone.call === 'none') { return null; }
        return <div className="mm-call" data-testid="mm-call" role="status">
            <span className="mm-tag mm-on">{phone.label}</span>
            {phone.calls > 1 ? <span className="mm-tag">{phone.calls} calls</span> : null}
            <span className="mm-title">{phone.caller || 'Unknown caller'}</span>
            {phone.duration ? <span className="mm-line">{phone.duration}</span> : null}
        </div>;
    }
    function hero() {
        if (!data) {
            return <div className="mm-hero" data-testid="mm-now"><p className="st-msg">{bus && bus.error ? bus.error : 'Reading…'}</p></div>;
        }
        if (data.received === false) {
            return <div className="mm-hero" data-testid="mm-now"><p className="st-msg">No multimedia data from the head unit yet.</p></div>;
        }
        if (source === 'radio') {
            const r = data.radio;
            const flags = [['rds', 'RDS'], ['ta', 'TA'], ['pty', 'PTY']].filter(flag => ok(r[flag[0]]) && r[flag[0]].value !== 'No');
            // DAB, like the radio's own display: station large, ensemble under it.
            const dab = ok(r.band) && DAB.test(r.band.value);
            const fromBus = radioExtras(audio);
            const tuner = extra(r.tuner) || fromBus.tuner;
            const ensemble = extra(r.ensemble) || fromBus.ensemble;
            return <div className="mm-hero" data-testid="mm-now">
                <span className="mm-art mm-band">{ok(r.band) ? r.band.value : 'Radio'}</span>
                <div className="mm-info">
                    <span className="mm-tags">
                        {tuner ? <span className="mm-tag">{tuner}</span> : null}
                        {ok(r.preset) && r.preset.value !== 'None' ? <span className="mm-tag">Preset {r.preset.value}</span> : null}
                        {audioTags}
                        {phoneTags}
                        {flags.map(flag => r[flag[0]].value === 'Not received' ?
                            <span key={flag[0]} className="mm-tag mm-x" title={flag[1] + ' not received'}>{flag[1]}</span> :
                            <span key={flag[0]} className="mm-tag mm-on">{flag[1]}{flag[0] === 'pty' &&
                            r.pty.value !== 'Yes' ? ' ' + r.pty.value.replace('Code ', '') : ''}</span>)}
                    </span>
                    {dab ? <span className="mm-big">{shown(r.name) || 'No station'}</span> :
                        <span className="mm-big">{shown(r.frequency) || 'No frequency'}</span>}
                    {dab ? <span className="mm-title">{ensemble || shown(r.frequency) || r.band.value + ' radio'}</span> :
                        <span className="mm-title">{shown(r.name) || (ok(r.band) ? r.band.value + ' radio' : 'Radio')}</span>}
                    {shown(r.text) ? <span className="mm-line">{r.text.value}</span> : null}
                </div>
            </div>;
        }
        const m = data.media;
        const state = ok(m.state) ? m.state.value : '';
        const details = [shown(m.artist), shown(m.album)].filter(Boolean).join(' · ');
        const tile = <span className={'mm-art mm-' + (state === 'Playing' ? 'play' : state === 'Paused' ? 'pause' : 'stop')} aria-hidden="true" />;
        return <div className="mm-hero" data-testid="mm-now">
            {pauses && controlsAvailable ? <button type="button" className={'mm-art-btn' + (active === 'mute' ? ' mm-hit' : '')}
                aria-label={state === 'Playing' ? 'Pause' : 'Play'} disabled={off} onClick={() => control('mute', 'Play/pause')}>{tile}</button> : tile}
            <div className="mm-info">
                <span className="mm-tags">
                    {ok(m.type) ? <span className="mm-tag">{m.type.value}</span> : null}
                    {state ? <span className={'mm-tag' + (state === 'Playing' ? ' mm-on' : '')}>{state}</span> : null}
                    {audioTags}
                    {phoneTags}
                </span>
                <Ticker text={shown(m.track) || (m.device && shown(m.device)) || 'No track information'} />
                {details ? <span className="mm-line">{details}</span> : null}
                {shown(m.folder) ? <span className="mm-line mm-dim">{m.folder.value}</span> : null}
                {m.time && shown(m.time) ? <span className="mm-line mm-dim">{m.time.value}</span> : null}
                {data.progress !== null ? <span className="mm-track">Track {m.number.value} of {m.total.value}
                    <span className="db-meter"><span className="db-fill" style={{width: Math.round(data.progress * 100) + '%'}} /></span>
                </span> : null}
            </div>
        </div>;
    }

    // Mute pauses media players, so the centre key follows the detected active source,
    // not the Media/Radio view. Both send the same command.
    const pauses = data && data.source === 'media';
    const muted = audio && audio.mute;
    const off = !controlsAvailable || active !== null;
    const key = (action, label, mods, icon, text) => <Key mods={mods} icon={icon} label={label} text={text}
        hit={active === action} disabled={off} onTap={() => control(action, label)} />;
    // A failed poll keeps the last reading on screen, so say why it no longer updates.
    const stale = data && bus && bus.error ? ' · ' + bus.error : data && data.stale && data.received ? ' · Head unit silent' : '';
    const status = note ? note.text : (read ? 'Read at ' + time(read) + (live ? ' · Live every ' + LIVE_INTERVAL / 1000 + ' s' : '') :
        'Not read yet') + (data ? ' · Active source: ' + (data.source === 'radio' ? 'Radio' : 'Media') : '') + stale +
        (controlsAvailable ? '' : ' · Demo bridge: remote controls unavailable');

    return <Frame label="Multimedia page" title="Multimedia" statusId="mm-status" kind={note && note.kind} onBack={onExit}
        resetKey={source} status={status} actions={<span className="mm-acts">
            <Segments choices={[{value: 'media', label: 'Media'}, {value: 'radio', label: 'Radio'}]} value={source} onPick={setView} />
            <LiveSwitch on={live} onToggle={setLive} />
            <RefreshButton onClick={refresh} />
        </span>}>
        {callBanner()}
        {hero()}
        <div className={'mm-deck' + (active !== null ? ' mm-busy' : '')} role="group" aria-label="Remote media controls">
            <span className="mm-mid">
                {key('previous', 'Previous', 'mm-round', 'prev')}
                {key('mute', pauses ? 'Play/pause' : muted ? 'Unmute' : 'Mute', 'mm-round mm-main', pauses ? 'pp' : muted ? 'mute' : 'snd')}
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
