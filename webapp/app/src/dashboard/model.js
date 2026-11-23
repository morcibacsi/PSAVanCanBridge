import metadata from './metadata.json';

// Decimal long division keeps all 64 bits without BigInt or unsafe Number casts.
// Reject unsafe numeric inputs rather than silently rounding their low bits.
export function bits(raw, count = 64) {
    if (typeof raw === 'number' && (!isFinite(raw) || raw < 0 || Math.floor(raw) !== raw || raw > 9007199254740991)) { return null; }
    if (typeof raw !== 'number' && typeof raw !== 'string') { return null; }
    let decimal = String(raw);
    if (!/^\d{1,20}$/.test(decimal)) { return null; }
    const result = [];
    for (let bit = 0; bit < count; bit += 1) {
        let carry = 0;
        let quotient = '';
        for (let digit = 0; digit < decimal.length; digit += 1) {
            const value = carry * 10 + Number(decimal.charAt(digit));
            quotient += String(Math.floor(value / 2));
            carry = value % 2;
        }
        result.push(carry);
        decimal = quotient.replace(/^0+/, '') || '0';
    }
    return decimal === '0' ? result : null;
}

export function decode(raw, fields) {
    const binary = bits(raw);
    if (!binary) { return null; }
    const result = {};
    let offset = 0;
    fields.forEach(field => {
        let value = 0;
        // A name is a 1-bit field, [name, width] a wider one and a number skips unused bits.
        const width = typeof field === 'number' ? field : typeof field === 'string' ? 1 : field[1];
        for (let bit = 0; bit < width; bit += 1) { value += binary[offset + bit] * Math.pow(2, bit); }
        if (typeof field !== 'number') { result[typeof field === 'string' ? field : field[0]] = value; }
        offset += width;
    });
    return result;
}

function numeric(value, invalid) {
    return typeof value === 'number' && isFinite(value) && value >= 0 && value !== invalid;
}
export function reading(value, invalid, scale = 1, offset = 0, places = 0) {
    return numeric(value, invalid) ? (value * scale + offset).toFixed(places) : 'Unavailable';
}
function flag(value, yes = 'On', no = 'Off') {
    return value === 1 || value === true ? yes : value === 0 || value === false ? no : 'Unavailable';
}
function card(key, label, value, unit = '', state = '') { return {key, label, value, unit, state}; }
function metric(data, key, label, unit, invalid = 65535, scale = 1, offset = 0, places = 0) {
    return card(key, label, reading(data[key], invalid, scale, offset, places), unit);
}
function percent(data, key, label) {
    return card(key, label, numeric(data[key]) && data[key] <= 100 ? String(data[key]) : 'Unavailable', '%');
}
function temperature(data, key, label, normal, hot) {
    const value = data.Ignition === 1 || data.Ignition === true ? reading(data[key], 255, 1, -40) : 'Unavailable';
    const number = Number(value);
    const bands = key === 'EngineOilTemperature' ? [[3, 'Ice'], [39, 'Cold'], [54, 'Cool'], [64, 'Warming'], [79, 'Warm']] :
        [[3, 'Ice'], [49, 'Cold'], [64, 'Cool'], [74, 'Warming'], [84, 'Warm']];
    bands.push([normal, 'Normal'], [hot, 'Hot'], [Infinity, 'Critical']);
    const band = bands.filter(item => number <= item[0])[0];
    const state = value === 'Unavailable' ? '' : number > hot ? 'critical' : number > normal ? 'warning' : number < 65 ? 'cold' : 'normal';
    return card(key, label, value, value === 'Unavailable' ? '' : '°C · ' + band[1], state);
}
function gearbox(data) {
    if (!(data.Ignition === 1 || data.Ignition === true)) { return 'Unavailable'; }
    if (data.GearBoxSelection === 1) {
        // Engaged gear when the BSI reports it; AEE2010 adds 7-9.
        const engaged = {1: 'R', 4: '6', 5: '5', 6: '4', 7: '3', 8: '2', 9: '1', 12: '7', 13: '8', 14: '9'}[data.GearPositionCmb];
        return engaged ? 'Manual ' + engaged : 'Manual';
    }
    if (data.GearBoxSelection === 2) { return 'Automated manual'; }
    if (data.GearBoxSelection !== 0) { return 'Unavailable'; }
    // AEE2010 "no gear to display", e.g. the gear calculated for a manual gearbox while none is engaged.
    if (data.GearPositionCmb === 11) { return '-'; }
    const position = {0: 'P', 1: 'R', 2: 'N', 3: 'D', 4: '6', 5: '5', 6: '4', 7: '3', 8: '2', 9: '1'}[data.GearPositionCmb];
    if (!position) { return 'Unavailable'; }
    const mode = data.GearBoxMode;
    const gear = data.GearPositionInDriving;
    // Manual (sequential) mode reads like the cluster: M1, M2... for gears, P/R/N/D as they are
    // (also the gear calculated for a manual gearbox)
    const manual = (mode === 4 || mode === 5) && /^\d$/.test(position) ? 'M' : '';
    return manual + position +
        // Programmes as on PSA clusters: S for sport, * for snow (the NAC font has no snowflake;
        // the Drive gear box draws one instead)
        (gear >= 1 && gear <= 6 ? String(gear) : '') + (mode === 2 || mode === 5 ? ' S' : mode === 6 ? ' *' : '');
}

