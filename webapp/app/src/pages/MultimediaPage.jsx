import {useEffect, useRef, useState} from 'react';
import {readMultimedia} from '../multimedia/model';
import {time} from '../format';
import {Frame, Segments, Switch, Button} from '../components/ui';

export const LIVE_INTERVAL = 3000;
const ok = reading => reading.status === 'ok';
const shown = reading => ok(reading) ? reading.value : '';

// Now playing from the native Media or Radio domain. Reads happen when the page opens, on
// Refresh, and every few seconds while Live is on (the default; the user can switch it off).
// Readings stay on the device.
export default function MultimediaPage({onExit, bridge}) {
    const [data, setData] = useState(null);
    const [read, setRead] = useState(null);
    const [view, setView] = useState(null);
    const [live, setLive] = useState(true);
    const alive = useRef(true);
    const [busy, setBusy] = useState(false);
    const [command, setCommand] = useState('');
    const pending = useRef(null);
    const cooldown = useRef(null);
    const sending = useRef(false);
    const controlsAvailable = bridge && !bridge.demo;

    function control(action, label) {
        if (!controlsAvailable || sending.current) { return; }
        sending.current = true;
        setBusy(true);
        setCommand('Sending ' + label.toLowerCase() + '…');
        pending.current = bridge.request('POST', 'multimediaControl', {action}, (error, result) => {
            if (!alive.current) { return; }
            pending.current = null;
            setCommand(error ? error.message : result && result.accepted === true ?
                label + ' accepted' : 'Unexpected reply; command outcome unknown.');
            // Firmware owns release. Avoid another tap during its press/release gap.
            cooldown.current = setTimeout(() => {
                cooldown.current = null;
                sending.current = false;
                setBusy(false);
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
            clearTimeout(cooldown.current);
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
                <span className="mm-tags">
                    {ok(r.band) ? <span className="mm-tag">{r.band.value}</span> : null}
                    {ok(r.preset) && r.preset.value !== 'None' ? <span className="mm-tag">Preset {r.preset.value}</span> : null}
                    {flags.map(flag => <span key={flag[0]} className="mm-tag mm-on">{flag[1]}{flag[0] === 'pty' &&
                        r.pty.value !== 'Yes' ? ' ' + r.pty.value.replace('Code ', '') : ''}</span>)}
                </span>
                <span className="mm-big">{shown(r.frequency) || 'No frequency'}</span>
                <span className="mm-title">{shown(r.name) || (ok(r.band) ? r.band.value + ' radio' : 'Radio')}</span>
                {shown(r.text) ? <span className="mm-line">{r.text.value}</span> : null}
            </div>;
        }
        const m = data.media;
        const state = ok(m.state) ? m.state.value : '';
        const details = [shown(m.artist), shown(m.album)].filter(Boolean).join(' · ');
        return <div className="mm-hero" data-testid="mm-now">
            <span className={'mm-icon mm-' + (state === 'Playing' ? 'play' : state === 'Paused' ? 'pause' : 'stop')} aria-hidden="true" />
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

    return <Frame label="Multimedia page" title="Multimedia" statusId="mm-status" onBack={onExit} resetKey={source}
        status={(read ? 'Read at ' + time(read) + (live ? ' · Live every ' + LIVE_INTERVAL / 1000 + ' s' : '') : 'Not read yet') +
            (data ? ' · Active source: ' + (data.source === 'radio' ? 'Radio' : 'Media') : '')}
        actions={<Button primary onClick={refresh}>Refresh</Button>}>
        <div className="mm-top">
            <Segments choices={[{value: 'media', label: 'Media'}, {value: 'radio', label: 'Radio'}]} value={source} onPick={setView} />
            <span className="mm-live st-tap" onClick={() => setLive(!live)}>Live
                <Switch on={live} label="Live update" onToggle={() => setLive(!live)} /></span>
        </div>
        <div className="mm-controls" role="group" aria-label="Remote media controls">
            <div className="mm-control-group">
                <Button disabled={!controlsAvailable || busy} onClick={() => control('previous', 'Previous')}>Previous</Button>
                <Button primary disabled={!controlsAvailable || busy} onClick={() => control('mute', 'Mute')}>Mute</Button>
                <Button disabled={!controlsAvailable || busy} onClick={() => control('next', 'Next')}>Next</Button>
            </div>
            <div className="mm-control-group">
                <Button disabled={!controlsAvailable || busy} onClick={() => control('volumeDown', 'Volume −')}>Volume −</Button>
                <Button disabled={!controlsAvailable || busy} onClick={() => control('source', 'Source')}>Source</Button>
                <Button disabled={!controlsAvailable || busy} onClick={() => control('volumeUp', 'Volume +')}>Volume +</Button>
            </div>
        </div>
        <p className="mm-command" role="status" data-testid="mm-command">{!controlsAvailable ?
            'Demo bridge · Controls unavailable' : command || 'Remote controls · Mute may also pause media'}</p>
        {hero()}
        <p className="st-desc">Values come from the NAC native {source === 'radio' ? 'Radio' : 'Media'} API and stay on this
            device. Availability depends on firmware; missing values are not zeros.</p>
    </Frame>;
}
