// Text formatting shared by the pages.
export const pad = n => (n < 10 ? '0' : '') + n;
// HH:MM:SS of a Date.
export const time = date => pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
// YYYY-MM-DD HH:MM:SS of a timestamp in milliseconds.
export function stamp(ms) {
    const date = new Date(ms);
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + time(date);
}
// "1 zone", "2 zones", "3 matches".
export const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : /h$/.test(word) ? 'es' : 's');
export const clip = (text, length) => text.length > length ? text.slice(0, length - 1) + '…' : text;
