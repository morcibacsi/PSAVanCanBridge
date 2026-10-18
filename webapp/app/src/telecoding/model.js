export const MAX_FILE_BYTES = 2097152;
const MAX_ZONE_BYTES = 4096;
function object(value) { return value && typeof value === 'object' && !Array.isArray(value); }
function integer(value) { return typeof value === 'number' && isFinite(value) && Math.floor(value) === value; }
function requireValue(condition, message) { if (!condition) { throw new Error(message); } }
export function hex(bytes) {
    return bytes.map(value => ('0' + value.toString(16)).slice(-2)).join('').toUpperCase();
}
export function bytes(text) {
    const clean = text.replace(/\s/g, '').toUpperCase();
    requireValue(clean.length > 0 && clean.length <= MAX_ZONE_BYTES * 2 && clean.length % 2 === 0 && /^[0-9A-F]+$/.test(clean),
        'Enter complete hexadecimal byte pairs (up to 4096 bytes).');
    const result = [];
    for (let index = 0; index < clean.length; index += 2) { result.push(parseInt(clean.substr(index, 2), 16)); }
    return result;
}
function mask(text) {
    requireValue(typeof text === 'string' && /^[01]{1,24}$/.test(text) && /1/.test(text), 'Masks need 1 to 24 binary digits and a set bit.');
    return parseInt(text, 2);
}
function fields(zone) {
    if (zone.form_type && zone.form_type !== 'multi') { return [zone]; }
    if (Array.isArray(zone.params)) { return zone.params; }
    return Object.keys(zone).map(key => zone[key]).filter(item => object(item) && item.form_type);
}
export function parseDefinition(text) {
    requireValue(typeof text === 'string' && text.length <= MAX_FILE_BYTES, 'Definition exceeds 2 MiB.');
    const definition = JSON.parse(text.replace(/^\uFEFF/, ''));
    requireValue(object(definition), 'Expected an ECU definition object.');
    const inspect = (value, depth) => {
        requireValue(depth < 24, 'Definition nesting is too deep.');
        if (!value || typeof value !== 'object') { return; }
        Object.keys(value).forEach(key => {
            requireValue(['__proto__', 'prototype', 'constructor'].indexOf(key) === -1, 'Unsupported property name.');
            inspect(value[key], depth + 1);
        });
    };
    inspect(definition, 0);
    requireValue(typeof definition.name === 'string' && definition.name.length > 0 && definition.name.length <= 200, 'ECU name is required (up to 200 characters).');
    requireValue(['uds', 'kwp_hab'].indexOf(definition.protocol) !== -1, 'Supported protocols are uds and kwp_hab.');
    const identifier = value => typeof value === 'string' && /^(?:0x)?[0-9a-f]{1,8}$/i.test(value);
    requireValue(identifier(definition.tx_id) && identifier(definition.rx_id), 'TX/RX IDs must be hexadecimal strings.');
    requireValue(object(definition.zones), 'An ECU zones object is required.');
    const ids = Object.keys(definition.zones);
    requireValue(ids.length > 0 && ids.length <= 128, 'A definition must contain 1 to 128 zones.');
    let fieldCount = 0;
    const zones = ids.map(id => {
        requireValue(new RegExp(definition.protocol === 'uds' ? '^[0-9a-f]{4}$' : '^[0-9a-f]{2}$', 'i').test(id), 'Zone IDs must match the protocol (UDS: 4 hex digits; KWP: 2).');
        const source = definition.zones[id];
        requireValue(object(source), 'Invalid zone ' + id + '.');
        let controls = [];
        function collect(items) {
            items.forEach(item => {
                requireValue(object(item), 'Invalid field in zone ' + id + '.');
                if (item.form_type === 'multi') {
                    requireValue(Array.isArray(item.params), 'A multi field needs a params array.');
                    collect(item.params); return;
                }
                if (item.form_type) { controls.push(item); }
            });
        }
        collect(fields(source));
        fieldCount += controls.length;
        requireValue(fieldCount <= 2048, 'Definition has more than 2048 fields.');
        let length = 1;
        controls = controls.map((field, index) => {
            requireValue(integer(field.byte) && field.byte >= 0 && field.byte < MAX_ZONE_BYTES, 'Invalid byte offset in zone ' + id + '.');
            const masked = typeof field.mask !== 'undefined';
            const bitmask = masked ? mask(field.mask) : 255;
            const width = masked ? Math.ceil(field.mask.length / 8) : 1;
            const range = typeof field.byte_range === 'undefined' ? width : field.byte_range;
            requireValue(integer(range) && range > 0 && field.byte + range <= MAX_ZONE_BYTES, 'Invalid byte range in zone ' + id + '.');
            length = Math.max(length, field.byte + range);
            let lengths = null;
            if (typeof field.zoneLength !== 'undefined') {
                lengths = Array.isArray(field.zoneLength) ? field.zoneLength : [field.zoneLength];
                requireValue(lengths.length > 0 && lengths.every(n => integer(n) && n > 0 && n <= MAX_ZONE_BYTES), 'Invalid zoneLength.');
                length = Math.max.apply(null, [length].concat(lengths));
            }
            const type = field.form_type;
            const supported = ['checkbox', 'combobox', 'string'].indexOf(type) !== -1;
            requireValue((type !== 'checkbox' && type !== 'combobox') || masked, 'Checkboxes and comboboxes need a mask.');
            const choices = type === 'combobox' ? field.params || (definition.enums && definition.enums[field.params_ref]) : [];
            requireValue(type !== 'combobox' || Array.isArray(choices) && choices.length > 0 && choices.length <= 256, 'Combobox options are required (up to 256).');
            let shift = 0;
            while (((bitmask >> shift) & 1) === 0) { shift += 1; }
            const limit = bitmask >> shift;
            requireValue(!field.signed || masked && (limit & (limit + 1)) === 0, 'Signed fields need a contiguous mask.');
            const scale = typeof field.scale === 'undefined' ? 1 : field.scale;
            const offset = typeof field.offset === 'undefined' ? 0 : field.offset;
            const decimals = typeof field.decimals === 'undefined' ? 0 : field.decimals;
            requireValue(typeof scale === 'number' && isFinite(scale) && scale !== 0 && typeof offset === 'number' && isFinite(offset) &&
                integer(decimals) && decimals >= 0 && decimals <= 8, 'Invalid numeric conversion.');
            const padding = typeof field.padding_byte === 'undefined' ? '00' : field.padding_byte;
            requireValue(typeof padding === 'string' && /^[0-9a-f]{2}$/i.test(padding), 'Invalid ASCII padding.');
            return {key: String(index), name: typeof field.name === 'string' ? field.name.slice(0, 512) : 'Field ' + (index + 1),
                type, supported, byte: field.byte, range, remaining: typeof field.byte_range === 'undefined' && field.type === 'string_ascii',
                ascii: field.type === 'string_ascii', mask: bitmask, masked, width, shift, limit, signed: field.signed === true,
                scale, offset, decimals, min: field.min, max: field.max, padding: parseInt(padding, 16), activeHigh: field.available_logic === 'active_high', lengths,
                choices: choices.map(option => {
                    requireValue(object(option) && typeof option.name === 'string', 'Invalid combobox option.');
                    const binary = typeof option.mask === 'string' && /^[01]{1,24}$/.test(option.mask);
                    requireValue(binary || typeof option.value === 'string' && /^[0-9a-f]{1,6}$/i.test(option.value), 'Invalid option value.');
                    const value = parseInt(binary ? option.mask : option.value, binary ? 2 : 16);
                    requireValue(value <= Math.pow(256, width) - 1 && (value & bitmask) === value, 'Option exceeds its mask.');
                    return {label: option.name.slice(0, 200), value};
                })};
        });
        const tabId = typeof source.tab === 'undefined' ? '' : String(source.tab);
        const tabs = object(definition.tabs) ? definition.tabs : {};
        if (id.toUpperCase() === 'F190') { length = Math.max(length, 17); }
        return {id: id.toUpperCase(), name: typeof source.name === 'string' ? source.name.slice(0, 200) : id,
            tab: typeof tabs[tabId] === 'string' ? tabs[tabId] : tabId || 'Other', controls, length};
    });
    let keys = [];
    if (typeof definition.keys === 'string') { keys = [{label: 'Key 1', value: definition.keys}]; }
    else if (Array.isArray(definition.keys)) { keys = definition.keys.map((value, i) => ({label: 'Key ' + (i + 1), value})); }
    else if (object(definition.keys)) { keys = Object.keys(definition.keys).map(label => ({label, value: definition.keys[label]})); }
    requireValue(keys.length <= 128 && keys.every(item => typeof item.value === 'string' && item.value.length <= 256), 'Invalid ECU key list.');
    return {name: definition.name, protocol: definition.protocol, tx: definition.tx_id, rx: definition.rx_id, zones, keys,
        external: !!definition.include_zone_object};
}
export function initialZones(definition) {
    return definition.zones.map(zone => {
        const baseline = [];
        for (let index = 0; index < zone.length; index += 1) { baseline.push(0); }
        return {baseline, draft: baseline.slice()};
    });
}
export function visibleFields(zone, draft) {
    return zone.controls.filter(field => (!field.lengths || field.lengths.indexOf(draft.length) !== -1) &&
        field.byte + (field.remaining ? 1 : field.range) <= draft.length);
}
function word(field, draft) {
    let value = 0;
    for (let index = 0; index < field.width; index += 1) { value = value * 256 + draft[field.byte + index]; }
    return value;
}
export function fieldValue(field, draft) {
    const value = word(field, draft) & field.mask;
    if (field.type === 'checkbox') { return field.activeHigh ? value !== 0 : value === 0; }
    if (field.type === 'combobox') { return value; }
    if (field.masked && !field.ascii) {
        let code = value >> field.shift;
        if (field.signed && code > field.limit / 2) { code -= field.limit + 1; }
        return (code * field.scale + field.offset).toFixed(field.decimals);
    }
    const part = draft.slice(field.byte, field.remaining ? draft.length : field.byte + field.range);
    if (field.ascii) { while (part.length && (part[part.length - 1] === 0 || part[part.length - 1] === field.padding)) { part.pop(); } }
    return field.ascii ? part.map(value => value >= 32 && value <= 126 ? String.fromCharCode(value) : '.').join('') : hex(part);
}
export function editField(field, draft, value) {
    const result = draft.slice();
    function write(value) {
        let combined = (word(field, draft) & (Math.pow(256, field.width) - 1 - field.mask)) | (value & field.mask);
        for (let index = field.width - 1; index >= 0; index -= 1) {
            result[field.byte + index] = combined % 256; combined = Math.floor(combined / 256);
        }
    }
    if (field.type === 'checkbox') {
        const set = field.activeHigh ? value : !value;
        write(set ? field.mask : 0);
    } else if (field.type === 'combobox') {
        requireValue(field.choices.some(option => option.value === value), 'Unsupported option.');
        write(value);
    } else if (field.masked && !field.ascii) {
        const number = Number(value);
        const code = Math.round((number - field.offset) / field.scale);
        const low = field.signed ? -(field.limit + 1) / 2 : 0;
        const high = field.signed ? (field.limit - 1) / 2 : field.limit;
        requireValue(/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(value).trim()) && isFinite(number) &&
            Math.abs((number - field.offset) / field.scale - code) < 0.000001 && code >= low && code <= high &&
            (typeof field.min !== 'number' || number >= field.min) && (typeof field.max !== 'number' || number <= field.max), 'Numeric value is outside its field range.');
        write((code < 0 ? code + field.limit + 1 : code) * Math.pow(2, field.shift));
    } else {
        const range = field.remaining ? draft.length - field.byte : field.range;
        let replacement;
        if (field.ascii) {
            requireValue(typeof value === 'string' && value.length <= range && /^[\x20-\x7E]*$/.test(value), 'Use printable ASCII within the byte range.');
            replacement = value.split('').map(char => char.charCodeAt(0));
        } else {
            replacement = bytes(value);
            requireValue(replacement.length === range, 'Hex field must contain exactly ' + range + ' bytes.');
        }
        for (let index = 0; index < range; index += 1) { result[field.byte + index] = index < replacement.length ? replacement[index] : field.ascii ? field.padding : 0; }
    }
    return result;
}
// Readable zone title: "Telecoding_Fct_AAS" -> "AAS", "Calibration_Fct_PUSH_LUM" -> "PUSH LUM".
export function zoneTitle(zone) {
    return zone.name.replace(/^(?:Telecoding|Calibration)_(?:Fct_)?/, '').replace(/_/g, ' ') || zone.id;
}
// Stepper for masked numbers: the next value one raw step up or down, or null at the field's limits.
export function stepValue(field, draft, direction) {
    const code = Math.round((Number(fieldValue(field, draft)) - field.offset) / field.scale) + direction;
    const value = (code * field.scale + field.offset).toFixed(field.decimals);
    try { editField(field, draft, value); return value; } catch (error) { return null; }
}
