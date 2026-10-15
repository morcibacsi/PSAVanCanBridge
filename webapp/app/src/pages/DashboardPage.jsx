import {useRef, useState} from 'react';
import {dashboard} from '../dashboard/model';
import {car, fuel} from '../dashboard/sample';
import metadata from '../dashboard/metadata.json';
import Scroller from '../components/Scroller';
import useWide from '../components/useWide';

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

// Read-only sample dashboard in the Setup layout: section list -> detail below 900 px,
// sidebar + detail above. Values keep the model's units, sentinels and Unavailable text.
export default function DashboardPage({onExit}) {
    const [sample, setSample] = useState(true);
    const [section, setSection] = useState(null);
    const root = useRef(null);
    const wide = useWide(root);
    const model = dashboard(sample ? car : {}, sample ? fuel : null);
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
        return <div key={item.key} className={'st-row db-s' + (item.state || 'plain')}>
            <div className="st-txt"><span className="st-lbl">{label || item.label}</span>
                {sub ? <span className="st-tip">{sub}</span> : null}</div>
            <div className="st-ctl">{value(item, item.unit)}</div>
        </div>;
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
            <div className="st-card"><div className="st-row">
                <div className="st-txt"><span className="st-lbl">Delete tracker data</span>
                    <span className="st-tip">Device commands are not connected yet.</span></div>
                <div className="st-ctl"><button type="button" disabled>Delete</button></div>
            </div></div>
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
        return flagged.length ? <span className={'st-dot db-d' + worst(flagged)}>{flagged.length}</span> : null;
    }
    function nav() {
        return <nav className={'st-nav' + (wide ? '' : ' st-grid')} aria-label="Dashboard sections">
            {VIEWS.map(view => <button type="button" key={view.key} onClick={() => setSection(view.key)}
                className={'st-item' + (active === view ? ' on' : '')} aria-current={active === view ? 'page' : undefined}>
                <span className="st-ititle">{view.title}{badge(view.key)}</span>
                <span className="st-isum">{summary(view.key)}</span>
            </button>)}
        </nav>;
    }

    const views = {overview, engine, trips, body, lights, alerts, fuel: fuelView};
    return <section ref={root} className={'st db' + (wide ? ' st-wide' : '')} aria-label="Bridge dashboard">
        <div className="st-bar">
            <button type="button" className="st-back" aria-label="Back" onClick={back} />
            <span className="st-acts"><button type="button" className="st-chip" onClick={() => setSample(!sample)}>
                {sample ? 'Clear sample' : 'Show sample'}</button></span>
            <div className="st-head"><h1 className="st-title">{active ? active.title : 'Dashboard'}</h1>
                <div className="st-sub" data-testid="dashboard-status"><span className="db-tag">SAMPLE</span>
                    {sample ? 'Invented values · No device connection' : 'Sample cleared · No device connection'}</div></div>
        </div>
        {wide ? <div className="st-side"><Scroller label="sections">{nav()}</Scroller></div> : null}
        <div className="st-main"><Scroller label="dashboard" resetKey={active ? active.key : ''}>
            {active ? <div aria-label={active.title}><p className="st-desc">{active.description}</p>{views[active.key]()}</div> : nav()}
        </Scroller></div>
    </section>;
}
