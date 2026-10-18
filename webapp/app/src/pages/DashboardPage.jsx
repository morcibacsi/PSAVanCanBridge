import {useEffect, useRef, useState} from 'react';
import {dashboard} from '../dashboard/model';
import metadata from '../dashboard/metadata.json';
import {time} from '../format';
import {useWide, Frame, Nav, Dot, Row, Chip, Button, Buttons} from '../components/ui';

export const LIVE_INTERVAL = 2000;

const NA = 'Unavailable';
const VIEWS = [
    {key: 'overview', title: 'Overview', description: 'Driving state at a glance.'},
    {key: 'engine', title: 'Engine', description: 'Temperatures, oil level and service interval.'},
    {key: 'trips', title: 'Trips & cruise', description: 'Trip computers, range, consumption and cruise control.'},
    {key: 'body', title: 'Doors & parking', description: 'Openings and parking sensor proximity.'},
    {key: 'lights', title: 'Lights', description: 'Exterior lamps and instrument warning lamps.'},
    {key: 'alerts', title: 'Alerts', description: 'Messages recorded in the three alert history fields.'},
    {key: 'fuel', title: 'Fuel tracker', description: 'Latest checkpoint and refill stored by the bridge.'}
];
const PARKING = [['fl', 'Front left'], ['fc', 'Front centre'], ['fr', 'Front right'],
    ['rl', 'Rear left'], ['rc', 'Rear centre'], ['rr', 'Rear right']];
