// Multimedia additions to the Setup frame. Block, inline-block and positioned layout only;
// icons are CSS shapes (32 × 32 boxes) because the NAC has no icon font.
function css(rules) {
    return rules.map(rule => rule[0] + '{' + rule[1] + '}').join('');
}
const shape = 'content:"";position:absolute;';
const fg = '#eef3f7';
const turn = deg => '-webkit-transform:rotate(' + deg + 'deg);transform:rotate(' + deg + 'deg);';
const tri = (side, size, half) => 'width:0;height:0;border-' + side + ':' + size + 'px solid ' + fg + ';' +
    (side === 'left' || side === 'right' ? 'border-top:' + half + 'px solid transparent;border-bottom:' + half + 'px solid transparent;' :
        'border-left:' + half + 'px solid transparent;border-right:' + half + 'px solid transparent;');
const speaker = [
    ['.mm-i-mute:before,.mm-i-snd:before,.mm-i-vdn:before,.mm-i-vup:before', shape + 'left:3px;top:11px;width:6px;height:10px;background:' + fg + ';'],
    ['.mm-i-mute:after,.mm-i-snd:after,.mm-i-vdn:after,.mm-i-vup:after', shape + 'left:3px;top:6px;' + tri('right', 12, 10)]
];

// Holds the start for the first fifth (TICKER_HOLD), then moves one text copy to the left.
const ticker = '@-webkit-keyframes mm-tk{0%,20%{-webkit-transform:translateX(0)}' +
    '100%{-webkit-transform:translateX(-50%)}}' +
    '@keyframes mm-tk{0%,20%{transform:translateX(0)}100%{transform:translateX(-50%)}}';

