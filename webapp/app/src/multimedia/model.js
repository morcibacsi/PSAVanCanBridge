// Two readers with one result shape. On the NAC the explicit read-only Media and Radio getters
// (see _webportal-nac-reference) are used; elsewhere the bridge's GET multimedia, captured
// from the head unit on the destination CAN bus. Nothing read here leaves the device.
// Media.Audio.configure changes audio routing and is deliberately absent.
export const MEDIA_STATES = {1: 'Stopped', 2: 'Playing', 3: 'Paused', 4: 'Seeking forward', 5: 'Seeking back'};
export const MEDIA_TYPES = ['USB 1', 'iPod 1', 'External CD', 'Bluetooth streaming', 'AUX input', 'USB 2', 'iPod 2',
    'External DVD (USB)', 'Phone (MirrorLink)', 'Phone (DIPO)', 'Ringtone', 'Tuner FM/AM/DAB', 'Phone (Bluetooth)',
    'Web browser media', 'Web radio', 'USB video', 'Jukebox', 'Media app (MirrorLink)', 'Media app (DIPO)',
    'MirrorLink temporary', 'FM traffic announcement', 'DAB news', 'Voice recognition', 'Text reader',
    'Text reader (MirrorLink)', 'Text reader (DIPO)', 'Voice recognition (Bluetooth)', 'Voice recognition (MirrorLink)',
    'Voice recognition (DIPO)', 'Web browser voice recognition'];
// Media types that mean the tuner is the active source.
const TUNER = [11, 20, 21];

const READINGS = [
    ['media', 'state', 'Media', 'GetMediaState', 'Player state', 'state'],
    ['media', 'type', 'Media', 'GetTypeName', 'Source', 'type'],
    ['media', 'track', 'Media', 'GetTrackName', 'Track', 'text'],
    ['media', 'artist', 'Media', 'GetArtistName', 'Artist', 'text'],
    ['media', 'album', 'Media', 'GetAlbumName', 'Album', 'text'],
    ['media', 'folder', 'Media', 'GetFolderName', 'Folder', 'text'],
    ['media', 'number', 'Media', 'GetCurrentTrack', 'Track number', 'count'],
    ['media', 'total', 'Media', 'GetTotalTracks', 'Total tracks', 'count'],
    ['radio', 'band', 'Radio', 'GetBand', 'Band', 'text'],
    ['radio', 'frequency', 'Radio', 'GetFrequency', 'Frequency', 'frequency'],
    ['radio', 'preset', 'Radio', 'GetPreset', 'Preset', 'preset'],
    ['radio', 'name', 'Radio', 'PSName', 'Station name', 'text'],
    ['radio', 'text', 'Radio', 'Text', 'Radio text', 'text'],
    ['radio', 'rds', 'Radio', 'RDS', 'RDS', 'flag'],
    ['radio', 'ta', 'Radio', 'TA', 'Traffic announcements', 'flag'],
    ['radio', 'pty', 'Radio', 'PTY', 'Programme type', 'pty']
];

const integer = value => typeof value === 'number' && isFinite(value) && Math.floor(value) === value;
// Frequencies arrive in kHz; DAB-style bands report a channel index instead.
export function frequency(value, band) {
    if (!(typeof value === 'number' && isFinite(value) && value >= 0)) { return null; }
    if (/^FM/i.test(band || '') || !band && value >= 65000) {
        return (value / 1000).toFixed(value % 100 ? 2 : 1) + ' MHz';
    }
    if (/^(MW|LW|AM)/i.test(band || '') || !band) { return value + ' kHz'; }
    return /DA?B|DMB/i.test(band) ? 'Channel ' + value : String(value);
}
function format(kind, value, band) {
    if (kind === 'text') {
        if (typeof value !== 'string') { return null; }
        const text = value.replace(/^\s+|\s+$/g, '');
        return text ? text.slice(0, 255) : '';
    }
    if (kind === 'state') { return MEDIA_STATES[value] || null; }
    if (kind === 'type') { return integer(value) && MEDIA_TYPES[value] || null; }
    if (kind === 'count') { return integer(value) && value >= 0 && value < 10000 ? String(value) : null; }
    if (kind === 'frequency') { return frequency(value, band); }
    if (kind === 'preset') { return integer(value) && value >= 0 && value <= 6 ? value ? String(value) : 'None' : null; }
    if (kind === 'flag') { return value === true || value === 1 ? 'Yes' : value === false || value === 0 ? 'No' : null; }
    // The reference describes PTY as a code 0-31 but types it as boolean; accept both.
    return integer(value) && value >= 0 && value <= 31 ? 'Code ' + value : format('flag', value);
}

