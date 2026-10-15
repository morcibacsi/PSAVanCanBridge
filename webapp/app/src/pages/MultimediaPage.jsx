import {useEffect, useRef, useState} from 'react';
import {readMultimedia} from '../multimedia/model';
import Scroller from '../components/Scroller';

export const LIVE_INTERVAL = 3000;
const pad = n => (n < 10 ? '0' : '') + n;
const clock = date => pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
const ok = reading => reading.status === 'ok';
const shown = reading => ok(reading) ? reading.value : '';

// Now playing from the native Media or Radio domain. Reads happen when the page opens, on
// Refresh, and every few seconds only while the user keeps Live on. Readings stay on the device.
export default function MultimediaPage({onExit}) {
    const [data, setData] = useState(null);
    const [read, setRead] = useState(null);
    const [view, setView] = useState(null);
    const [live, setLive] = useState(false);
    const alive = useRef(true);

    function refresh() {
        if (!alive.current) { return; }
        setData(readMultimedia()); setRead(new Date());
    }
    // First read after the page is attached, never while the app mounts detached.
    useEffect(() => {
        const timer = setTimeout(refresh, 0);
        return () => { alive.current = false; clearTimeout(timer); };
    }, []);
    useEffect(() => {
        if (!live) { return undefined; }
        const timer = setInterval(refresh, LIVE_INTERVAL);
        return () => clearInterval(timer);
    }, [live]);

    const source = view || (data ? data.source : 'media');
    function row(key, reading) {
        return <div key={key} className="st-row">
            <div className="st-txt"><span className="st-lbl">{reading.label}</span><span className="st-tip">{reading.api}</span></div>
            <div className="st-ctl"><span className={'st-val mm-' + reading.status} data-testid={'mm-' + key}>{reading.value}</span></div>
        </div>;
    }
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

    const domain = data ? data[source] : null;
    return <section className="st mm" aria-label="Multimedia page">
        <div className="st-bar">
            <button type="button" className="st-back" aria-label="Back" onClick={onExit} />
            <span className="st-acts"><button type="button" className="st-primary" onClick={refresh}>Refresh</button></span>
            <div className="st-head"><h1 className="st-title">Multimedia</h1>
                <div className="st-sub" role="status" data-testid="mm-status">{read ? 'Read at ' + clock(read) +
                    (live ? ' · Live every ' + LIVE_INTERVAL / 1000 + ' s' : '') : 'Not read yet'}
                {data ? ' · Active source: ' + (data.source === 'radio' ? 'Radio' : 'Media') : ''}</div></div>
        </div>
        <div className="st-main"><Scroller label="multimedia" resetKey={source}>
            <div className="mm-top">
                <span className="st-seg st-seg2">{[['media', 'Media'], ['radio', 'Radio']].map(item => <button type="button"
                    key={item[0]} className={source === item[0] ? 'on' : ''} aria-pressed={source === item[0] ? 'true' : 'false'}
                    onClick={() => setView(item[0])}>{item[1]}</button>)}</span>
                <span className="mm-live st-tap" onClick={() => setLive(!live)}>Live
                    <button type="button" role="switch" aria-checked={live ? 'true' : 'false'} aria-label="Live update"
                        className={'st-sw' + (live ? ' on' : '')} onClick={event => { event.stopPropagation(); setLive(!live); }} /></span>
            </div>
            {hero()}
            {domain ? <div className="st-card">{Object.keys(domain).map(key => row(key, domain[key]))}</div> : null}
            <p className="st-desc">Values come from the NAC native {source === 'radio' ? 'Radio' : 'Media'} API and stay on this
                device. Availability depends on firmware; missing values are not zeros.</p>
        </Scroller></div>
    </section>;
}
