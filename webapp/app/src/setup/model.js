import schema from './schema.json';

export {schema};
// Firmware-owned values: kept in every draft and payload, never edited.
const FIXED = ['SUPPORTED_SOURCE_PROTOCOLS', 'SUPPORTED_DESTINATION_PROTOCOLS', 'MILEAGE_AT_CMB_TRIP_RESET', 'DATETIME'];

export function copy(value) { return JSON.parse(JSON.stringify(value)); }
export function initialConfig() { return copy(schema.sample); }
export function getValue(config, path) {
    return path.split('.').reduce((value, key) => value === null || typeof value === 'undefined' ? value : value[key], config);
}
export function setValue(config, path, value) {
    const next = copy(config);
    const keys = path.split('.');
    const leaf = keys.pop();
    let parent = next;
    keys.forEach(key => { parent = parent[key]; });
    parent[leaf] = value;
    return next;
}
function matches(value, number, name) { return value === number || String(value).toUpperCase() === name; }
// Same conditions as updateConditionalSections() in the firmware page. Hidden values stay in the draft.
export function visible(config, path) {
    const source2001 = matches(config.SOURCE_PROTOCOL, 1, 'AEE2001');
    const source2004 = matches(config.SOURCE_PROTOCOL, 2, 'AEE2004');
    const dest2004 = matches(config.DESTINATION_PROTOCOL, 2, 'AEE2004');
    const dest2010 = matches(config.DESTINATION_PROTOCOL, 3, 'AEE2010');
    const clock = dest2010 || source2004;
    const rules = {
        'aee2010-display': dest2010,
        HAS_RTC: clock,
        SEND_TIME: clock,
        'parking-distances': config.PARKING_AID_TYPE === 1 && source2001,
        QUERY_AC_STATUS: source2001 && dest2004,
        SEND_AC_FAN_CHANGES_TO_DISPLAY: dest2004,
        SEND_AC_CHANGES_TO_DISPLAY: dest2004,
        EMULATE_DISPLAY_ON_SOURCE: source2001 || source2004,
        EMULATE_DISPLAY_ON_DESTINATION: false,
        GENERATE_POPUP_FOR_DOOR_STATUS: dest2010,
        MANUAL_GEAR_RATIOS: config.ENABLE_MANUAL_GEARBOX_DISPLAY === true,
        ENABLE_PARKING_AID_SOUND_FROM_SPEAKER: source2001 && config.PARKING_AID_TYPE === 1
    };
    return Object.prototype.hasOwnProperty.call(rules, path) ? rules[path] : true;
}
// NAC app section: shown when the SAVED radio type is NAC, usable only with a saved AEE2010
// destination (the firmware refuses otherwise). Returns null when hidden.
export function nacApp(saved) {
    if (!saved || saved.RADIO_TYPE !== schema.options.RADIO_TYPE.indexOf('NAC')) { return null; }
    const allowed = matches(saved.DESTINATION_PROTOCOL, 3, 'AEE2010');
    return {key: 'nac-app', title: 'NAC app', fields: [], allowed,
        description: 'Makes the NAC open this app at start-up: the bridge telecodes the NAC start-up URL (zone 0110) ' +
            'and verifies it. Uses the saved settings.',
        reason: allowed ? '' : 'Unavailable: the saved destination protocol must be AEE2010. Save it and restart the bridge first.'};
}
export function paths(config, prefix) {
    let result = [];
    Object.keys(config).forEach(key => {
        const path = prefix ? prefix + '.' + key : key;
        const value = config[key];
        if (FIXED.indexOf(path) !== -1) { return; }
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            result = result.concat(paths(value, path));
        } else { result.push(path); }
    });
    return result;
}
// Fields starting with '@' are page actions (clock sync, VIN read, backup...).
export function sections(config) {
    const known = [];
    const result = schema.sections.map(section => {
        known.push.apply(known, section.fields);
        return {key: section.key, title: section.title, description: section.description, always: section.always,
            fields: section.fields.filter(path => path.charAt(0) === '@' ||
                (typeof getValue(config, path) !== 'undefined' && visible(config, path)))};
    }).filter(section => visible(config, section.key) &&
        (section.always || section.fields.some(path => path.charAt(0) !== '@')));
    const additional = paths(config, '').filter(path => known.indexOf(path) === -1);
    if (additional.length) {
        result.splice(result.length - 1, 0, {key: 'additional', title: 'Other settings',
            description: 'Settings reported by this firmware that have no dedicated section yet.', fields: additional});
    }
    return result;
}
export function options(config, path) {
    const supported = {SOURCE_PROTOCOL: 'SUPPORTED_SOURCE_PROTOCOLS', DESTINATION_PROTOCOL: 'SUPPORTED_DESTINATION_PROTOCOLS'}[path];
    if (supported) {
        return (config[supported] || []).map(value => ({value, label: schema.protocolNames[value] || String(value)}));
    }
    // Schema option lists are index-valued: ['km', 'miles'] means 0 = km, 1 = miles.
    return schema.options[path] && schema.options[path].map((text, value) => ({value, label: text}));
}
export function label(path) {
    const key = path.split('.').pop();
    const entry = schema.labels[key] || key.replace(/_/g, ' ');
    return typeof entry === 'string' ? {label: entry, tip: ''} : {label: entry[0], tip: entry[1]};
}
export function range(path) { return schema.ranges[path] || [0, null]; }
// Row label of one array element: 'Threshold 1', 'Gear 1'...
export function itemLabel(path, index) { return (schema.itemLabels[path] || 'Threshold') + ' ' + (index + 1); }
export function vinText(bytes) {
    return bytes.map(byte => typeof byte === 'number' && byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '').join('');
}
// Human-readable value for summaries and the change review.
export function display(config, path) {
    const value = getValue(config, path);
    const choice = (options(config, path) || []).filter(item => item.value === value)[0];
    if (choice) { return choice.label; }
    if (path === 'VIN') { return vinText(value) || 'Not set'; }
    if (typeof value === 'boolean') { return value ? 'On' : 'Off'; }
    if (Array.isArray(value)) { return value.join(' / '); }
    if (value === null || value === '' || typeof value === 'undefined') { return 'Not set'; }
    if (/PASSWORD/.test(path)) { return '********'; }
    return value + (schema.units[path] ? ' ' + schema.units[path] : '');
}
export function changes(saved, draft) {
    return paths(draft, '').filter(path => JSON.stringify(getValue(saved, path)) !== JSON.stringify(getValue(draft, path)));
}
// Returns [{path, message}]; hidden settings are checked too because they are saved.
export function validate(config) {
    const errors = [];
    const add = (path, message) => errors.push({path, message});
    paths(config, '').forEach(path => {
        const value = getValue(config, path);
        const name = label(path).label;
        const limits = range(path);
        if (path === 'VIN') {
            if (!Array.isArray(value) || value.length !== 17 || !/^[A-HJ-NPR-Z0-9]{17}$/.test(vinText(value))) {
                add(path, 'VIN needs 17 letters or digits (no I, O or Q).');
            }
        } else if (value === null) { add(path, name + ' needs a value.'); }
        else if (typeof value === 'number' && (!isFinite(value) || value < limits[0] || (limits[1] !== null && value > limits[1]))) {
            add(path, name + ' must be ' + (limits[1] === null ? limits[0] + ' or more.' : 'from ' + limits[0] + ' to ' + limits[1] + '.'));
        } else if (Array.isArray(value) && value.some(item => typeof item !== 'number' || !isFinite(item) || item < 0)) {
            add(path, name + ' must contain numbers of 0 or more.');
        } else if (Array.isArray(value) && limits[1] !== null && value.some(item => item > limits[1])) {
            add(path, name + ' must contain numbers up to ' + limits[1] + '.');
        }
        const choices = options(config, path);
        if (choices && !choices.some(choice => choice.value === value)) { add(path, name + ' has an unsupported option.'); }
    });
    if (typeof config.FUEL_TANK_CAPACITY_IN_LITERS === 'number' && !(config.FUEL_TANK_CAPACITY_IN_LITERS > 0)) {
        add('FUEL_TANK_CAPACITY_IN_LITERS', 'Fuel tank capacity must be greater than zero.');
    }
    // Each higher gear covers more distance per engine turn; a lower value means a gear was taught in the wrong slot.
    const taught = Array.isArray(config.MANUAL_GEAR_RATIOS) ? config.MANUAL_GEAR_RATIOS.filter(item => item > 0) : [];
    if (taught.some((item, index) => index > 0 && item <= taught[index - 1])) {
        add('MANUAL_GEAR_RATIOS', 'Gear ratios must increase from 1st gear upwards.');
    }
    return errors;
}
export function parseDraft(text, current) {
    const incoming = JSON.parse(text);
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) { throw new Error('Expected a configuration object.'); }
    // Supported choices are firmware capabilities, not editable draft values.
    incoming.SUPPORTED_SOURCE_PROTOCOLS = copy(current.SUPPORTED_SOURCE_PROTOCOLS);
    incoming.SUPPORTED_DESTINATION_PROTOCOLS = copy(current.SUPPORTED_DESTINATION_PROTOCOLS);
    function check(value, reference, prefix) {
        Object.keys(reference).forEach(key => {
            const sample = reference[key];
            const fieldPath = prefix ? prefix + '.' + key : key;
            const original = getValue(schema.sample, fieldPath);
            const expected = typeof original === 'undefined' || key.indexOf('SUPPORTED_') === 0 ? sample : original;
            const item = value[key];
            if (typeof item === 'undefined') {
                // Firmware-owned/read-only values are retained if omitted by an export.
                if (FIXED.indexOf(key) !== -1) { value[key] = copy(sample); return; }
                throw new Error('Missing setting: ' + key);
            }
            if (Array.isArray(expected)) {
                if (!Array.isArray(item) || item.length !== expected.length || item.some(n => typeof n !== 'number')) {
                    throw new Error('Invalid array: ' + key);
                }
            } else if (expected && typeof expected === 'object') {
                if (!item || typeof item !== 'object' || Array.isArray(item)) { throw new Error('Invalid object: ' + key); }
                check(item, sample, fieldPath);
            } else if (typeof item !== typeof expected) { throw new Error('Invalid type: ' + key); }
        });
        Object.keys(value).forEach(key => {
            if (key === '__proto__' || key === 'constructor' || key === 'prototype') { throw new Error('Unsupported setting name.'); }
            const item = value[key];
            if (item && typeof item === 'object' && !Array.isArray(item) && !Object.prototype.hasOwnProperty.call(reference, key)) {
                check(item, {});
            }
        });
    }
    check(incoming, current);
    const errors = validate(incoming);
    if (errors.length) { throw new Error(errors[0].message); }
    return incoming;
}
