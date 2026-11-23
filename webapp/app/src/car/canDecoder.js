// Copied from nac-uart-manager/can_table/decoder.js by copy_to_webapp.py; change it there.
// Table-driven CAN decoder: AEE2010 frames (from the NAC app service's
// GET canframes.json) -> the bridge's carstate.json fields, by the table in
// aee2010.json (its parse direction). See README.md.
//
// Written for the bridge's web app (ES5 bundle via Babel: no Map, Set, Promise,
// Symbol or BigInt). Every field's value is kept as its 8 bytes, little endian,
// so 64-bit fields and bit members need no 64-bit arithmetic; values() gives
// them as carstate.json does: a number up to 2^53, a decimal string above.

// Named transforms of the table, parse side: the raw value -> the value to
// store, or SKIP to leave the field as it is.
export const SKIP = {};
const TRANSFORMS = {
    fanSpeed: (v) => (v === 0 ? SKIP : v - 1)
};

function number(v) {
    return typeof v === 'string' ? parseInt(v, v.indexOf('0x') === 0 ? 16 : 10) : v;
}

function range(text) {
    const parts = String(text).split('-');
    const a = parseInt(parts[0], 10);
    const b = parts.length > 1 ? parseInt(parts[1], 10) : a;
    return [Math.min(a, b), Math.max(a, b)];
}

function idKey(id) {
    let hex = id.toString(16).toUpperCase();
    while (hex.length < 3) { hex = '0' + hex; }
    return '0x' + hex;
}

// One table field -> a compiled reader/writer, or null when parse doesn't use it.
function compileField(field, message, table) {
    // json: false = not a carstate.json field (a bridge setting, the VIN): nothing to show
    if (!field.state || field.parse === false || field.json === false) { return null; }
    const parse = typeof field.parse === 'object' ? field.parse : {};
    const out = { field: field.state, bit: 0, width: 64 };
    const member = (table.members || {})[field.state];
    if (field.state.indexOf('.') >= 0) {
        if (!member || !(member.width > 0)) { throw new Error('no member layout for ' + field.state); }
        out.field = member.field;
        out.bit = member.bit;
        out.width = member.width;
    }
    if (typeof parse.const !== 'undefined') {
        // no bits read: always this value
        out.constant = number(parse.const);
    } else if (typeof field.bytes !== 'undefined') {
        const r = range(field.bytes);
        out.bytes = [];
        for (let i = r[0]; i <= r[1]; i++) { out.bytes.push(i); }
        // value bytes least significant first
        if (field.order !== 'little') { out.bytes.reverse(); }
    } else {
        out.byte = field.byte;
        const r = typeof field.bits !== 'undefined' ? range(field.bits) : [0, 7];
        out.shift = r[0];
        out.mask = (1 << (r[1] - r[0] + 1)) - 1;
    }
    // width: only the value's least significant bits (a 14-bit value in two bytes)
    if (typeof field.width === 'number') { out.valueBits = field.width; }
    out.map = parse.map || null;
    out.add = typeof parse.add !== 'undefined' ? number(parse.add) : 0;
    out.transform = field.transform ? TRANSFORMS[field.transform] : null;
    if (field.transform && !out.transform) { throw new Error('unknown transform ' + field.transform); }
    if (field.when) {
        out.when = typeof field.when === 'string' ? (message.conditions || {})[field.when] : field.when;
        if (!out.when) { throw new Error('unknown condition ' + field.when); }
    }
    return out;
}

function compileFields(list, message, table) {
    const out = [];
    for (let i = 0; list && i < list.length; i++) {
        const f = compileField(list[i], message, table);
        if (f) { out.push(f); }
    }
    return out;
}

export function compileTable(table) {
    const messages = {};
    for (const key in table.messages) {
        if (!Object.prototype.hasOwnProperty.call(table.messages, key)) { continue; }
        const m = table.messages[key];
        const c = {
            minLength: typeof m.minLength === 'number' ? m.minLength : m.length,
            staleMs: m.staleMs || 0,
            fields: compileFields(m.fields, m, table),
            mux: null
        };
        if (m.mux) {
            const r = range(m.mux.bits || '0-7');
            c.mux = { byte: m.mux.byte, shift: r[0], mask: (1 << (r[1] - r[0] + 1)) - 1,
                fields: compileFields(m.mux.fields, m, table), cases: {} };
            for (const v in m.mux.cases) {
                if (Object.prototype.hasOwnProperty.call(m.mux.cases, v)) {
                    c.mux.cases[v] = compileFields(m.mux.cases[v], m, table);
                }
            }
        }
        messages[key.toUpperCase().replace('0X', '0x')] = c;
    }
    return messages;
}

function matches(conditions, data) {
    for (let i = 0; i < conditions.length; i++) {
        if (data[conditions[i].byte] !== number(conditions[i].equals)) { return false; }
    }
    return true;
}

// The raw value of a field: a number (one byte's bits) or the value's bytes (several bytes).
function read(f, data) {
    if (typeof f.constant === 'number') { return f.constant; }
    if (f.bytes) {
        const bytes = [];
        for (let i = 0; i < f.bytes.length; i++) { bytes.push(data[f.bytes[i]] || 0); }
        return bytes;
    }
    return ((data[f.byte] || 0) >> f.shift) & f.mask;
}

