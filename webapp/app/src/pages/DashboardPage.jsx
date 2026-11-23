import {useEffect, useRef, useState} from 'react';
import {dashboard} from '../dashboard/model';
import metadata from '../dashboard/metadata.json';
import {time} from '../format';
import {SYMBOLS, GENERIC} from '../dashboard/lamps';
import {useWide, Frame, Nav, Dot, Row, LiveSwitch, RefreshButton, Button, Buttons} from '../components/ui';

export const LIVE_INTERVAL = 2000;

const NA = 'Unavailable';
// Drive and Car fill one NAC SD screen, so they have no description line.
const VIEWS = [
    {key: 'drive', title: 'Drive'},
    {key: 'trips', title: 'Trips', description: 'Trip computers and range.'},
    {key: 'car', title: 'Car'},
    {key: 'alerts', title: 'Alerts', description: 'Messages recorded in the three alert history fields.'},
    {key: 'fuel', title: 'Fuel tracker', description: 'Latest checkpoint and refill stored by the bridge.'}
];
const PARKING = [['fl', 'Front left'], ['fc', 'Front centre'], ['fr', 'Front right'],
    ['rl', 'Rear left'], ['rc', 'Rear centre'], ['rr', 'Rear right']];
const OPENINGS = [['front_left_door_open', 'db-fl'], ['front_right_door_open', 'db-fr'], ['rear_left_door_open', 'db-rl'],
    ['rear_right_door_open', 'db-rr'], ['hood_open', 'db-hood'], ['trunk_open', 'db-trunk'],
    ['rear_window_open', 'db-glass'], ['fuel_flap_open', 'db-flap']];
// Width of each corner parking bar, nearest the car first: the zones widen outwards like an arc.
const CORNER = [62, 78, 94];

const ok = item => !!item && item.value !== NA;
const fraction = (value, max) => Math.max(0, Math.min(1, Number(value) / max));
// Short "value unit" text for summaries; the band after "·" in temperature units is dropped.
function brief(item) { return ok(item) ? item.value + (item.unit ? ' ' + item.unit.split(' · ')[0] : '') : '—'; }
function worst(items) {
    return items.some(item => item.state === 'critical') ? 'critical' : items.some(item => item.state === 'warning') ? 'warning' : '';
}