// One snapshot. Each getter is isolated: a missing bridge or member, an exception or an
// out-of-contract value marks only that reading. Members are invoked on their bridge.
export function readMultimedia() {
    const result = {media: {}, radio: {}};
    const raw = {};
    READINGS.forEach(([domain, id, bridgeName, method, label, kind]) => {
        const reading = {label, api: bridgeName + '.' + method + '()', status: 'ok', value: ''};
        try {
            const bridge = window[bridgeName];
            if (!bridge || typeof bridge[method] !== 'function') {
                reading.status = 'unavailable'; reading.value = 'Not exposed';
            } else {
                raw[id] = bridge[method]();
                const text = format(kind, raw[id], raw.band);
                if (text === null) { reading.status = 'invalid'; reading.value = 'Invalid response'; }
                else if (text === '') { reading.status = 'empty'; reading.value = 'Empty'; }
                else { reading.value = text; }
            }
        } catch (error) {
            reading.status = 'error'; reading.value = 'Read failed';
        }
        result[domain][id] = reading;
    });
    // Without a valid media player state (invalid, empty, failed or not exposed) the radio is
    // shown; otherwise the media type decides, then whether the tuner reads a band or frequency.
    const type = raw.type;
    result.source = result.media.state.status !== 'ok' ? 'radio' :
        integer(type) && type >= 0 && type < MEDIA_TYPES.length ? TUNER.indexOf(type) !== -1 ? 'radio' : 'media' :
            result.radio.band.status === 'ok' || result.radio.frequency.status === 'ok' ? 'radio' : 'media';
    result.progress = integer(raw.number) && integer(raw.total) && raw.total > 0 && raw.number >= 0 && raw.number <= raw.total ?
        raw.number / raw.total : null;
    return result;
}

// The NAC exposes the native Media bridge; other head units only report over CAN.
export function hasNativeMedia() {
    try { return !!window.Media && typeof window.Media.GetMediaState === 'function'; } catch (error) { return false; }
}

// Bridge data older than this is shown as stale: the head unit stopped reporting.
export const STALE_MS = 5000;
export const SOURCES = {off: 'Off', tuner: 'Radio', cd: 'CD', cdChanger: 'CD changer', aux: 'AUX input', usb: 'USB',
    ipod: 'iPod', bluetooth: 'Bluetooth streaming', other: 'Other source'};
const PLAY_STATES = {stopped: 'Stopped', playing: 'Playing', paused: 'Paused', fastForward: 'Seeking forward',
    rewind: 'Seeking back'};
const MEDIA_SOURCES = ['cd', 'cdChanger', 'aux', 'usb', 'ipod', 'bluetooth', 'other'];
const CALLS = {incoming: 'Incoming call', outgoing: 'Calling', active: 'In call', held: 'Call on hold'};
// Idle is not tagged.
const TUNER_STATES = {idle: '', seeking: 'Searching', list: 'Updating station list', noReception: 'No reception'};
const API = 'GET multimedia';

const clock = seconds => Math.floor(seconds / 60) + ':' + ('0' + seconds % 60).slice(-2);
function reading(label, value) {
    if (value === null || value === undefined) { return {label, api: API, status: 'unavailable', value: 'Not reported'}; }
    if (value === '') { return {label, api: API, status: 'empty', value: 'Empty'}; }
    return {label, api: API, status: 'ok', value: String(value)};
}
const text = value => typeof value === 'string' ? value.replace(/^\s+|\s+$/g, '').slice(0, 255) : null;
const count = value => integer(value) && value >= 0 ? value : null;