const OPENINGS = [['front_left_door_open', 'db-fl'], ['front_right_door_open', 'db-fr'], ['rear_left_door_open', 'db-rl'],
    ['rear_right_door_open', 'db-rr'], ['hood_open', 'db-hood'], ['trunk_open', 'db-trunk'],
    ['rear_window_open', 'db-glass'], ['fuel_flap_open', 'db-flap']];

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
            setCar(data); setRead(new Date());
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

    const model = dashboard(car || {}, fuel);
    const all = {};
    model.status.concat.apply(model.status, model.sections.map(group => group.cards)).forEach(item => { all[item.key] = item; });
    const cardsOf = key => model.sections.filter(group => group.key === key)[0].cards;
    const parking = PARKING.map((zone, index) => all['parking-' + zone[0]] || all['parking-' + index]);
    const lamps = cardsOf('lights');
    const alertList = cardsOf('alerts');
    const active = VIEWS.filter(view => view.key === (section || (wide ? 'overview' : '')))[0];

    function back() {
        if (active && !wide) { setSection(null); } else { onExit(); }
    }
    function value(item, unit) {
        return ok(item) ? <span className="db-v" data-testid={'dashboard-' + item.key}>{item.value}
            {unit ? <span className="db-unit">{' ' + unit}</span> : null}</span> :
            <span className="db-v db-na" data-testid={'dashboard-' + item.key}>{NA}</span>;
    }
    function meter(part, state) {
        return <span className="db-meter"><span className={'db-fill db-f' + (state || 'plain')}
            style={{width: Math.round(part * 100) + '%'}} /></span>;
    }
    // Big-number tile. The model's unit can carry a temperature band ("°C · Normal").
    function tile(item, opts) {
        opts = opts || {};
        const parts = item.unit.split(' · ');
        const sub = opts.sub !== undefined ? opts.sub : parts[1];
        return <div key={item.key} className={'db-tile db-s' + (item.state || 'plain') + (opts.big ? ' db-big' : '')}>
            <span className="db-tlbl">{opts.label || item.label}</span>
            {value(item, parts[0])}
            {opts.meter !== undefined ? meter(ok(item) ? opts.meter : 0, item.state) : null}
            {sub ? <span className="db-tsub">{sub}</span> : null}
        </div>;
    }
    function row(item, label, sub) {
        return <Row key={item.key} mods={'db-s' + (item.state || 'plain')} label={label || item.label} tip={sub}>
            {value(item, item.unit)}</Row>;
    }
    function chip(item, label) {
        return <span key={item.key} className={'db-chip db-s' + (item.state || 'plain') +
            (item.value === 'On' || item.value === 'Open' || /^On /.test(item.value) ? ' db-on' : '')}>
            <span className="db-dot" /><span className="db-clbl">{label || item.label}</span>{value(item)}</span>;
    }
    function heading(text, note) {
        return <h2 className="db-h">{text}{note ? <span className="db-hnote">{note}</span> : null}</h2>;
    }

    function overview() {
        const fuelLevel = all.FuelLevel;
        const range = all.RemainingRange;
        return <div>
            <div className="db-pills">{model.status.map(item => <span key={item.key}
                className={'db-pill' + (item.value === 'On' || item.value === 'Reverse' ? ' db-on' : '')}>
                {item.label} <b data-testid={'dashboard-' + item.key}>{item.value}</b></span>)}</div>
            <div className="db-tiles">
                {tile(all.Speed, {big: true})}
                {tile(all.Rpm, {big: true, meter: fraction(all.Rpm.value, 7000)})}
                {tile(all.gearbox, {big: true})}
                {tile(fuelLevel, {meter: fraction(fuelLevel.value, 100),
                    sub: ok(range) ? range.value + ' km range' : ''})}
                {tile(all.ExternalTemperature)}
                {tile(all.Odometer)}
            </div>
        </div>;
    }
    function engine() {
        const maintenance = all.maintenance;
        const overdue = ok(maintenance) && maintenance.value.charAt(0) === '-';
        return <div className="db-tiles">
            {tile(all.CoolantTemperature, {big: true, meter: fraction(all.CoolantTemperature.value, 130)})}
            {tile(all.EngineOilTemperature, {big: true, meter: fraction(all.EngineOilTemperature.value, 150)})}
            {tile(all.EngineOilLevel, {meter: fraction(all.EngineOilLevel.value, 100)})}
            {tile(overdue ? {key: maintenance.key, label: maintenance.label, value: maintenance.value,
                unit: maintenance.unit, state: 'warning'} : maintenance,
            {label: 'Service due in', sub: ok(maintenance) ? overdue ? 'Overdue' : 'Until next service' : ''})}
            {ok(all.CoolantTemperature) ? null : <p className="db-note">Engine temperatures need the ignition on.</p>}
        </div>;
    }
    function trips() {
        return <div>
            {heading('Trip computers')}
            <div className="db-tiles">{[1, 2].map(number => <div key={number} className="db-tile db-trip">
                <span className="db-tlbl">Trip {number}</span>
                {[['Distance', 'Distance', 'km'], ['Speed', 'Avg speed', 'km/h'], ['Consumption', 'Consumption', 'l/100 km']]
                    .map(stat => <span key={stat[0]} className="db-stat"><span className="db-slbl">{stat[1]}</span>
                        {value(all['Trip' + number + stat[0]], stat[2])}</span>)}
            </div>)}</div>
            {heading('Range & consumption')}
            <div className="st-card">{[all.RemainingRange, all.TotalRange, all.InstantConsumption, all.ConsumptionForCMB]
                .map(item => row(item))}</div>
            {heading('Cruise control')}
            <div className="st-card">{row(all['cruise-function'], 'Selected function')}{row(all['cruise-status'], 'Function status')}
                {row(all.CruiseControlSpeed, 'Set speed')}</div>
        </div>;
    }
    function zone(item, index) {
        const match = ok(item) && /^(\d) \/ (\d)$/.exec(item.value);
        const bars = [];
        for (let bar = 0; bar < (index % 3 === 1 ? 4 : 3); bar += 1) {
            bars.push(<span key={bar} className={'db-bar' + (match && bar < +match[1] ? ' on' : '')} />);
        }
        return <span key={index} className={'db-zone db-s' + (item.state || 'plain')}>{bars}</span>;
    }
    function body() {
        const doors = OPENINGS.map(part => all[part[0]]);
        const open = doors.filter(item => item.value === 'Open').length;
        const inactive = parking.every(item => item.value === 'Inactive');
        return <div>
            <div className="db-split">
                <div className="db-car" aria-hidden="true">
                    <div className="db-zones">{parking.slice(0, 3).map(zone)}</div>
                    <div className="db-shell">{OPENINGS.map((part, index) => <span key={part[0]}
                        className={'db-part ' + part[1] + (doors[index].value === 'Open' ? ' db-open' : '')} />)}</div>
                    <div className="db-zones db-rear">{parking.slice(3).map((item, index) => zone(item, index + 3))}</div>
                </div>
                <div className="db-aside">
                    {heading('Openings', ok(doors[0]) ? open ? open + ' open' : 'All closed' : '')}
                    <div className="db-chips db-two">{doors.map(item => chip(item))}</div>
                </div>
            </div>
            {heading('Parking sensors', inactive ? 'Inactive' : ok(parking[0]) ? 'More bars = closer' : '')}
            <div className="db-chips db-three">{parking.map((item, index) => chip(item, PARKING[index][1]))}</div>
        </div>;
    }
    function lights() {
        const signals = Object.keys(metadata.SIGNAL_DISPLAY).length;
        const on = lamps.filter(item => /^On/.test(item.value));
        return <div>
            <div className="db-pills"><span className="db-pill">
                {on.length ? on.length + ' on' : ok(lamps[0]) ? 'All lamps off' : 'Lamp data unavailable'}</span>
            {on.length ? <span className="db-pill db-on">{on.map(item => item.label).join(', ')}</span> : null}</div>
            {heading('Exterior lamps')}
            <div className="db-chips db-three">{lamps.slice(0, signals).map(item => chip(item))}</div>
            {heading('Warning lamps')}
            <div className="db-chips db-three">{lamps.slice(signals).map(item => chip(item))}</div>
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
        if (key === 'overview') { return brief(all.Speed) + ' · ' + (ok(all.gearbox) ? all.gearbox.value : '—') + ' · Fuel ' + brief(all.FuelLevel); }
        if (key === 'engine') { return 'Coolant ' + brief(all.CoolantTemperature) + ' · Oil ' + brief(all.EngineOilTemperature); }
        if (key === 'trips') { return 'Range ' + brief(all.RemainingRange) + ' · Trip 1 ' + brief(all.Trip1Distance); }
        if (key === 'body') {
            const open = OPENINGS.filter(part => all[part[0]].value === 'Open').length;
            return (ok(all[OPENINGS[0][0]]) ? open ? open + ' open' : 'All closed' : 'Doors unavailable') + ' · Parking ' +
                (parking.every(item => item.value === 'Inactive') ? 'inactive' : ok(parking[0]) ? 'active' : 'unavailable');
        }
        if (key === 'lights') {
            const on = lamps.filter(item => /^On/.test(item.value)).length;
            return ok(lamps[0]) ? on + ' on' : 'Unavailable';
        }
        if (key === 'alerts') {
            const known = alertList.filter(item => ok(item) && item.key !== 'no-alerts').length;
            return known ? known + (known === 1 ? ' alert' : ' alerts') : ok(alertList[0]) ? 'No active alerts' : 'Unavailable';
        }
        return ok(all['refill-change']) ? 'Refill ' + all['refill-change'].value.replace(' to ', ' → ') : 'No history';
    }
    function badge(key) {
        const items = {engine: cardsOf('overview'), body: cardsOf('body').filter(item => item.value === 'Open'),
            lights: lamps.filter(item => item.state === 'warning' || item.state === 'critical'),
            alerts: alertList.filter(item => item.state === 'warning' || item.state === 'critical')}[key];
        const flagged = items ? items.filter(item => item.state === 'warning' || item.state === 'critical') : [];
        return flagged.length ? <Dot kind={'db-d' + worst(flagged)}>{flagged.length}</Dot> : null;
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

    const views = {overview, engine, trips, body, lights, alerts, fuel: fuelView};
    const state = read ? 'Read at ' + time(read) + (live ? ' · Live every ' + LIVE_INTERVAL / 1000 + ' s' : '') : 'Reading...';
    return <Frame root={root} wide={wide} mods="db" label="Bridge dashboard"
        title={confirming ? 'Delete fuel history' : active ? active.title : 'Dashboard'}
        statusId="dashboard-status" onBack={confirming ? () => setConfirming(false) : back} backDisabled={!!busy} nav={nav()}
        resetKey={(confirming ? 'confirm' : '') + (active ? active.key : '')} kind={busy ? '' : notice && notice.kind}
        status={busy || (notice ? notice.text : bridge.demo ? <span><span className="db-tag">SAMPLE</span>
            {'Demo bridge · invented values · ' + state}</span> : state)}
        actions={<span><Chip onClick={() => setLive(!live)}>{live ? 'Live on' : 'Live off'}</Chip>
            <Button primary disabled={!!busy} onClick={refresh}>Refresh</Button></span>}>
        {confirming ? confirmView() : active ? <div aria-label={active.title}><p className="st-desc">{active.description}</p>
            {views[active.key]()}</div> : nav()}
    </Frame>;
}