export default ticker + css([
    // Top-bar actions: view segments and the shared Live switch and Refresh.
    ['.mm-acts', 'display:inline-block;white-space:nowrap;font-size:0;'],
    ['.st .mm-acts .st-seg button', 'height:44px;min-width:0;'],
    // Call banner above the now-playing card while the hands-free kit reports a call.
    ['.mm-call', 'display:block;box-sizing:border-box;margin:2px 0 10px;padding:10px 16px;background:#173a2a;' +
        'border:1px solid #2f7a52;border-radius:10px;'],
    ['.mm-call .mm-tag.mm-on', 'border-color:#6fd19a;color:#bff0d2;'],
    // Now playing card: state or band tile on the left, text on the right.
    ['.mm-hero', 'display:block;overflow:hidden;box-sizing:border-box;margin:2px 0 14px;padding:12px 16px;background:#1e2c39;' +
        'border:1px solid #2c3e4f;border-radius:10px;'],
    ['.mm-art', 'float:left;position:relative;width:92px;height:92px;border-radius:10px;background:#2f7fc4;' +
        'text-align:center;font-size:28px;line-height:92px;font-weight:bold;color:#fff;overflow:hidden;'],
    ['.mm-art.mm-stop', 'background:#3a4b5b;'],
    ['.mm-play:after', shape + 'left:36px;top:28px;border-left:28px solid #fff;border-top:18px solid transparent;' +
        'border-bottom:18px solid transparent;'],
    ['.mm-pause:after', shape + 'left:32px;top:28px;width:8px;height:36px;border-left:10px solid #fff;border-right:10px solid #fff;'],
    ['.mm-stop:after', shape + 'left:32px;top:32px;width:28px;height:28px;background:#dfe7ee;'],
    ['.mm-band', 'font-size:26px;'],
    ['.mm-art+.mm-info,.mm-art-btn+.mm-info', 'overflow:hidden;padding-left:16px;'],
    // The media tile doubles as a play/pause key; the tile inside keeps its look.
    ['.st .mm-art-btn,.st .mm-art-btn:disabled', 'float:left;height:auto;padding:0;border:0;border-radius:10px;background:none;'],
    ['.mm-art-btn .mm-art', 'float:none;display:block;'],
    ['.st .mm-art-btn.mm-hit .mm-art', 'background:#4aa3f0;'],
    ['.mm-tags', 'display:block;font-size:0;'],
    ['.mm-tag', 'display:inline-block;margin:0 6px 6px 0;padding:0 9px;border:1px solid #3b5368;border-radius:12px;' +
        'font-size:14px;line-height:22px;color:#9fb2c3;'],
    ['.mm-tag.mm-on', 'border-color:#4aa3f0;color:#9fd0ff;'],
    // Switched on but not received, crossed out as on the radio's display.
    ['.mm-tag.mm-x', 'color:#7d8c99;text-decoration:line-through;'],
    // Also a DAB station name, so long names wrap.
    ['.mm-big', 'display:block;font-size:40px;line-height:46px;font-weight:bold;word-wrap:break-word;'],
    ['.mm-title', 'display:block;font-size:26px;line-height:32px;font-weight:bold;word-wrap:break-word;'],
    ['.mm-line', 'display:block;font-size:18px;line-height:24px;color:#cfe0ee;word-wrap:break-word;'],
    // Track name ticker (one line); the gap matches the 48 px used for its timing.
    ['.mm-tk', 'overflow:hidden;white-space:nowrap;word-wrap:normal;'],
    ['.mm-tk-run', 'display:inline-block;'],
    ['.mm-tk-on', '-webkit-animation:mm-tk 10s linear infinite;animation:mm-tk 10s linear infinite;'],
    ['.mm-tk-on .mm-tk-c', 'display:inline-block;padding-right:48px;'],
    ['.mm-dim', 'color:#9fb2c3;'],
    ['.mm-track', 'display:block;margin-top:4px;font-size:14px;color:#9fb2c3;'],
    ['.mm-track .db-meter', 'margin:4px 0 0;'],
    // Remote deck: Source left, Previous / Play-pause or Mute / Next centred, volume right.
    ['.mm-deck', 'position:relative;height:96px;text-align:center;font-size:0;'],
    ['.mm-mid', 'display:inline-block;white-space:nowrap;'],
    ['.mm-side', 'position:absolute;top:16px;white-space:nowrap;'],
    ['.mm-left', 'left:0;'],
    ['.mm-right', 'right:0;'],
    ['.st .mm-deck button', 'position:relative;vertical-align:middle;padding:0;'],
    ['.st .mm-round', 'width:76px;height:76px;border-radius:38px;'],
    ['.st .mm-main', 'width:96px;height:96px;margin:0 22px;border-radius:48px;background:#2f7fc4;border-color:#4aa3f0;'],
    ['.st .mm-pill', 'width:96px;height:64px;margin-left:8px;border-radius:10px;'],
    ['.st .mm-left .mm-pill', 'width:120px;margin:0;'],
    ['.mm-pill .mm-i', 'display:block;margin:6px auto 0;'],
    ['.mm-k', 'display:block;font-size:13px;line-height:16px;color:#cfe0ee;'],
    // Disabled while a press is pending: keep the normal look and light the tapped key.
    ['.st .mm-busy button:disabled', 'background:#26394a;border-color:#3b5368;color:#eef3f7;'],
    ['.st .mm-busy .mm-main:disabled', 'background:#2f7fc4;border-color:#4aa3f0;'],
    ['.st .mm-deck button.mm-hit', 'background:#24435f;border-color:#9fd0ff;'],
    ['.st .mm-deck button.mm-main.mm-hit', 'background:#4aa3f0;'],
    ['.st button:disabled .mm-i', 'opacity:.35;'],
    ['.st .mm-busy button:disabled .mm-i', 'opacity:1;'],
    ['.st .mm-deck button:disabled .mm-k', 'color:#6f8294;'],
    ['.st .mm-busy button:disabled .mm-k', 'color:#cfe0ee;'],
    // Icons.
    ['.mm-i', 'display:inline-block;position:relative;width:32px;height:32px;vertical-align:middle;'],
    ['.mm-i i,.mm-i b', 'position:absolute;display:block;'],
    ['.mm-main .mm-i', '-webkit-transform:scale(1.3);transform:scale(1.3);'],
    ['.mm-i-prev:before', shape + 'left:6px;top:7px;width:4px;height:18px;background:' + fg + ';'],
    ['.mm-i-prev:after', shape + 'left:10px;top:7px;' + tri('right', 15, 9)],
    ['.mm-i-next:before', shape + 'left:7px;top:7px;' + tri('left', 15, 9)],
    ['.mm-i-next:after', shape + 'left:22px;top:7px;width:4px;height:18px;background:' + fg + ';'],
    ['.mm-i-pp:before', shape + 'left:3px;top:7px;' + tri('left', 13, 9)],
    ['.mm-i-pp:after', shape + 'left:18px;top:7px;width:4px;height:18px;border-left:4px solid ' + fg + ';border-right:4px solid ' + fg + ';'],
    ...speaker,
    // Sound waves: two arcs drawn by the right border of rounded boxes.
    ['.mm-i-snd i', 'left:13px;top:11px;width:5px;height:10px;border-right:3px solid ' + fg + ';border-radius:0 8px 8px 0;'],
    ['.mm-i-snd b', 'left:17px;top:6px;width:8px;height:20px;border-right:3px solid ' + fg + ';border-radius:0 12px 12px 0;'],
    ['.mm-i-mute i,.mm-i-mute b', 'left:17px;top:15px;width:13px;height:3px;background:' + fg + ';'],
    ['.mm-i-mute i', turn(45)],
    ['.mm-i-mute b', turn(-45)],
    ['.mm-i-vdn i,.mm-i-vup i', 'left:18px;top:15px;width:11px;height:3px;background:' + fg + ';'],
    ['.mm-i-vup b', 'left:22px;top:11px;width:3px;height:11px;background:' + fg + ';'],
    ['.mm-i-src i', 'left:3px;top:9px;width:20px;height:3px;background:' + fg + ';'],
    ['.mm-i-src i:after', shape + 'left:18px;top:-5px;' + tri('left', 9, 6.5)],
    ['.mm-i-src b', 'left:9px;top:20px;width:20px;height:3px;background:' + fg + ';'],
    ['.mm-i-src b:after', shape + 'left:-7px;top:-5px;' + tri('right', 9, 6.5)]
]) +
// Too narrow for one row: transport keys on top, Source and volume underneath.
'@media screen and (max-width:639px){' + css([
    ['.mm-deck', 'height:auto;'],
    ['.mm-mid', 'display:block;margin-bottom:12px;'],
    ['.mm-side', 'position:static;display:inline-block;'],
    ['.mm-left', 'float:left;'],
    ['.mm-right', 'float:right;'],
    ['.mm-deck:after', 'content:"";display:block;clear:both;'],
    ['.st .mm-main', 'margin:0 16px;'],
    ['.st .mm-left .mm-pill', 'width:96px;'],
    ['.st .mm-acts .st-seg button', 'padding:0 8px;'],
    ['.st .mm-acts .st-live', 'padding:0 8px;'],
    ['.mm-art', 'width:64px;height:64px;line-height:64px;'],
    ['.mm-band', 'font-size:20px;'],
    ['.mm-play:after', 'left:24px;top:18px;border-left-width:22px;border-top-width:14px;border-bottom-width:14px;'],
    ['.mm-pause:after', 'left:21px;top:18px;width:6px;height:28px;border-left-width:8px;border-right-width:8px;'],
    ['.mm-stop:after', 'left:21px;top:21px;width:22px;height:22px;'],
    ['.mm-title', 'font-size:22px;line-height:28px;']
]) + '}' +
// NAC HD/WHD: more room, so bigger keys and type.
'@media screen and (min-width:1200px){' + css([
    ['.st .mm-acts .st-seg button,.st .mm-acts .st-live', 'height:52px;font-size:17px;'],
    ['.st .mm-acts .st-refresh', 'width:56px;height:52px;'],
    ['.mm-hero', 'margin-bottom:22px;padding:18px 22px;'],
    ['.mm-art', 'width:128px;height:128px;line-height:128px;font-size:36px;'],
    ['.mm-play:after', 'left:50px;top:40px;border-left-width:38px;border-top-width:24px;border-bottom-width:24px;'],
    ['.mm-pause:after', 'left:44px;top:40px;width:12px;height:48px;border-left-width:14px;border-right-width:14px;'],
    ['.mm-stop:after', 'left:45px;top:45px;width:38px;height:38px;'],
    ['.mm-art+.mm-info,.mm-art-btn+.mm-info', 'padding-left:22px;'],
    ['.mm-tag', 'font-size:16px;line-height:26px;padding:0 12px;'],
    ['.mm-big', 'font-size:56px;line-height:64px;'],
    ['.mm-title', 'font-size:34px;line-height:42px;'],
    ['.mm-line', 'font-size:22px;line-height:30px;'],
    ['.mm-track', 'font-size:16px;'],
    ['.mm-deck', 'height:124px;'],
    ['.mm-side', 'top:22px;'],
    ['.st .mm-round', 'width:100px;height:100px;border-radius:50px;'],
    ['.st .mm-main', 'width:124px;height:124px;margin:0 32px;border-radius:62px;'],
    ['.st .mm-pill', 'width:124px;height:80px;margin-left:10px;'],
    ['.st .mm-left .mm-pill', 'width:150px;'],
    ['.mm-pill .mm-i', 'margin-top:10px;'],
    ['.mm-k', 'font-size:15px;line-height:20px;'],
    ['.mm-round .mm-i', '-webkit-transform:scale(1.25);transform:scale(1.25);'],
    ['.mm-main .mm-i', '-webkit-transform:scale(1.6);transform:scale(1.6);']
]) + '}';