export function parking(raw) {
    const binary = bits(raw);
    if (!binary) { return null; }
    const read = (offset, width) => {
        let value = 0;
        for (let i = 0; i < width; i += 1) { value += binary[offset + i] * Math.pow(2, i); }
        return value;
    };
    const active = read(49, 1) === 1;
    const directions = [['fl', 24, 'Front left', 3], ['fc', 19, 'Front centre', 4], ['fr', 27, 'Front right', 3],
        ['rl', 13, 'Rear left', 3], ['rc', 10, 'Rear centre', 4], ['rr', 16, 'Rear right', 3]];
    return directions.map(([key, offset, label, maximum]) => {
        const zone = read(offset, 3);
        const levels = maximum === 4 ? [4, 3, 3, 2, 2, 1, 1, 0] : [3, 2, 2, 1, 0, 0, 0, 0];
        return card('parking-' + key, 'Parking: ' + label, active ? levels[zone] + ' / ' + maximum : 'Inactive',
            active ? 'proximity bars' : '', active && zone < 3 ? 'warning' : '');
    });
}

export function lights(data) {
    const sources = {signal: decode(data.CarSignalLights, metadata.SIGNAL_FIELDS), indicator: decode(data.CarIndicatorLights, metadata.INDICATOR_FIELDS)};
    const result = [];
    [metadata.SIGNAL_DISPLAY, metadata.WARNING_DISPLAY].forEach((definitions, group) => {
        Object.keys(definitions).forEach(key => {
            // Signal lamps: [label, colour, flashes]; warning lamps: [label, colour, source, flash bit].
            const definition = definitions[key];
            const source = sources[group === 0 ? 'signal' : definition[2]];
            const active = source && (key === 'hazard' ? source.left_turn_indicator && source.right_turn_indicator : source[key]);
            const flashing = source && (group === 0 ? definition[2] : source[definition[3]]);
            result.push(card('light-' + key, definition[0], source ? active ? flashing ? 'On (flashing)' : 'On' : 'Off' : 'Unavailable',
                '', active ? definition[1] === 'red' ? 'critical' : definition[1] === 'amber' ? 'warning' : 'normal' : ''));
        });
    });
    return result;
}