// Call state from the bridge, shown on the NAC as well: the native API has no call getter.
export function phoneFromBridge(data) {
    const phone = data && data.phone || {};
    const call = CALLS[phone.call] ? phone.call : 'none';
    const duration = count(phone.duration);
    return {
        available: phone.available === true,
        connected: phone.connected === true ? true : phone.connected === false ? false : null,
        operator: text(phone.operator) || '', battery: count(phone.battery), signal: count(phone.signal),
        call, label: CALLS[call] || '', calls: count(phone.calls) || 0,
        caller: text(phone.caller) || '', duration: call !== 'none' && duration !== null ? clock(duration) : ''
    };
}

// The DAB ensemble and the tuner state come only from the bus. On the NAC they complete the
// native radio readings, but only while the bridge is current and also reports the tuner.
export function radioExtras(reading) {
    if (!reading || reading.stale || reading.source !== 'radio') { return {ensemble: '', tuner: ''}; }
    const value = item => item && item.status === 'ok' ? item.value : '';
    return {ensemble: value(reading.radio.ensemble), tuner: value(reading.radio.tuner)};
}

// Maps the bridge reply onto the native reader's shape, so the page shows both alike.
export function fromBridge(data) {
    const media = data && data.media || {};
    const radio = data && data.radio || {};
    const source = SOURCES[data && data.source] ? data.source : 'unknown';
    const band = text(radio.band);
    const khz = count(radio.frequencyKhz);
    const preset = count(radio.preset);
    const pty = count(radio.pty);
    const number = count(media.track);
    const total = count(media.total);
    const elapsed = count(media.elapsed);
    const duration = count(media.duration);
    const result = {
        media: {
            state: reading('Player state', PLAY_STATES[media.state] || null),
            type: reading('Source', SOURCES[source] || null),
            track: reading('Track', text(media.title)),
            artist: reading('Artist', text(media.artist)),
            album: reading('Album', text(media.album)),
            device: reading('Device', source === 'bluetooth' ? text(media.device) : null),
            folder: reading('Folder', null),
            number: reading('Track number', number),
            total: reading('Total tracks', total),
            time: reading('Time', elapsed === null ? null : clock(elapsed) + (duration ? ' / ' + clock(duration) : ''))
        },
        radio: {
            band: reading('Band', band),
            // DAB has no kHz; its raw tuner steps are not a channel number, so none is shown.
            frequency: reading('Frequency', khz !== null ? frequency(khz, band) : null),
            preset: reading('Preset', preset === null ? null : preset ? preset : 'None'),
            name: reading('Station name', text(radio.name)),
            ensemble: reading('Ensemble', text(radio.ensemble)),
            tuner: reading('Tuner', Object.prototype.hasOwnProperty.call(TUNER_STATES, radio.tunerState) ?
                TUNER_STATES[radio.tunerState] : null),
            text: reading('Radio text', text(radio.text)),
            // Switched on but not provided by the station: the radio crosses these out.
            rds: reading('RDS', radio.rds === true ? radio.rdsAvailable === false ? 'Not received' : 'Yes' : null),
            ta: reading('Traffic announcements', radio.ta === true ? radio.taAvailable === false ? 'Not received' : 'Yes' :
                radio.ta === false ? 'No' : null),
            pty: reading('Programme type', pty ? 'Code ' + pty : null)
        },
        volume: count(data && data.volume),
        mute: data && data.mute === true,
        power: data && data.power,
        stale: !data || !integer(data.ageMs) || data.ageMs > STALE_MS,
        received: !!data && integer(data.ageMs)
    };
    result.source = source === 'tuner' ? 'radio' : MEDIA_SOURCES.indexOf(source) !== -1 ? 'media' :
        result.radio.band.status === 'ok' ? 'radio' : 'media';
    result.progress = number !== null && total ? number <= total ? number / total : null : null;
    return result;
}
