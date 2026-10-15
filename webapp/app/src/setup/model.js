import schema from './schema.json';

export {schema};
export function copy(value) { return JSON.parse(JSON.stringify(value)); }
export function initialConfig() { return copy(schema.sample); }
export function getValue(config, path) {
    return path.split('.').reduce((value, key) => value && value[key], config);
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
export function visible(config, path) {
    const source2001 = matches(config.SOURCE_PROTOCOL, 1, 'AEE2001');
    const source2004 = matches(config.SOURCE_PROTOCOL, 2, 'AEE2004');
    const dest2004 = matches(config.DESTINATION_PROTOCOL, 2, 'AEE2004');
    const dest2010 = matches(config.DESTINATION_PROTOCOL, 3, 'AEE2010');
    const rules = {
        'aee2010-display': dest2010,
        clock: dest2010 || source2004,
        'parking-distances': config.PARKING_AID_TYPE === 1 && source2001,
        QUERY_AC_STATUS: source2001 && dest2004,
        SEND_AC_FAN_CHANGES_TO_DISPLAY: dest2004,
        SEND_AC_CHANGES_TO_DISPLAY: dest2004,
        EMULATE_DISPLAY_ON_SOURCE: source2001,
        EMULATE_DISPLAY_ON_DESTINATION: false,
        GENERATE_POPUP_FOR_DOOR_STATUS: dest2010,
        ENABLE_PARKING_AID_SOUND_FROM_SPEAKER: source2001 && config.PARKING_AID_TYPE === 1
    };
    return Object.prototype.hasOwnProperty.call(rules, path) ? rules[path] : true;
}
function paths(config, prefix) {
    let result = [];
    Object.keys(config).forEach(key => {
        const path = prefix ? prefix + '.' + key : key;
        const value = config[key];
        if (['SUPPORTED_SOURCE_PROTOCOLS', 'SUPPORTED_DESTINATION_PROTOCOLS', 'MILEAGE_AT_CMB_TRIP_RESET', 'DATETIME'].indexOf(path) !== -1) { return; }
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            result = result.concat(paths(value, path));
        } else { result.push(path); }
    });
    return result;
}
export function sections(config) {
    const known = [];
    const result = schema.sections.map(section => {
        known.push.apply(known, section.fields);
        return {key: section.key, title: section.title, description: section.description,
            fields: section.fields.filter(path => typeof getValue(config, path) !== 'undefined' && visible(config, path))};
    }).filter(section => section.fields.length && visible(config, section.key));
    const additional = paths(config, '').filter(path => known.indexOf(path) === -1);
    if (additional.length) { result.push({key: 'additional', title: 'Other settings', fields: additional}); }
    return result;
}
export function options(config, path) {
    const supported = {SOURCE_PROTOCOL: 'SUPPORTED_SOURCE_PROTOCOLS', DESTINATION_PROTOCOL: 'SUPPORTED_DESTINATION_PROTOCOLS'}[path];
    if (supported) {
        return (config[supported] || []).map(value => ({value, label: schema.protocolNames[value] || String(value)}));
    }
    return schema.options[path];
}
export function label(path) {
    const key = path.split('.').pop();
    return schema.labels[key] || {label: key.replace(/_/g, ' '), tip: ''};
}
export function vinText(bytes) {
    return bytes.map(byte => typeof byte === 'number' && byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '').join('');
}
export function validate(config) {
    const errors = [];
    // Include conditionally hidden values: they are retained in the draft payload.
    paths(config, '').forEach(path => {
        const value = getValue(config, path);
        const name = label(path).label;
        if (path === 'VIN') {
            if (!Array.isArray(value) || value.length !== 17 || !/^[A-HJ-NPR-Z0-9]{17}$/.test(vinText(value))) {
                errors.push('VIN must contain 17 uppercase letters or digits (excluding I, O and Q).');
            }
        } else if (typeof value === 'number' && !isFinite(value)) { errors.push(name + ' must be a finite number.'); }
        else if (value === null) { errors.push(name + ' needs a value.'); }
        else if (Array.isArray(value) && value.some(item => typeof item !== 'number' || !isFinite(item) || item < 0)) {
            errors.push(name + ' must contain non-negative numbers.');
        }
        const choices = options(config, path);
        if (choices && !choices.some(choice => choice.value === value)) { errors.push(name + ' has an unsupported option.'); }
    });
    if (!(config.FUEL_TANK_CAPACITY_IN_LITERS > 0)) { errors.push('Fuel tank capacity must be greater than zero.'); }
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
                if (['SUPPORTED_SOURCE_PROTOCOLS', 'SUPPORTED_DESTINATION_PROTOCOLS', 'MILEAGE_AT_CMB_TRIP_RESET', 'DATETIME'].indexOf(key) !== -1) {
                    value[key] = copy(sample); return;
                }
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
    if (errors.length) { throw new Error(errors[0]); }
    return incoming;
}