export function alerts(data) {
    const sources = [1, 2, 3].map(number => decode(data['AlertHistory' + number], metadata['ALERT' + number + '_FIELDS']));
    const result = [];
    sources.forEach((source, index) => {
        if (!source) { result.push(card('alerts-unknown-' + index, 'Alert history ' + (index + 1), 'Unavailable')); return; }
        Object.keys(metadata.ALERT_DISPLAY).forEach(key => {
            const definition = metadata.ALERT_DISPLAY[key]; // [label, severity]
            if (source[key]) { result.push(card(key, definition[0], definition[1] === 'critical' ? 'Critical' : 'Warning', '', definition[1])); }
        });
    });
    return result.length ? result : [card('no-alerts', 'Alert history', 'No active alerts', '', 'normal')];
}

function trackerCards(tracker) {
    const checkpoint = tracker && tracker.checkpoint;
    const valid = item => item && numeric(item.odometer) && numeric(item.fuelPercent) && item.fuelPercent <= 100;
    const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) ? value.slice(0, 16).replace('T', ' ') : 'Unavailable';
    const candidates = tracker && Array.isArray(tracker.refills) ? tracker.refills.filter(item => item && numeric(item.odometer) &&
        numeric(item.beforePercent) && item.beforePercent <= 100 && numeric(item.afterPercent) && item.afterPercent <= 100) : [];
    const refill = candidates[candidates.length - 1];
    return [
        card('checkpoint-fuel', 'Checkpoint fuel', valid(checkpoint) ? String(checkpoint.fuelPercent) : 'Unavailable', '%'),
        card('checkpoint-odo', 'Checkpoint odometer', valid(checkpoint) ? reading(checkpoint.odometer, null, 0.1, 0, 1) : 'Unavailable', 'km'),
        card('checkpoint-time', 'Checkpoint time', valid(checkpoint) ? timestamp(checkpoint.timestamp) : 'Unavailable'),
        card('refill-change', 'Last refill', refill ? refill.beforePercent + '% to ' + refill.afterPercent + '%' : 'Unavailable'),
        card('refill-increase', 'Refill increase', refill ? String(refill.afterPercent - refill.beforePercent) : 'Unavailable', '%'),
        card('refill-odo', 'Refill odometer', refill ? reading(refill.odometer, null, 0.1, 0, 1) : 'Unavailable', 'km'),
        card('refill-time', 'Refill time', refill ? timestamp(refill.timestamp) : 'Unavailable')
    ];
}

// ETAT_FONCT_LVV_RVV, the same 3-bit status in VAN 4FC, AEE2004 1A8 and AEE2010 228 (PSA-RE):
// [text, state]. 2 is the function acting on the speed: on the car, cruise control reports it while holding
// the set speed, so only the speed limiter (function 2) reads it as Limiting. 3/4 are over the set speed
// without/with the pedal.
const CRUISE = [['Standby', ''], ['Active', 'normal'], ['Active', 'normal'], ['Over set speed', 'warning'],
    ['Over set speed (pedal)', 'warning'], ['Reserved (5)', ''], ['Not available', ''], ['Fault', 'critical']];
function cruise(value, selected) {
    const status = numeric(value) ? CRUISE[value] : null;
    return card('cruise-status', 'Cruise control', value === 2 && selected === 2 ? 'Limiting' : status ? status[0] : 'Unavailable',
        '', status ? status[1] : '');
}

// The carstate.json fields a card shows, when they aren't its key (metric, percent and
// temperature cards are keyed by their field).
function sourcesOf(item) {
    if (item.key === 'maintenance') { return ['MaintenanceKilometers', 'MaintenanceSignKm']; }
    if (metadata.DOOR_FIELDS.indexOf(item.key) >= 0) { return ['DoorStatus']; }
    return [item.key];
}