function toNumber(raw) {
    if (typeof raw === 'number') { return raw; }
    let v = 0;
    for (let i = raw.length - 1; i >= 0; i--) { v = v * 256 + raw[i]; }
    return v;
}

// Writes value (a number, or bytes least significant first) into bits
// [bit, bit + width) of the field's 8 bytes.
function store(bytes, bit, width, value) {
    const src = typeof value === 'number' ? null : value;
    let n = typeof value === 'number' ? value : 0;
    for (let i = 0; i < width && bit + i < 64; i++) {
        let b;
        if (src) {
            b = ((src[i >> 3] || 0) >> (i & 7)) & 1;
        } else {
            b = n % 2;
            n = Math.floor(n / 2);
        }
        const at = bit + i;
        if (b) { bytes[at >> 3] |= 1 << (at & 7); } else { bytes[at >> 3] &= ~(1 << (at & 7)) & 0xFF; }
    }
}

// 8 bytes, little endian -> a number up to 2^53, else a decimal string (as carstate.json).
export function bytesToJson(bytes) {
    let hi = 0;
    let lo = 0;
    for (let i = 7; i >= 4; i--) { hi = hi * 256 + bytes[i]; }
    for (let i = 3; i >= 0; i--) { lo = lo * 256 + bytes[i]; }
    if (hi < 0x200000 || (hi === 0x200000 && lo === 0)) { return hi * 4294967296 + lo; }
    // base 10^7 digits, least significant first
    const digits = [0];
    for (let i = 7; i >= 0; i--) {
        let carry = bytes[i];
        for (let d = 0; d < digits.length; d++) {
            const v = digits[d] * 256 + carry;
            digits[d] = v % 10000000;
            carry = Math.floor(v / 10000000);
        }
        while (carry) { digits.push(carry % 10000000); carry = Math.floor(carry / 10000000); }
    }
    let text = String(digits[digits.length - 1]);
    for (let d = digits.length - 2; d >= 0; d--) { text += String(10000000 + digits[d]).slice(1); }
    return text;
}

export function createCanDecoder(table) {
    const messages = compileTable(table);
    const fields = {};     // name -> 8 bytes
    const writer = {};     // name -> the message key that last wrote it
    const lastMs = {};     // message key -> time of its last frame
    let frames = 0;

    function apply(key, list, data) {
        for (let i = 0; i < list.length; i++) {
            const f = list[i];
            if (f.when && !matches(f.when, data)) { continue; }
            let value = read(f, data);
            if (f.map) {
                const raw = String(toNumber(value));
                value = Object.prototype.hasOwnProperty.call(f.map, raw) ? f.map[raw] : f.map['default'];
                if (value === 'skip' || typeof value === 'undefined') { continue; }
                value = number(value);
            }
            if (f.transform) {
                value = f.transform(toNumber(value));
                if (value === SKIP) { continue; }
            }
            if (f.add) { value = toNumber(value) + f.add; }
            if (!fields[f.field]) { fields[f.field] = [0, 0, 0, 0, 0, 0, 0, 0]; }
            if (f.width === 64) {
                // a whole field: the value replaces it
                fields[f.field] = [0, 0, 0, 0, 0, 0, 0, 0];
            }
            store(fields[f.field], f.bit, f.valueBits ? Math.min(f.width, f.valueBits) : f.width, value);
            writer[f.field] = key;
        }
    }

    return {
        // A CAN frame: id a number, data an array of bytes. now_ms: any monotonic clock.
        feed(id, data, nowMs) {
            const key = idKey(id);
            const m = messages[key];
            if (!m || data.length < m.minLength) { return false; }
            frames++;
            lastMs[key] = nowMs || 0;
            apply(key, m.fields, data);
            if (m.mux) {
                const sel = ((data[m.mux.byte] || 0) >> m.mux.shift) & m.mux.mask;
                apply(key, m.mux.fields, data);
                if (m.mux.cases[String(sel)]) { apply(key, m.mux.cases[String(sel)], data); }
            }
            return true;
        },
        // A frame as hex: '0F6', '8A3C...'.
        feedHex(idHex, dataHex, nowMs) {
            const data = [];
            for (let i = 0; i + 1 < dataHex.length; i += 2) { data.push(parseInt(dataHex.substr(i, 2), 16)); }
            return this.feed(parseInt(idHex, 16), data, nowMs);
        },
        // The carstate.json data object: the fields a frame has given a value. A field
        // from a message with staleMs (sent periodically) is left out once it is older.
        values(nowMs) {
            const out = {};
            for (const name in fields) {
                if (!Object.prototype.hasOwnProperty.call(fields, name)) { continue; }
                const key = writer[name];
                const stale = messages[key].staleMs;
                if (stale && typeof nowMs === 'number' && nowMs - lastMs[key] >= stale) { continue; }
                out[name] = bytesToJson(fields[name]);
            }
            return out;
        },
        frames() { return frames; }
    };
}
