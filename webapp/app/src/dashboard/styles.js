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
// One rule per state for each property; `%` in a selector is replaced by the state name.
const turn = deg => '-webkit-transform:rotate(' + deg + 'deg);transform:rotate(' + deg + 'deg);';
const tint = (property, selectors) => [[green, 'normal'], [amber, 'warning'], [red, 'critical'], ['#77c8f2', 'cold']]
    .map(pair => [selectors.map(selector => selector.replace('%', pair[1])).join(','), property + pair[0] + ';']);

export default css([
    ['.db-tag', 'display:inline-block;margin-right:8px;padding:0 5px;border:1px solid #a38b68;border-radius:3px;' +
        'color:#ffd29e;font-size:11px;line-height:15px;font-weight:bold;'],
    ['.db .db-dwarning', 'background:' + amber + ';color:#2a200b;'],
    ['.db .db-dcritical', 'background:' + red + ';color:#2a0d0b;'],
    ['.db .db-h', 'font-size:13px;line-height:18px;letter-spacing:1px;text-transform:uppercase;color:#9fb2c3;margin:14px 4px 8px;'],
    ['.db-hnote', 'margin-left:10px;letter-spacing:0;text-transform:none;color:#cfe0ee;'],
    ['.db-note', 'font-size:14px;color:#9fb2c3;margin:0 4px 10px;'],
    ['.db-pills,.db-tiles,.db-zones', 'font-size:0;'],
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
    ['.db-tile .db-v', 'display:block;font-size:26px;line-height:34px;font-weight:bold;' + ellipsis],
    ['.db-big .db-v', 'font-size:34px;line-height:42px;'],
    ['.db-unit', 'font-size:14px;font-weight:normal;color:#9fb2c3;'],
    ['.db .db-na', 'font-size:17px;font-weight:normal;color:#6f8294;'],
    // the bridge's last value while it is offline (car/nacCarState.js)
    ['.db .db-v.db-old', 'color:#8293a3;'],
    ['.db .db-old .db-unit', 'color:#6f8294;'],
    ['.db .st-dot.db-dold', 'min-width:10px;width:10px;height:10px;padding:0;border-radius:5px;background:#6f8294;vertical-align:4px;'],
    ['.db-tsub', 'display:block;font-size:13px;line-height:18px;color:#cfe0ee;'],
    ['.db-meter', 'display:block;height:6px;margin:6px 0 4px;border-radius:3px;background:#2c3e4f;overflow:hidden;'],
    ['.db-fill', 'display:block;float:left;height:6px;background:#4aa3f0;'],
    ['.db .db-fadd', 'background:' + green + ';'],
    ['.db-stat', 'display:inline-block;vertical-align:top;width:33.3%;margin-top:4px;'],
    ['.db-tile .db-stat .db-v', 'font-size:22px;line-height:30px;'],
    ['.db-stat .db-unit', 'display:block;font-size:12px;line-height:14px;'],
    ['.db .st-ctl .db-v', 'font-size:16px;font-weight:bold;'],
    // Drive: hero row (table cells), cruise strip and two columns of table rows.
    ['.db-hero', 'display:table;width:100%;table-layout:fixed;margin:0 0 6px;'],
    ['.db-hc', 'display:table-cell;vertical-align:top;padding:0 0 0 14px;border-left:1px solid #2c3e4f;'],
    ['.db-hc.db-hspeed', 'width:36%;padding:0;border:0;'],
    ['.db-hc .db-v', 'display:block;font-size:44px;line-height:50px;font-weight:bold;' + ellipsis],
    ['.db-hc>.db-v.db-na', 'font-size:20px;font-weight:normal;'],
    ['.db-hc .db-unit', 'font-size:15px;'],
    ['.db-hc .db-tsub .db-v', 'display:inline;font-size:13px;line-height:18px;'],
    ['.db-hc .db-tsub .db-unit', 'font-size:13px;'],
    ['.db-gear', 'float:right;width:72px;height:72px;margin:2px 14px 0 0;border:2px solid #4aa3f0;border-radius:10px;' +
        'text-align:center;font-size:34px;line-height:54px;font-weight:bold;box-sizing:border-box;' + ellipsis],
    ['.db-gear.db-na', 'border-color:#3a4b5b;'],
    ['.db-gear.db-gsm', 'font-size:22px;'],
    ['.db-gear .db-sr', 'left:0;'],
    // Snowflake for the snow programme: three bars in em, so it follows the gear font size.
    ['.db-sf', 'display:inline-block;position:relative;width:.8em;height:.8em;margin-left:.2em;vertical-align:-.05em;'],
    ['.db-sf i', 'position:absolute;left:.33em;top:0;width:.14em;height:.8em;border-radius:1px;background:#eef3f7;'],
    ['.db-sf1', turn(60)],
    ['.db-sf2', turn(120)],
    ['.db-glbl', 'display:block;font-size:11px;line-height:12px;font-weight:normal;color:#9fb2c3;'],
    ['.db-cruise', 'margin:0 0 6px;padding:0 14px;line-height:32px;background:#1e2c39;border:1px solid #2c3e4f;' +
        'box-shadow:inset 4px 0 0 #3a4b5b;' + ellipsis],
    ['.db-cs', 'margin-right:24px;font-size:15px;'],
    ['.db-cl', 'margin-right:8px;font-size:13px;color:#9fb2c3;'],
    ['.db-cs .db-v', 'font-weight:bold;'],
    ['.db-col', 'display:inline-block;vertical-align:top;width:50%;box-sizing:border-box;padding-right:14px;'],
    ['.db-col2', 'padding:0 0 0 14px;border-left:1px solid #2c3e4f;'],
    ['.db-r', 'display:table;width:100%;table-layout:fixed;height:34px;border-bottom:1px solid #24323f;font-size:15px;'],
    ['.db-r:last-child', 'border-bottom:0;'],
    ['.db-rl,.db-rm,.db-rv', 'display:table-cell;vertical-align:middle;'],
    ['.db-rl', 'width:30%;font-size:13px;color:#9fb2c3;' + ellipsis],
    ['.db-rm', 'padding-right:12px;'],
    ['.db-rm .db-meter', 'margin:0;'],
    ['.db-rv', 'width:38%;text-align:right;' + ellipsis],
    ['.db-r .db-v', 'font-weight:bold;'],
    ['.db-band', 'margin-left:6px;font-size:12px;color:#9fb2c3;'],
    // Car: top view (openings, parking zones, lamps) beside lamp tiles.
    ['.db-carv', 'display:table;width:100%;'],
    ['.db-car,.db-aside', 'display:table-cell;vertical-align:top;'],
    ['.db-car', 'width:180px;padding:0 12px 0 0;'],
    ['.db-aside', 'position:relative;'],
    ['.db .db-aside .db-h', 'margin:2px 4px 6px;'],
    ['.db-carbox', 'width:160px;margin:0 auto;'],
    ['.db-zones', 'height:32px;font-size:0;'],
    ['.db-zone', 'display:inline-block;vertical-align:bottom;width:33.3%;'],
    ['.db-rear .db-zone', 'vertical-align:top;'],
    ['.db-bar', 'display:block;height:5px;margin:0 3px 3px;border-radius:2px;background:#2c3e4f;'],
    ['.db-zone .on', 'background:#4aa3f0;'],
    ['.db-zfl .db-bar,.db-zrl .db-bar', 'float:right;clear:both;'],
    ['.db-zfr .db-bar,.db-zrr .db-bar', 'float:left;clear:both;'],
    ['.db-shell', 'position:relative;width:100px;height:200px;margin:3px auto;border:2px solid #4b6378;' +
        'border-radius:32px 32px 24px 24px;background:#1e2c39;'],
    ['.db-shell span', 'position:absolute;'],
    ['.db-part', 'background:#2c3e4f;border-radius:4px;width:10px;height:42px;'],
    ['.db-hood,.db-glass,.db-trunk,.db-ws', 'left:14px;right:14px;width:auto;'],
    ['.db-hood', 'top:10px;height:44px;border-radius:18px 18px 4px 4px;'],
    ['.db-ws', 'left:16px;right:16px;top:60px;height:12px;border-radius:4px;background:#24384a;'],
    ['.db-glass', 'left:16px;right:16px;top:150px;height:10px;'],
    ['.db-trunk', 'top:166px;height:26px;border-radius:4px 4px 12px 12px;'],
    ['.db-fl,.db-rl', 'left:-7px;'],
    ['.db-fr,.db-rr', 'right:-7px;'],
    ['.db-fl,.db-fr', 'top:76px;'],
    ['.db-rl,.db-rr', 'top:122px;'],
    ['.db-flap', 'right:-6px;top:166px;width:8px;height:12px;'],
    ['.db .db-open', 'background:' + amber + ';'],
    ['.db-fl.db-open,.db-rl.db-open', 'left:-22px;'],
    ['.db-fr.db-open,.db-rr.db-open,.db-flap.db-open', 'right:-22px;'],
    ['.db-hl,.db-tail', 'width:20px;height:7px;border-radius:3px;background:#3a4b5b;'],
    ['.db-hl', 'top:-4px;'],
    ['.db-tail', 'bottom:-4px;'],
    ['.db-hll', 'left:8px;'],
    ['.db-hlr', 'right:8px;'],
    ['.db-hl.on', 'background:#cfe8ff;'],
    ['.db-tail.on', 'background:' + red + ';'],
    ['.db-ti', 'width:8px;height:8px;border-radius:4px;background:#3a4b5b;'],
    ['.db-tfl,.db-trl', 'left:-5px;'],
    ['.db-tfr,.db-trr', 'right:-5px;'],
    ['.db-tfl,.db-tfr', 'top:14px;'],
    ['.db-trl,.db-trr', 'bottom:14px;'],
    ['.db-ti.on', 'background:' + amber + ';'],
    ['.db-sr', 'position:absolute;width:1px;height:1px;margin:0;padding:0;overflow:hidden;clip:rect(0 0 0 0);'],
    // Lamp tiles: symbols are boxes, rings and border triangles in the tile's current colour.
    ['.db-lamps', 'font-size:0;margin:0 0 4px;'],
    ['.db-lamp', box + 'width:19%;height:62px;margin:0 1% 8px 0;padding-top:6px;border-radius:6px;background:#1a2632;' +
        'text-align:center;color:#4b5d6e;'],
    ['.db-lamp.db-on', 'color:#4aa3f0;border-color:#4aa3f0;background:#20364a;'],
    ['.db-lamp.db-on.db-swarning', 'color:' + amber + ';border-color:' + amber + ';background:#352d1a;'],
    ['.db-lamp.db-on.db-scritical', 'color:' + red + ';border-color:' + red + ';background:#3a2023;'],
    ['.db-sym', 'display:block;position:relative;width:30px;height:26px;margin:0 auto 4px;'],
    ['.db-sym span', 'position:absolute;'],
    ['.db-g', 'background:currentColor;'],
    ['.db-sym .db-o', 'border:3px solid;border-radius:50%;box-sizing:border-box;'],
    ['.db-tl,.db-tr', 'border-top:9px solid transparent;border-bottom:9px solid transparent;'],
    ['.db-tl', 'border-right:12px solid;'],
    ['.db-tr', 'border-left:12px solid;'],
    ['.db-tu', 'border-left:13px solid transparent;border-right:13px solid transparent;border-bottom:22px solid;'],
    ['.db-llbl', 'display:block;padding:0 4px;font-size:12px;line-height:16px;color:#6f8294;' + ellipsis],
    ['.db-on .db-llbl', 'color:#eef3f7;'],
    // NAC HD/WHD: same layouts, larger type and drawing to fill the taller content area.
    ['.db-hd .db-hero', 'margin-bottom:14px;'],
    ['.db-hd .db-hc .db-v', 'font-size:64px;line-height:80px;'],
    ['.db-hd .db-hc>.db-v.db-na', 'font-size:24px;'],
    ['.db-hd .db-hc .db-unit', 'font-size:20px;'],
    ['.db-hd .db-hc .db-tsub .db-v,.db-hd .db-hc .db-tsub .db-unit,.db-hd .db-tsub', 'font-size:15px;line-height:20px;'],
    ['.db-hd .db-tlbl,.db-hd .db-cl,.db-hd .db-rl', 'font-size:16px;line-height:22px;'],
    ['.db-hd .db-gear', 'width:108px;height:108px;font-size:52px;line-height:86px;border-width:3px;'],
    ['.db-hd .db-glbl', 'font-size:14px;line-height:14px;'],
    ['.db-hd .db-gear.db-gsm', 'font-size:32px;'],
    ['.db-hd .db-cruise', 'margin-bottom:12px;line-height:46px;'],
    ['.db-hd .db-cs', 'font-size:19px;'],
    ['.db-hd .db-r', 'height:54px;font-size:20px;'],
    ['.db-hd .db-meter,.db-hd .db-fill', 'height:12px;border-radius:6px;'],
    ['.db-hd .db-band', 'font-size:15px;'],
    ['.db-hd .db-car', 'width:300px;'],
    ['.db-hd .db-carbox', 'zoom:1.65;'],
    ['.db-hd .db-lamp', 'height:84px;padding-top:10px;'],
    ['.db-hd .db-sym', 'zoom:1.4;'],
    ['.db-hd .db-llbl', 'font-size:14px;line-height:20px;']
].concat(
    tint('box-shadow:inset 0 3px 0 ', ['.db-tile.db-s%']),
    tint('box-shadow:inset 4px 0 0 ', ['.db .st-row.db-s%']),
    tint('box-shadow:inset 4px 0 0 ', ['.db-cruise.db-s%']),
    tint('color:', ['.db-s% .db-tsub', '.db-s%>.st-ctl .db-v', '.db-pill.db-s%', '.db-r.db-s% .db-band']),
    tint('border-color:', ['.db-pill.db-s%']),
    tint('background:', ['.db-f%', '.db-zone.db-s% .on'])
)) +
// Phones: everything in one column, the car above its lamps.
'@media screen and (max-width:560px){' + css([
    ['.db-tile', 'width:49%;'],
    ['.db-tile.db-trip', 'width:100%;margin-right:0;'],
    ['.db-hc,.db-hc.db-hspeed,.db-col,.db-col2,.db-car,.db-aside', 'display:block;width:auto;padding:0;border:0;'],
    ['.db-hc', 'margin-bottom:8px;'],
    ['.db-lamp', 'width:32.33%;'],
    ['.db-cruise', 'padding:4px 14px;line-height:26px;white-space:normal;']
]) + '}';