// old: {Field: true} for fields that are the bridge's last values, not current ones (the NAC's
// own car data while the bridge is offline, car/nacCarState.js); their cards get old: true.
export function dashboard(data = {}, tracker = null, old = null) {
    const drive = [
        metric(data, 'Speed', 'Speed', 'km/h', 65535, 0.01), card('gearbox', 'Gear', gearbox(data)),
        metric(data, 'Rpm', 'Engine speed', 'rpm', 65535, 0.125),
        metric(data, 'InstantConsumption', 'Instant consumption', 'l/100 km', 65535, 0.1, 0, 1),
        metric(data, 'ConsumptionForCMB', 'Fuel used', 'mm³', 0, 80),
        cruise(data.CruiseControlStatusOfSelectedFunction, data.CruiseControlSelectedFunction),
        card('cruise-function', 'Function', {0: 'Off', 1: 'Cruise control', 2: 'Speed limiter', 3: 'ACC'}[data.CruiseControlSelectedFunction] || 'Unavailable'),
        metric(data, 'CruiseControlSpeed', 'Set speed', 'km/h', 65535, 0.01),
        percent(data, 'FuelLevel', 'Fuel'),
        temperature(data, 'CoolantTemperature', 'Coolant', 104, 112),
        temperature(data, 'EngineOilTemperature', 'Oil temp', 120, 129), percent(data, 'EngineOilLevel', 'Oil level'),
        metric(data, 'ExternalTemperature', 'Outside', '°C', 255, 0.5, -40),
        metric(data, 'Odometer', 'Odometer', 'km', 16777215, 0.1, 0, 1),
        card('maintenance', 'Service due in', numeric(data.MaintenanceKilometers, data.SOURCE_PROTOCOL === 1 ? 32766 : 65535) &&
            numeric(data.MaintenanceSignKm) && data.MaintenanceSignKm <= 1 ?
            (data.MaintenanceSignKm === 1 ? '-' : '') + reading(data.MaintenanceKilometers, data.SOURCE_PROTOCOL === 1 ? 32766 : 65535, 20) : 'Unavailable', 'km')
    ];
    const trips = [metric(data, 'RemainingRange', 'Remaining range', 'km'), metric(data, 'TotalRange', 'Total range', 'km')];
    [1, 2].forEach(number => {
        trips.push(metric(data, 'Trip' + number + 'Speed', 'Trip ' + number + ': average speed', 'km/h'));
        trips.push(metric(data, 'Trip' + number + 'Distance', 'Trip ' + number + ': distance', 'km'));
        trips.push(metric(data, 'Trip' + number + 'Consumption', 'Trip ' + number + ': consumption', 'l/100 km', 65535, 0.1, 0, 1));
    });
    const doors = bits(data.DoorStatus, 8) ? decode(data.DoorStatus, metadata.DOOR_FIELDS) : null;
    const doorLabels = ['Fuel flap', 'Rear window', 'Bonnet', 'Boot', 'Rear right door', 'Rear left door', 'Front right door', 'Front left door'];
    const car = metadata.DOOR_FIELDS.map((field, index) => card(field, doorLabels[index], doors ? flag(doors[field], 'Open', 'Closed') : 'Unavailable', '', doors && doors[field] ? 'warning' : ''));
    car.push.apply(car, parking(data.ParkingAidStatus) || ['Front left', 'Front centre', 'Front right', 'Rear left', 'Rear centre', 'Rear right'].map((name, index) => card('parking-' + index, 'Parking: ' + name, 'Unavailable')));
    car.push.apply(car, lights(data));
    const alertCards = alerts(data);
    if (old) {
        drive.concat(trips, car).forEach(item => {
            if (item.value !== 'Unavailable' && sourcesOf(item).some(field => old[field])) { item.old = true; }
        });
        if (old.AlertHistory1 || old.AlertHistory2 || old.AlertHistory3) { alertCards.forEach(item => { item.old = true; }); }
    }
    return {
        sections: [
            {key: 'drive', title: 'Drive', cards: drive}, {key: 'trips', title: 'Trips', cards: trips},
            {key: 'car', title: 'Car', cards: car}, {key: 'alerts', title: 'Alerts', cards: alertCards},
            {key: 'fuel', title: 'Fuel tracker', cards: trackerCards(tracker)}
        ]
    };
}
