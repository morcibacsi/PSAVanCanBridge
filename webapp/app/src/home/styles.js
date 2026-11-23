// Home tiles: the four tools fill the content area as a 2 × 2 grid (one column on phones).
// Absolute positioning with percentage sizes; block, inline and table layout only.
function css(rules) {
    return rules.map(rule => rule[0] + '{' + rule[1] + '}').join('');
}
const shape = 'content:"";position:absolute;left:50%;top:50%;';
const turn = deg => '-webkit-transform:rotate(' + deg + 'deg);transform:rotate(' + deg + 'deg);';
const CELLS = [['0', '0', '0 5px 5px 0'], ['0', '50%', '0 0 5px 5px'], ['50%', '0', '5px 5px 0 0'], ['50%', '50%', '5px 0 0 5px']];

export default css([
    ['.hm-tiles', 'position:absolute;top:0;right:0;bottom:0;left:0;min-height:220px;'],
    ['.hm-cell', 'position:absolute;width:50%;height:50%;box-sizing:border-box;']
].concat(CELLS.map((cell, index) => ['.hm-c' + index, 'top:' + cell[0] + ';left:' + cell[1] + ';padding:' + cell[2] + ';']), [
    ['.st .hm-tile', 'display:block;position:relative;width:100%;height:100%;margin:0;padding:0 44px 0 20px;text-align:left;' +
        'background:#1e2c39;border:1px solid #2c3e4f;border-radius:10px;'],
    ['.hm-tile:after', 'content:"";position:absolute;right:20px;top:50%;width:12px;height:12px;margin-top:-7px;' +
        'border-top:3px solid #9fb2c3;border-right:3px solid #9fb2c3;' + turn(45)],
    ['.hm-in', 'display:table;width:100%;height:100%;'],
    ['.hm-mid', 'display:table-cell;vertical-align:middle;'],
    ['.hm-icon', 'float:left;position:relative;width:56px;height:56px;margin-right:16px;border-radius:28px;'],
    ['.hm-txt', 'display:block;overflow:hidden;padding-top:3px;'],
    ['.hm .hm-tile .st-ititle', 'font-size:22px;line-height:28px;'],
    ['.hm .hm-tile .st-isum', 'font-size:15px;line-height:20px;white-space:normal;'],
    // Icons: a coloured disc with a simple white shape centred on it.
    ['.hm-dashboard .hm-icon', 'background:#2f7fc4;'],
    ['.hm-dashboard .hm-icon:before', shape + 'width:28px;height:14px;margin:-12px 0 0 -18px;border:4px solid #fff;' +
        'border-bottom:0;border-radius:18px 18px 0 0;'],
    ['.hm-dashboard .hm-icon:after', shape + 'width:4px;height:15px;margin:-13px 0 0 -2px;background:#fff;' +
        '-webkit-transform-origin:50% 100%;transform-origin:50% 100%;' + turn(40)],
    ['.hm-multimedia .hm-icon', 'background:#8e5bd6;'],
    ['.hm-multimedia .hm-icon:before', shape + 'width:0;height:0;margin:-13px 0 0 -7px;border-left:21px solid #fff;' +
        'border-top:13px solid transparent;border-bottom:13px solid transparent;'],
    ['.hm-setup .hm-icon', 'background:#2a9d8f;'],
    ['.hm-setup .hm-icon:before', shape + 'width:28px;height:4px;margin:-7px 0 0 -14px;background:#fff;box-shadow:0 10px 0 #fff;'],
    ['.hm-setup .hm-icon:after', shape + 'width:8px;height:8px;margin:-11px 0 0 0;border-radius:6px;background:#fff;' +
        'border:2px solid #2a9d8f;box-shadow:-14px 10px 0 #fff;'],
    ['.hm-telecoding .hm-icon', 'background:#c9822a;'],
    ['.hm-telecoding .hm-icon:before', shape + 'width:20px;height:20px;margin:-13px 0 0 -13px;border:3px solid #fff;border-radius:3px;'],
    ['.hm-telecoding .hm-icon:after', shape + 'width:8px;height:8px;margin:-4px 0 0 -4px;background:#fff;'],
    // a tool that needs the bridge while it can't be reached (the button is disabled)
    ['.st .hm-tile:disabled .hm-icon', 'opacity:.35;'],
    ['.st .hm-tile:disabled:after', 'display:none;']
])) +
// Phones: one column of four tiles.
'@media screen and (max-width:560px){' + css([
    ['.hm-tiles', 'min-height:360px;'],
    ['.hm-cell', 'width:100%;height:25%;left:0;padding:0 0 8px;']
].concat(CELLS.map((cell, index) => ['.hm-c' + index, 'top:' + index * 25 + '%;']))) + '}' +
// NAC HD/WHD and desktop: larger icons and text for the bigger tiles.
'@media screen and (min-width:1200px){' + css([
    ['.hm-icon', 'width:76px;height:76px;margin-right:22px;border-radius:38px;'],
    ['.st .hm-tile', 'padding-left:28px;'],
    ['.hm .hm-tile .st-ititle', 'font-size:28px;line-height:34px;'],
    ['.hm .hm-tile .st-isum', 'font-size:17px;line-height:23px;']
]) + '}';
