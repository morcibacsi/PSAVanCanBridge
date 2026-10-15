// Dashboard styles on top of the Setup frame (.st bar, nav, rows and Scroller).
// Block, inline-block and table layout only, for QtWebKit 5.x on the NAC. Kept compact:
// the whole app is sent to the NAC in one WebSocket message.
function css(rules) {
    return rules.map(rule => rule[0] + '{' + rule[1] + '}').join('');
}
const green = '#6fd19a';
const amber = '#f2c46b';
const red = '#ff8a80';
const ellipsis = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
const box = 'display:inline-block;vertical-align:top;position:relative;box-sizing:border-box;border:1px solid #2c3e4f;';
// One rule per state, e.g. tint('.db-chip.db-s', ' .db-dot', 'background:') colours chip dots.
const tint = (prefix, suffix, property) => [[green, 'normal'], [amber, 'warning'], [red, 'critical'], ['#77c8f2', 'cold']]
    .map(pair => [prefix + pair[1] + suffix, property + pair[0] + ';']);

export default css([
    ['.db-tag', 'display:inline-block;margin-right:8px;padding:0 5px;border:1px solid #a38b68;border-radius:3px;' +
        'color:#ffd29e;font-size:11px;line-height:15px;font-weight:bold;'],
    ['.db .db-dwarning', 'background:' + amber + ';color:#2a200b;'],
    ['.db .db-dcritical', 'background:' + red + ';color:#2a0d0b;'],
    ['.db .db-h', 'font-size:13px;line-height:18px;letter-spacing:1px;text-transform:uppercase;color:#9fb2c3;margin:14px 4px 8px;'],
    ['.db-hnote', 'margin-left:10px;letter-spacing:0;text-transform:none;color:#cfe0ee;'],
    ['.db-note', 'font-size:14px;color:#9fb2c3;margin:0 4px 10px;'],
    ['.db-pills,.db-tiles,.db-chips,.db-zones', 'font-size:0;'],
    ['.db-pills', 'margin:0 0 6px;'],
    ['.db-pill', 'display:inline-block;margin:0 8px 8px 0;padding:0 14px;line-height:32px;border-radius:17px;' +
        'background:#1e2c39;border:1px solid #2c3e4f;font-size:14px;color:#9fb2c3;'],
    ['.db-pill b', 'margin-left:4px;color:#eef3f7;'],
    ['.db-pill.db-on', 'border-color:#4aa3f0;color:#cfe0ee;'],
    // Big-number tiles, three per row (two on phones), with a coloured top edge for state.
    ['.db-tile', box + 'width:32.33%;min-height:96px;margin:0 1% 8px 0;padding:10px 14px;background:#1e2c39;' +
        'border-radius:8px;font-size:16px;box-shadow:inset 0 3px 0 #2c3e4f;'],
    ['.db-tile.db-wide', 'width:100%;margin-right:0;min-height:0;'],
    ['.db-tile.db-trip', 'width:49%;'],
    ['.db-tile.db-scritical', 'border-color:#6a3a3a;background:#2b2228;'],
    ['.db-tlbl,.db-clbl,.db-slbl', 'display:block;font-size:13px;line-height:18px;color:#9fb2c3;' + ellipsis],
    ['.db-tile .db-v,.db-chip .db-v', 'display:block;font-size:26px;line-height:34px;font-weight:bold;' + ellipsis],
    ['.db-big .db-v', 'font-size:34px;line-height:42px;'],
    ['.db-unit', 'font-size:14px;font-weight:normal;color:#9fb2c3;'],
    ['.db .db-na', 'font-size:17px;font-weight:normal;color:#6f8294;'],
    ['.db-tsub', 'display:block;font-size:13px;line-height:18px;color:#cfe0ee;'],
    ['.db-meter', 'display:block;height:6px;margin:6px 0 4px;border-radius:3px;background:#2c3e4f;overflow:hidden;'],
    ['.db-fill', 'display:block;float:left;height:6px;background:#4aa3f0;'],
    ['.db .db-fadd', 'background:' + green + ';'],
    ['.db-stat', 'display:inline-block;vertical-align:top;width:33.3%;margin-top:4px;'],
    ['.db-tile .db-stat .db-v', 'font-size:22px;line-height:30px;'],
    ['.db-stat .db-unit', 'display:block;font-size:12px;line-height:14px;'],
    ['.db .st-ctl .db-v', 'font-size:16px;font-weight:bold;'],
    // State chips: lamps, openings and parking zones.
    ['.db-chip', box + 'width:32.33%;height:48px;margin:0 1% 6px 0;padding:5px 10px 0 30px;background:#1a2632;' +
        'border-radius:6px;font-size:14px;'],
    ['.db-two .db-chip', 'width:49%;'],
    ['.db-dot', 'position:absolute;left:11px;top:18px;width:10px;height:10px;border-radius:5px;background:#3a4b5b;'],
    ['.db-clbl', 'line-height:17px;'],
    ['.db-chip .db-v', 'font-size:15px;line-height:20px;'],
    ['.db-chip.db-on', 'background:#20364a;border-color:#4aa3f0;'],
    ['.db-on .db-dot,.db-zone .on', 'background:#4aa3f0;'],
    ['.db-chip.db-swarning', 'background:#352d1a;'],
    ['.db-chip.db-scritical', 'background:#3a2023;'],
    // Top-view car: openings and parking zones (proximity bars) around a simple body.
    ['.db-split', 'display:table;width:100%;'],
    ['.db-car,.db-aside', 'display:table-cell;vertical-align:top;'],
    ['.db-car', 'width:150px;padding:4px 18px 0 4px;'],
    ['.db .db-aside .db-h', 'margin-top:0;'],
    ['.db-zones', 'width:150px;height:30px;'],
    ['.db-rear', 'padding-top:6px;'],
    ['.db-zone', 'display:inline-block;vertical-align:bottom;width:33.3%;'],
    ['.db-rear .db-zone', 'vertical-align:top;'],
    ['.db-bar', 'display:block;height:4px;margin:0 6px 2px;border-radius:2px;background:#2c3e4f;'],
    ['.db-shell', 'position:relative;width:96px;height:196px;margin:2px auto 0;border:2px solid #4b6378;' +
        'border-radius:30px 30px 22px 22px;background:#1e2c39;'],
    ['.db-part', 'position:absolute;background:#2c3e4f;border-radius:4px;width:10px;height:44px;'],
    ['.db-hood,.db-glass,.db-trunk', 'left:14px;right:14px;width:auto;'],
    ['.db-hood', 'top:8px;height:40px;border-radius:18px 18px 4px 4px;'],
    ['.db-glass', 'left:18px;right:18px;top:150px;height:12px;'],
    ['.db-trunk', 'top:168px;height:20px;border-radius:4px 4px 14px 14px;'],
    ['.db-fl,.db-rl', 'left:-7px;'],
    ['.db-fr,.db-rr', 'right:-7px;'],
    ['.db-fl,.db-fr', 'top:56px;'],
    ['.db-rl,.db-rr', 'top:102px;'],
    ['.db-flap', 'right:-6px;top:150px;width:8px;height:12px;'],
    ['.db .db-open', 'background:' + amber + ';'],
    ['.db-fl.db-open,.db-rl.db-open', 'left:-22px;'],
    ['.db-fr.db-open,.db-rr.db-open,.db-flap.db-open', 'right:-22px;']
].concat(
    tint('.db-tile.db-s', '', 'box-shadow:inset 0 3px 0 '),
    tint('.db .st-row.db-s', '', 'box-shadow:inset 4px 0 0 '),
    tint('.db-s', ' .db-tsub', 'color:'),
    tint('.db-s', '>.st-ctl .db-v', 'color:'),
    tint('.db-pill.db-s', '', 'color:'),
    tint('.db-pill.db-s', '', 'border-color:'),
    tint('.db-chip.db-s', '', 'border-color:'),
    tint('.db-s', ' .db-dot', 'background:'),
    tint('.db-f', '', 'background:'),
    tint('.db-zone.db-s', ' .on', 'background:')
)) +
// Phones: two tiles per row, the car above its list.
'@media screen and (max-width:560px){' + css([
    ['.db-tile,.db-chip', 'width:49%;'],
    ['.db-tile.db-trip', 'width:100%;margin-right:0;'],
    ['.db-car,.db-aside', 'display:block;width:auto;'],
    ['.db-zones,.db-shell', 'margin-left:auto;margin-right:auto;']
]) + '}';