// Bridge dashboard in the Setup layout: section list -> detail below 900 px, sidebar + detail
// above. Values keep the model's units, sentinels and Unavailable text. Reads go through the
// bridge (GET carstate.json, GET fuel_tracker.json): when the page opens, on Refresh, and the
// car state every LIVE_INTERVAL while Live is on (the default; the user can switch it off). DELETE fuel_tracker.json runs
// only after a confirmation and is never retried.
export default function DashboardPage({bridge, onExit}) {
    const [section, setSection] = useState(null);
    const [car, setCar] = useState(null);
    // {fields, at}: values in car that are the bridge's last ones (car/nacCarState.js), shown grey
    const [old, setOld] = useState(null);
    const [fuel, setFuel] = useState(null);
    const [read, setRead] = useState(null);
    const [live, setLive] = useState(true);
    const [busy, setBusy] = useState('');
    const [notice, setNotice] = useState(null);
    const [confirming, setConfirming] = useState(false);
    const pending = useRef({});
    const alive = useRef(true);
    const [wide, root] = useWide();

    // One request per kind at a time; a Live tick is skipped while the last read is pending.
    function call(kind, method, path, done) {
        if (pending.current[kind]) { return; }
        pending.current[kind] = bridge.request(method, path, null, (error, data) => {
            delete pending.current[kind];
            if (alive.current) { done(error, data); }
        });
    }
    function readCar() {
        call('car', 'GET', 'carstate.json', (error, data) => {
            if (error || !data || typeof data !== 'object') {
                setNotice({kind: 'error', source: 'car', text: 'Car state not read: ' + (error ? error.message : 'invalid reply')});
                return;
            }
            setCar(data); setRead(new Date()); setOld(bridge.carStateOld ? bridge.carStateOld() : null);
            setNotice(current => current && current.source === 'car' ? null : current);
        });
    }
    function readFuel() {
        call('fuel', 'GET', 'fuel_tracker.json', (error, data) => {
            if (error) { setNotice({kind: 'error', text: 'Fuel tracker not read: ' + error.message}); return; }
            setFuel(data && typeof data === 'object' ? data : null);
        });
    }
    function refresh() { setNotice(null); readCar(); readFuel(); }
    function deleteFuel() {
        setConfirming(false); setBusy('Deleting fuel history...');
        call('delete', 'DELETE', 'fuel_tracker.json', (error, data) => {
            setBusy('');
            if (error) { setNotice({kind: 'error', text: 'Delete failed: ' + error.message}); return; }
            setNotice({kind: 'ok', text: data && data.deleted === false ? 'There was no fuel history to delete.' : 'Fuel history deleted.'});
            readFuel();
        });
    }
    // First read after the page is attached, never while the app mounts detached.
    useEffect(() => {
        const timer = setTimeout(refresh, 0);
        return () => {
            alive.current = false;
            clearTimeout(timer);
            Object.keys(pending.current).forEach(kind => pending.current[kind]());
        };
    }, []);
    useEffect(() => {
        if (!live) { return undefined; }
        const timer = setInterval(readCar, LIVE_INTERVAL);
        return () => clearInterval(timer);
    }, [live]);

    const model = dashboard(car || {}, fuel, old && old.fields);
    const all = {};
    model.sections.forEach(group => group.cards.forEach(item => { all[item.key] = item; }));
    const cardsOf = key => model.sections.filter(group => group.key === key)[0].cards;
    const parking = PARKING.map((zone, index) => all['parking-' + zone[0]] || all['parking-' + index]);
    const lamps = cardsOf('car').filter(item => item.key.indexOf('light-') === 0);
    const signals = Object.keys(metadata.SIGNAL_DISPLAY).length;
    const lit = item => /^On/.test(item.value);
    const alertList = cardsOf('alerts');
    const active = VIEWS.filter(view => view.key === (section || (wide ? 'drive' : '')))[0];

    function back() {
        if (active && !wide) { setSection(null); } else { onExit(); }
    }
    function value(item, unit) {
        return ok(item) ? <span className={'db-v' + (item.old ? ' db-old' : '')} data-testid={'dashboard-' + item.key}>{item.value}
            {unit ? <span className="db-unit">{' ' + unit}</span> : null}</span> :
            <span className="db-v db-na" data-testid={'dashboard-' + item.key}>{NA}</span>;
    }
    function meter(part, state) {
        return <span className="db-meter"><span className={'db-fill db-f' + (state || 'plain')}
            style={{width: Math.round(part * 100) + '%'}} /></span>;
    }
    function row(item, label, sub) {
        return <Row key={item.key} mods={'db-s' + (item.state || 'plain')} label={label || item.label} tip={sub}>
            {value(item, item.unit)}</Row>;
    }
    function heading(text, note) {
        return <h2 className="db-h">{text}{note ? <span className="db-hnote">{note}</span> : null}</h2>;
    }
    // Text twin of a drawing: openings and parking zones for tests and assistive technology.
    function hidden(items, labels) {
        return <ul className="db-sr">{items.map((item, index) => <li key={item.key}>
            {(labels ? labels[index] : item.label) + ': '}{value(item)}</li>)}</ul>;
    }

    // Drive: speed with gear, engine speed and consumption, the cruise strip, then two columns of rows.
    function gauge(item, max) {
        const parts = item.unit.split(' · ');
        return <div key={item.key} className={'db-r db-s' + (item.state || 'plain')}>
            <span className="db-rl">{item.label}</span>
            <span className="db-rm">{meter(ok(item) ? fraction(item.value, max) : 0, item.state)}</span>
            <span className="db-rv">{value(item, parts[0])}{ok(item) && parts[1] ? <span className="db-band">{parts[1]}</span> : null}</span>
        </div>;
    }
    function plain(item) {
        return <div key={item.key} className="db-r"><span className="db-rl">{item.label}</span>
            <span className="db-rv">{value(item, item.unit)}</span></div>;
    }
    function drive() {
        const maintenance = all.maintenance;
        const overdue = ok(maintenance) && maintenance.value.charAt(0) === '-';
        // The gear box shows the short gear; a manual gearbox moves "Manual" to the box label.
        const gear = ok(all.gearbox) ? all.gearbox.value : '';
        const manual = /^(Automated )?[Mm]anual ?/.exec(gear);
        const shown = (manual ? gear.slice(manual[0].length) : gear) || '—';
        // The snow programme's * becomes a drawn snowflake: the NAC font has no U+2744.
        const snow = / \*$/.test(shown);
        return <div className="db-drive">
            <div className="db-hero">
                <div className="db-hc db-hspeed">
                    <span className={'db-gear' + (gear ? '' : ' db-na') + (shown.length > 2 ? ' db-gsm' : '')}>
                        <span aria-hidden="true">{snow ? shown.slice(0, -2) : shown}
                            {snow ? <span className="db-sf"><i /><i className="db-sf1" /><i className="db-sf2" /></span> : null}</span>
                        <span className="db-glbl">{manual ? manual[0] : 'Gear'}</span>
                        <span className="db-sr">{value(all.gearbox)}</span></span>
                    <span className="db-tlbl">Speed</span>{value(all.Speed, 'km/h')}
                </div>
                <div className="db-hc"><span className="db-tlbl">Engine speed</span>{value(all.Rpm, 'rpm')}
                    {meter(ok(all.Rpm) ? fraction(all.Rpm.value, 7000) : 0)}</div>
                <div className="db-hc"><span className="db-tlbl">Instant consumption</span>{value(all.InstantConsumption, 'l/100 km')}
                    <span className="db-tsub">Fuel used {value(all.ConsumptionForCMB, 'mm³')}</span></div>
            </div>
            <div className={'db-cruise db-s' + (all['cruise-status'].state || 'plain')}>
                {[all['cruise-status'], all['cruise-function'], all.CruiseControlSpeed].map(item => <span key={item.key}
                    className="db-cs"><span className="db-cl">{item.label}</span>{value(item, item.unit)}</span>)}
            </div>
            <div className="db-col">
                {gauge(all.FuelLevel, 100)}{gauge(all.CoolantTemperature, 130)}
                {gauge(all.EngineOilTemperature, 150)}{gauge(all.EngineOilLevel, 100)}
            </div>
            <div className="db-col db-col2">
                {plain(all.RemainingRange)}{plain(all.ExternalTemperature)}{plain(all.Odometer)}
                {plain(overdue ? {key: maintenance.key, label: 'Service overdue', value: maintenance.value,
                    unit: maintenance.unit} : maintenance)}
            </div>
        </div>;
    }
    function trips() {
        return <div>
            {heading('Range')}
            <div className="st-card">{[all.RemainingRange, all.TotalRange].map(item => row(item))}</div>
            {heading('Trip computers')}
            <div className="db-tiles">{[1, 2].map(number => <div key={number} className="db-tile db-trip">
                <span className="db-tlbl">Trip {number}</span>
                {[['Distance', 'Distance', 'km'], ['Speed', 'Avg speed', 'km/h'], ['Consumption', 'Consumption', 'l/100 km']]
                    .map(stat => <span key={stat[0]} className="db-stat"><span className="db-slbl">{stat[1]}</span>
                        {value(all['Trip' + number + stat[0]], stat[2])}</span>)}
            </div>)}</div>
        </div>;
    }

    // Car: top view with openings, parking zones and lamps, then lamp tiles.
    function zone(item, index) {
        const match = ok(item) && /^(\d) \/ (\d)$/.exec(item.value);
        const corner = index % 3 !== 1;
        const bars = [];
        for (let bar = 0; bar < (corner ? 3 : 4); bar += 1) {
            bars.push(<span key={bar} className={'db-bar' + (match && bar < +match[1] ? ' on' : '')}
                style={corner ? {width: CORNER[bar] + '%'} : null} />);
        }
        // Front zones are drawn above the car, so their nearest bar comes last.
        if (index < 3) { bars.reverse(); }
        return <span key={index} className={'db-zone db-z' + PARKING[index][0] + ' db-s' + (item.state || 'plain')}>{bars}</span>;
    }
    function symbol(key) {
        return <span className="db-sym" aria-hidden="true">{(SYMBOLS[key] || GENERIC).map((shape, index) =>
            <span key={index} className={'db-' + shape[0]} style={{left: shape[1], top: shape[2], width: shape[3],
                height: shape[4], borderRadius: shape[5]}} />)}</span>;
    }
    function lampTile(item) {
        return <span key={item.key} className={'db-lamp db-s' + (item.state || 'plain') + (lit(item) ? ' db-on' : '')}>
            {symbol(item.key.slice(6))}<span className="db-llbl">{item.label}</span>
            <span className="db-sr">{value(item)}</span></span>;
    }
    function carView() {
        const doors = OPENINGS.map(part => all[part[0]]);
        const on = key => lit(all['light-' + key]);
        const front = on('drl') || on('low_beam_on') || on('high_beam_on') || on('parking_light_indicator');
        const left = on('left_turn_indicator') || on('hazard');
        const right = on('right_turn_indicator') || on('hazard');
        const warnings = lamps.slice(signals);
        const shown = warnings.filter(lit);
        return <div className="db-carv">
            <div className="db-car" aria-hidden="true"><div className="db-carbox">
                <div className="db-zones">{parking.slice(0, 3).map(zone)}</div>
                <div className="db-shell">
                    <span className="db-ws" />
                    {OPENINGS.map((part, index) => <span key={part[0]}
                        className={'db-part ' + part[1] + (doors[index].value === 'Open' ? ' db-open' : '')} />)}
                    <span className={'db-hl db-hll' + (front ? ' on' : '')} /><span className={'db-hl db-hlr' + (front ? ' on' : '')} />
                    <span className={'db-ti db-tfl' + (left ? ' on' : '')} /><span className={'db-ti db-tfr' + (right ? ' on' : '')} />
                    <span className={'db-ti db-trl' + (left ? ' on' : '')} /><span className={'db-ti db-trr' + (right ? ' on' : '')} />
                    <span className={'db-tail db-hll' + (on('parking_light_indicator') ? ' on' : '')} />
                    <span className={'db-tail db-hlr' + (on('parking_light_indicator') ? ' on' : '')} />
                </div>
                <div className="db-zones db-rear">{parking.slice(3).map((item, index) => zone(item, index + 3))}</div>
            </div></div>
            <div className="db-aside">
                {hidden(doors)}{hidden(parking, PARKING.map(zone => zone[1]))}
                {heading('Exterior lamps')}
                <div className="db-lamps">{lamps.slice(0, signals).map(lampTile)}</div>
                {heading('Warning lamps')}
                {shown.length ? <div className="db-lamps">{shown.map(lampTile)}</div> :
                    <p className="db-note">{ok(warnings[0]) ? 'No warning lamps on.' : 'Warning lamp data unavailable.'}</p>}
            </div>
        </div>;
    }
    function alerts() {
        const known = alertList.filter(item => ok(item) && item.key !== 'no-alerts');
        return <div>
            <div className="db-pills"><span className={'db-pill db-s' + (worst(alertList) || 'normal')}>
                {known.length ? known.length + (known.length === 1 ? ' alert' : ' alerts') :
                    ok(alertList[0]) ? 'No active alerts' : 'Alert history unavailable'}</span></div>
            <div className="st-card">{alertList.map(item => row(item, item.label,
                item.state === 'critical' ? 'Stop safely and check the vehicle.' : ''))}</div>
        </div>;
    }
    function fuelView() {
        const refill = all['refill-change'];
        const match = ok(refill) && /^(\d+)% to (\d+)%$/.exec(refill.value);
        return <div>
            {heading('Last refill')}
            <div className="db-tiles">
                <div className="db-tile db-wide db-splain">
                    <span className="db-tlbl">Tank level before and after</span>
                    {value(refill)}
                    <span className="db-meter">{match ? <span>
                        <span className="db-fill db-fplain" style={{width: match[1] + '%'}} />
                        <span className="db-fill db-fadd" style={{width: (match[2] - match[1]) + '%'}} /></span> : null}</span>
                </div>
            </div>
            <div className="st-card">{row(all['refill-increase'], 'Added')}{row(all['refill-odo'], 'Odometer')}
                {row(all['refill-time'], 'Time')}</div>
            {heading('Checkpoint')}
            <div className="st-card">{row(all['checkpoint-fuel'], 'Fuel level')}{row(all['checkpoint-odo'], 'Odometer')}
                {row(all['checkpoint-time'], 'Time')}</div>
            <div className="st-card">
                <Row label="Delete tracker data" tip="Removes the refill history stored on the bridge.">
                    <Button disabled={!!busy || !fuel} onClick={() => setConfirming(true)}>Delete</Button></Row>
            </div>
        </div>;
    }

    // Section list summaries and badges: the list itself is the at-a-glance view on SD.
    function summary(key) {
        const text = describe(key);
        return /^[^\d]*—[^\d]*$/.test(text) ? 'Unavailable' : text;
    }
    function describe(key) {
        if (key === 'drive') {
            return brief(all.Speed) + ' · ' + (ok(all.gearbox) ? all.gearbox.value : '—') + ' · Fuel ' + brief(all.FuelLevel);
        }
        if (key === 'trips') { return 'Range ' + brief(all.RemainingRange) + ' · Trip 1 ' + brief(all.Trip1Distance); }
        if (key === 'car') {
            const open = OPENINGS.filter(part => all[part[0]].value === 'Open').length;
            const on = lamps.slice(0, signals).filter(lit).length;
            return (ok(all[OPENINGS[0][0]]) ? open ? open + ' open' : 'All closed' : 'Doors unavailable') + ' · ' +
                (ok(lamps[0]) ? on + ' lamps on' : 'Lamps unavailable');
        }
        if (key === 'alerts') {
            const known = alertList.filter(item => ok(item) && item.key !== 'no-alerts').length;
            return known ? known + (known === 1 ? ' alert' : ' alerts') : ok(alertList[0]) ? 'No active alerts' : 'Unavailable';
        }
        return ok(all['refill-change']) ? 'Refill ' + all['refill-change'].value.replace(' to ', ' → ') : 'No history';
    }
    function badge(key) {
        const items = {drive: cardsOf('drive'), car: cardsOf('car').filter(item => item.value === 'Open' || lit(item)),
            alerts: alertList}[key];
        const flagged = items ? items.filter(item => item.state === 'warning' || item.state === 'critical') : [];
        // a small grey dot: the section shows old bridge values
        const stale = key !== 'fuel' && cardsOf(key).some(item => item.old) ? <Dot kind="db-dold" /> : null;
        const count = flagged.length ? <Dot kind={'db-d' + worst(flagged)}>{flagged.length}</Dot> : null;
        return count || stale ? <span>{count}{stale}</span> : null;
    }
    function nav() {
        return <Nav label="Dashboard sections" grid={!wide} active={active && active.key} onOpen={setSection}
            items={VIEWS.map(view => ({key: view.key, title: view.title, badge: badge(view.key), summary: summary(view.key)}))} />;
    }

    function confirmView() {
        return <div aria-label="Delete fuel history">
            <p className="st-msg">Delete the fuel refill history stored on the bridge? This cannot be undone.</p>
            <Buttons list={[['Delete history', deleteFuel, true], ['Cancel', () => setConfirming(false)]]} />
        </div>;
    }

    const views = {drive, trips, car: carView, alerts, fuel: fuelView};
    const state = read ? 'Read at ' + time(read) + (live ? ' · Live every ' + LIVE_INTERVAL / 1000 + ' s' : '') +
        (old ? ' · Grey: bridge values from ' + time(new Date(old.at)) : '') : 'Reading...';
    return <Frame root={root} wide={wide} mods="db" label="Bridge dashboard"
        title={confirming ? 'Delete fuel history' : active ? active.title : 'Dashboard'}
        statusId="dashboard-status" onBack={confirming ? () => setConfirming(false) : back} backDisabled={!!busy} nav={nav()}
        resetKey={(confirming ? 'confirm' : '') + (active ? active.key : '')} kind={busy ? '' : notice && notice.kind}
        status={busy || (notice ? notice.text : bridge.demo ? <span><span className="db-tag">SAMPLE</span>
            {'Demo bridge · invented values · ' + state}</span> : state)}
        actions={<span><LiveSwitch on={live} onToggle={setLive} />
            <RefreshButton disabled={!!busy} onClick={refresh} /></span>}>
        {confirming ? confirmView() : active ? <div aria-label={active.title} className={wide ? 'db-hd' : ''}>
            {active.description ? <p className="st-desc">{active.description}</p> : null}{views[active.key]()}</div> : nav()}
    </Frame>;
}
