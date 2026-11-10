// Setup styles: block, inline-block and table layout only (no flexbox, grid or CSS variables),
// so QtWebKit 5.x on the NAC renders the same layout as desktop and phone browsers.
// Appended after the base styles, so equal-specificity rules here win; the .st/.sc
// class names are only used inside Setup.
function css(rules) {
    return rules.map(rule => rule[0] + '{' + rule[1] + '}').join('');
}
const chevron = 'content:"";position:absolute;width:10px;height:10px;border-top:3px solid #9fb2c3;border-right:3px solid #9fb2c3;';
const turn = deg => '-webkit-transform:rotate(' + deg + 'deg);transform:rotate(' + deg + 'deg);';

export default css([
    ['.st', 'position:absolute;top:0;right:0;bottom:0;left:0;font-size:16px;color:#eef3f7;'],
    ['.st button', 'height:44px;min-height:0;margin:0;padding:0 14px;font-size:16px;border-radius:6px;' +
        'background:#26394a;border:1px solid #3b5368;color:#eef3f7;vertical-align:middle;'],
    ['.st button:disabled', 'background:#1c2731;border-color:#2c3a47;color:#6f8294;'],
    ['.st .st-primary', 'background:#2f7fc4;border-color:#4aa3f0;font-weight:bold;'],
    ['.st input,.st textarea', 'font:16px sans-serif;color:#eef3f7;background:#0f171f;border:1px solid #3b5368;' +
        'border-radius:6px;box-sizing:border-box;vertical-align:middle;'],
    ['.st input', 'height:44px;padding:0 10px;'],
    ['.st textarea', 'width:100%;font:13px monospace;line-height:17px;padding:8px;resize:none;overflow:hidden;'],
    // Top bar: floats around an overflow:hidden title block, so long titles ellipsize.
    ['.st-bar', 'position:absolute;top:0;left:0;right:0;height:52px;border-bottom:1px solid #2c3e4f;'],
    ['.st .st-back', 'float:left;position:relative;width:48px;margin:2px 10px 0 0;padding:0;'],
    ['.st-back:after', chevron + 'left:19px;top:15px;border-color:#eef3f7;' + turn(-135)],
    ['.st-back:disabled:after', 'border-color:#4b5b6a;'],
    ['.st-acts', 'float:right;margin-top:2px;white-space:nowrap;'],
    ['.st-acts button', 'margin-left:8px;'],
    ['.st .st-chip', 'background:transparent;border-color:#4aa3f0;color:#9fd0ff;font-size:14px;padding:0 12px;'],
    ['.st .st-chip.st-bad', 'border-color:#ff8a80;color:#ffb3ad;'],
    // Live switch: a dot that turns green while the page polls.
    ['.st .st-live', 'padding:0 12px 0 10px;font-size:15px;color:#9fb2c3;background:#1a2632;'],
    ['.st-live:before', 'content:"";display:inline-block;width:10px;height:10px;margin-right:7px;border-radius:5px;' +
        'background:#4b5b6a;vertical-align:0;'],
    ['.st .st-live.on', 'color:#9fd0ff;border-color:#4aa3f0;'],
    ['.st-live.on:before', 'background:#6fd19a;'],
    // Icon Refresh: an open ring with an arrow head, drawn in a 32 × 32 box.
    ['.st .st-refresh', 'width:48px;padding:0;'],
    ['.st-i-refresh', 'display:inline-block;position:relative;width:32px;height:32px;vertical-align:middle;'],
    ['.st-i-refresh:before', 'content:"";position:absolute;left:7px;top:7px;width:12px;height:12px;' +
        'border:3px solid #eef3f7;border-right-color:transparent;border-radius:9px;'],
    ['.st-i-refresh:after', 'content:"";position:absolute;left:18px;top:8px;width:0;height:0;border-top:8px solid #eef3f7;' +
        'border-left:5px solid transparent;border-right:5px solid transparent;'],
    ['.st button:disabled .st-i-refresh', 'opacity:.35;'],
    ['.st-head', 'overflow:hidden;padding-top:3px;'],
    ['.st .st-title', 'font-size:20px;line-height:24px;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'],
    ['.st-sub', 'font-size:13px;line-height:18px;color:#9fb2c3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'],
    ['.st-sub.st-ok', 'color:#6fd19a;'],
    ['.st-sub.st-error,.st .st-bad', 'color:#ff8a80;'],
    ['.st-side', 'position:absolute;top:60px;bottom:0;left:0;width:272px;'],
    ['.st-main', 'position:absolute;top:60px;bottom:0;left:0;right:0;'],
    ['.st-wide .st-main', 'left:284px;'],
    // Scroller: native scrolling plus a tap rail for swipe-less screens.
    ['.sc', 'position:absolute;top:0;right:0;bottom:0;left:0;'],
    ['.sc-body', 'position:absolute;top:0;right:0;bottom:0;left:0;overflow-x:hidden;overflow-y:auto;' +
        '-webkit-overflow-scrolling:touch;scrollbar-width:none;'],
    ['.sc-paged>.sc-body', 'right:60px;'],
    // The rail replaces the native scrollbar; wheel, touch and keyboard scrolling still work.
    ['.sc-body::-webkit-scrollbar', 'display:none;'],
    ['.sc-rail', 'position:absolute;top:0;right:0;bottom:0;width:52px;'],
    ['.st .sc-rail button', 'position:absolute;left:0;width:52px;height:49%;padding:0;'],
    ['.st .sc-rail .sc-down', 'bottom:0;'],
    ['.sc-rail button:after', 'content:"";position:absolute;left:17px;top:50%;width:0;height:0;' +
        'border-left:9px solid transparent;border-right:9px solid transparent;'],
    ['.sc-up:after', 'margin-top:-7px;border-bottom:12px solid #eef3f7;'],
    ['.sc-down:after', 'margin-top:-5px;border-top:12px solid #eef3f7;'],
    ['.sc-up:disabled:after', 'border-bottom-color:#4b5b6a;'],
    ['.sc-down:disabled:after', 'border-top-color:#4b5b6a;'],
    // Section list: sidebar on wide screens, list or two-column grid on narrow ones.
    ['.st-nav', 'font-size:0;'],
    ['.st .st-item', 'display:block;position:relative;width:100%;height:auto;min-height:60px;margin:0 0 6px;' +
        'padding:8px 34px 8px 14px;text-align:left;background:#1e2c39;border-color:#2c3e4f;border-radius:8px;'],
    ['.st .st-item.on', 'background:#24435f;border-color:#4aa3f0;'],
    ['.st-item:after,.st-pick:after', chevron + 'right:16px;top:50%;margin-top:-6px;' + turn(45)],
    ['.st-ititle', 'display:block;font-size:17px;font-weight:bold;line-height:22px;'],
    ['.st-isum', 'display:block;font-size:13px;line-height:18px;color:#9fb2c3;font-weight:normal;' +
        'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'],
    ['.st-dot', 'display:inline-block;min-width:20px;height:20px;margin-left:8px;padding:0 5px;border-radius:10px;' +
        'box-sizing:border-box;background:#4aa3f0;color:#0d1a26;font-size:12px;line-height:20px;text-align:center;vertical-align:2px;'],
    ['.st .st-dot.st-bad', 'background:#ff8a80;color:#2a0d0b;'],
    // Setting rows: label and help on the left, control on the right.
    ['.st-desc', 'font-size:14px;line-height:19px;color:#9fb2c3;margin:2px 4px 10px;'],
    // Small uppercase heading between groups on a page.
    ['.st .st-sec', 'font-size:13px;line-height:18px;letter-spacing:1px;text-transform:uppercase;color:#9fb2c3;margin:14px 4px 8px;'],
    ['.st-card', 'background:#1e2c39;border:1px solid #2c3e4f;border-radius:8px;margin:0 0 10px;overflow:hidden;'],
    ['.st-row', 'display:table;width:100%;height:58px;border-top:1px solid #2c3e4f;box-sizing:border-box;'],
    ['.st-row:first-child', 'border-top:0;'],
    ['.st-txt', 'display:table-cell;vertical-align:middle;padding:8px 12px 8px 16px;'],
    ['.st-ctl', 'display:table-cell;vertical-align:middle;width:1%;padding:6px 10px 6px 0;text-align:right;white-space:nowrap;'],
    ['.st-indent .st-txt', 'padding-left:36px;'],
    ['.st-lbl', 'display:block;line-height:20px;'],
    ['.st-tip', 'display:block;margin-top:2px;font-size:13px;line-height:17px;color:#9fb2c3;'],
    ['.st-changed', 'box-shadow:inset 4px 0 0 #4aa3f0;'],
    ['.st-tap', 'cursor:pointer;'],
    ['.st-val', 'font-size:15px;color:#cfe0ee;'],
    // The firmware file input is opened by its Update button.
    ['.st-file', 'display:none;'],
    // Native reading states (Value): missing values are muted, failures amber.
    ['.st .v-unavailable,.st .v-empty,.st .v-unread', 'color:#6f8294;'],
    ['.st .v-invalid,.st .v-error', 'color:#f2c46b;'],
    ['.st .st-sw', 'position:relative;width:56px;height:32px;padding:0;border:0;border-radius:16px;background:#3a4b5b;'],
    ['.st-sw:after', 'content:"";position:absolute;top:3px;left:3px;width:26px;height:26px;border-radius:13px;background:#dfe7ee;'],
    ['.st .st-sw.on', 'background:#2f7fc4;'],
    ['.st-sw.on:after', 'left:27px;background:#fff;'],
    ['.st-seg,.st-step,.st-pair', 'display:inline-block;white-space:nowrap;font-size:0;'],
    ['.st .st-seg button', 'min-width:64px;height:40px;margin:0 0 0 -1px;padding:0 12px;font-size:15px;border-radius:0;background:#1a2632;'],
    ['.st .st-seg button:first-child', 'margin-left:0;border-radius:6px 0 0 6px;'],
    ['.st .st-seg button:last-child', 'border-radius:0 6px 6px 0;'],
    ['.st .st-seg button.on', 'position:relative;background:#2f7fc4;border-color:#4aa3f0;font-weight:bold;'],
    ['.st .st-pick', 'position:relative;min-width:170px;padding-right:38px;text-align:left;'],
    ['.st .st-step button', 'width:46px;padding:0;font-size:22px;'],
    ['.st .st-step input', 'width:72px;margin:0 6px;text-align:center;'],
    ['.st .st-in', 'width:250px;'],
    ['.st .st-vin', 'font-family:monospace;letter-spacing:1px;text-transform:uppercase;'],
    ['.st .st-pair button', 'margin-left:8px;'],
    ['.st .st-learn', 'display:inline-block;margin-left:8px;'],
    ['.st .st-time', 'width:190px;'],
    // Overlay views: option picker, review, confirmations, backup.
    ['.st-msg', 'margin:4px 4px 12px;line-height:22px;'],
    ['.st-opts', 'font-size:0;'],
    ['.st .st-opt', 'display:inline-block;width:32%;height:52px;margin:0 1% 8px 0;padding:0 14px;text-align:left;'],
    ['.st .st-opt.on', 'background:#2f7fc4;border-color:#4aa3f0;font-weight:bold;'],
    ['.st-btns', 'margin:12px 0 4px;'],
    ['.st-btns button', 'margin:0 8px 8px 0;'],
    // NAC app section: wrapped monospace URLs and the job progress bar.
    ['.st .na-url', 'display:block;margin-top:4px;font:13px monospace;line-height:17px;color:#cfe0ee;word-wrap:break-word;word-break:break-all;'],
    ['.st .na-ok', 'color:#6fd19a;'],
    ['.na-prog', 'background:#1e2c39;border:1px solid #2c3e4f;border-radius:8px;padding:12px 16px;margin:0 0 10px;'],
    ['.na-bar', 'height:18px;margin:8px 4px;background:#0f171f;border:1px solid #3b5368;border-radius:9px;overflow:hidden;'],
    ['.na-fill', 'display:block;height:18px;background:#2f7fc4;'],
    ['.st .na-step', 'font-size:20px;font-weight:bold;'],
    // With-loader mode: the guided three-step list.
    ['.na-steps', 'margin:4px 0 10px;'],
    ['.na-s', 'border:1px solid #2c3e4f;border-radius:8px;padding:10px 14px;margin:0 0 8px;background:#1b2834;'],
    ['.na-s.na-active', 'border-color:#4aa3f0;background:#1e2c39;'],
    ['.na-s.na-todo', 'opacity:0.6;'],
    ['.na-s-head', 'display:block;'],
    ['.na-s-mark', 'display:inline-block;width:24px;font-weight:bold;'],
    ['.na-s.na-done .na-s-mark', 'color:#6fd19a;'],
    ['.na-s-title', 'font-weight:bold;'],
    ['.na-s-state', 'display:inline-block;margin-left:8px;color:#9fb6cc;font-weight:normal;'],
    ['.na-s-note', 'display:block;margin:6px 0 0 24px;line-height:19px;color:#cfe0ee;'],
    ['.na-s-act', 'margin:8px 0 0 24px;'],
    ['.st .na-link', 'display:inline-block;margin-left:10px;min-height:0;padding:2px 8px;font-size:14px;background:transparent;border:1px solid #3b5368;']
]) +
// Narrow screens without the sidebar: two-column section grid where it fits (NAC SD).
'@media screen and (min-width:600px){' + css([
    ['.st-grid .st-item', 'display:inline-block;width:49%;margin-right:1%;vertical-align:top;']
]) + '}' +
// Phones: controls that need width move under their label.
'@media screen and (max-width:560px){' + css([
    ['.st-stack,.st-stack .st-txt,.st-stack .st-ctl', 'display:block;width:auto;height:auto;'],
    ['.st-stack .st-ctl', 'padding:0 12px 10px 16px;text-align:left;white-space:normal;'],
    ['.st .st-stack .st-in,.st .st-stack .st-pick', 'width:100%;'],
    ['.st-stack .st-seg', 'display:block;'],
    ['.st .st-stack .st-seg button', 'width:50%;min-width:0;padding:0 4px;'],
    ['.st .st-stack .st-seg3 button', 'width:33.3%;'],
    ['.st .st-stack .st-seg4 button', 'width:25%;'],
    ['.st .st-time', 'width:60%;'],
    ['.st .st-opt', 'width:49%;'],
    ['.st .st-chip,.st .st-live', 'padding:0 8px;']
]) + '}' +
// NAC HD/WHD (1280 px wide): larger back button, titles and section entries. Seven
// entries still fit the sidebar at 1280 × 582 without the tap rail.
'@media screen and (min-width:1200px){' + css([
    ['.st-bar', 'height:64px;'],
    ['.st .st-back', 'width:64px;height:56px;margin:3px 12px 0 0;'],
    ['.st-back:after', 'left:26px;top:20px;width:13px;height:13px;'],
    ['.st-acts', 'margin-top:6px;'],
    ['.st-head', 'padding-top:5px;'],
    ['.st .st-title', 'font-size:24px;line-height:30px;'],
    ['.st-sub', 'font-size:15px;line-height:20px;'],
    ['.st-side,.st-main', 'top:72px;'],
    ['.st-side', 'width:300px;'],
    ['.st-wide .st-main', 'left:312px;'],
    ['.st .st-item', 'min-height:64px;margin-bottom:5px;padding:8px 38px 8px 16px;'],
    ['.st-ititle', 'font-size:20px;line-height:26px;'],
    ['.st-isum', 'font-size:15px;line-height:20px;']
]) + '}';
