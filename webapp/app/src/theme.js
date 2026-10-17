// NAC ambience theming, following the factory start page (C:\GIT\NAC_orginal_page):
// Device.GetCarBrand() picks the brand, Device.GetHMITheme() the ambience id within it, and
// HMI.Settings fires "themeSet" when the driver changes the ambience. Every ambience is a dark
// background with one accent colour, so a theme here only swaps the app's blue accent family.
// The CSS has no variables (Qt5WebKit), so themed CSS is the base CSS with those hex values
// replaced. Fonts are not themed.

// Base accent family in the stylesheets: fill, bright (borders/highlights), light text,
// selected-entry background and "on" chip background.
const BASE = {fill: '#2f7fc4', bright: '#4aa3f0', text: '#9fd0ff', dim: '#24435f', chip: '#20364a'};
const BACKGROUND = '#17212b';

// Device.GetCarBrand() -> brand key, as in the factory page.
export const BRANDS = {0: 'AP', 1: 'AC', 2: 'DS', 4: 'OP', 5: 'VX'};
const BRAND_NAMES = {AP: 'Peugeot', AC: 'Citroën', DS: 'DS', OP: 'Opel', VX: 'Vauxhall'};

// Ambience id -> [name, fill, bright], from the factory page's theme.local and the accent
// and text colours of each ambiance stylesheet. Fills are darkened where white button text
// would be unreadable on the original colour (orange, lime, gold).
export const AMBIENCES = {
    AC: {0: ['Orange', '#c96a12', '#feb73f'], 1: ['Red', '#bb0419', '#e8394d'], 2: ['Blue', '#017d98', '#1fb3d4'],
        3: ['Brown', '#6b4a35', '#a5795c'], 4: ['PHEV/BEV', '#317373', '#4fb0b0'], 5: ['Red', '#bb0419', '#e8394d'],
        6: ['Blue', '#017d98', '#1fb3d4'], 7: ['Brown', '#6b4a35', '#a5795c']},
    AP: {0: ['Blue', '#048ee5', '#3fb4ff'], 1: ['Copper', '#8f6a55', '#c9a088'], 2: ['Red', '#d31324', '#ff5363'],
        3: ['Green', '#6f9600', '#b5ec1a'], 4: ['PHEV/BEV', '#009abe', '#33c4e6'], 8: ['Tonic', '#d31324', '#ff5363'],
        9: ['Zen', '#8a7468', '#cdb5a0']},
    DS: {0: ['Gold', '#a2843f', '#f1d384'], 1: ['Red / Champagne', '#cc003d', '#ff4d7e'], 2: ['Red', '#cc003d', '#ff4d7e'],
        3: ['PHEV/BEV', '#22838b', '#5fd0d9'], 8: ['Red', '#cc003d', '#ff4d7e'], 9: ['Violet', '#6a5fd6', '#b2abff']},
    OP: {0: ['Grey', '#6b6b6b', '#b0b0b0']},
    VX: {0: ['Grey', '#6b6b6b', '#b0b0b0']}
};

function rgb(hex) {
    return [1, 3, 5].map(index => parseInt(hex.substr(index, 2), 16));
}
// Mix of two colours: part 0 gives a, 1 gives b.
export function mix(a, b, part) {
    const x = rgb(a);
    const y = rgb(b);
    return '#' + x.map((value, index) => {
        const channel = Math.round(value + (y[index] - value) * part);
        return (channel < 16 ? '0' : '') + channel.toString(16);
    }).join('');
}
// The five accent colours for an ambience's fill and bright colour.
export function palette(fill, bright) {
    return {fill, bright, text: mix(bright, '#ffffff', 0.45), dim: mix(BACKGROUND, fill, 0.35), chip: mix(BACKGROUND, fill, 0.25)};
}

export const DEFAULT_THEME = {key: 'default', label: 'Default', source: 'default', palette: BASE};

// Theme for a brand key and ambience id; an id the brand does not have falls back to its
// first ambience (as the factory page does), an unknown brand to the default theme.
export function themeFor(brand, id) {
    const ambiences = AMBIENCES[brand];
    if (!ambiences) { return DEFAULT_THEME; }
    const themeId = Object.prototype.hasOwnProperty.call(ambiences, id) ? Number(id) : 0;
    const entry = ambiences[themeId];
    return {key: brand.toLowerCase() + '-' + themeId, label: BRAND_NAMES[brand] + ' · ' + entry[0], source: 'native',
        palette: palette(entry[1], entry[2])};
}

// Reads the current ambience from the native Device bridge. Any missing bridge, missing
// getter, exception or out-of-range value gives the default theme. Read-only getters.
export function readTheme() {
    try {
        const device = window.Device;
        if (!device || typeof device.GetCarBrand !== 'function' || typeof device.GetHMITheme !== 'function') {
            return DEFAULT_THEME;
        }
        const brand = BRANDS[device.GetCarBrand()];
        if (!brand) { return DEFAULT_THEME; }
        const id = device.GetHMITheme();
        return themeFor(brand, typeof id === 'number' && id >= 0 && Math.floor(id) === id ? id : 0);
    } catch (error) {
        return DEFAULT_THEME;
    }
}

// Calls onChange when the driver changes the ambience; returns cleanup. Without the event
// API it does nothing. Late events after cleanup are ignored.
export function watchTheme(onChange) {
    let active = true;
    const handler = () => { if (active) { onChange(); } };
    let settings = null;
    try {
        settings = window.HMI && window.HMI.Settings;
        if (settings && typeof settings.addEventListener === 'function') {
            settings.addEventListener('themeSet', handler);
        } else { settings = null; }
    } catch (error) { settings = null; }
    return () => {
        active = false;
        try {
            if (settings && typeof settings.removeEventListener === 'function') { settings.removeEventListener('themeSet', handler); }
        } catch (error) { /* the handler stays inert */ }
    };
}

// The stylesheet with the base accent family replaced by the theme's colours, in one pass.
const NAMES = Object.keys(BASE);
const PATTERN = new RegExp(NAMES.map(name => BASE[name]).join('|'), 'gi');
export function themeCss(css, theme) {
    if (theme.palette === BASE) { return css; }
    return css.replace(PATTERN, match => {
        const name = NAMES.filter(key => BASE[key] === match.toLowerCase())[0];
        return theme.palette[name];
    });
}

// PC preview only: "?ambience=ap-3" shows Peugeot ambience 3 without a NAC.
export function previewTheme(search) {
    const match = /[?&]ambience=([a-z]{2})-(\d+)/i.exec(search || '');
    return match ? themeFor(match[1].toUpperCase(), Number(match[2])) : DEFAULT_THEME;
}
