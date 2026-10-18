// Telecoding additions to the Setup frame (.st bar, nav, rows, overlays and Scroller).
export default '.st .tc-hex{font-family:monospace;text-transform:uppercase;}' +
    '.tc-id{display:inline-block;margin-right:8px;padding:0 5px;border:1px solid #3b5368;border-radius:3px;' +
    'font:13px monospace;line-height:18px;color:#9fd0ff;vertical-align:2px;}' +
    '.st .tc-hit{background:#2a3a29;box-shadow:inset 4px 0 0 #6fd19a;}' +
    '.st .tc-file{width:250px;height:auto;padding:8px 0;border:0;background:transparent;font-size:14px;}' +
    '.st .tc-find{width:100%;margin:0 0 4px;}' +
    // Bridge log: plain text lines, wrapped so long replies stay readable without sideways scrolling.
    '.tc-log{padding:8px 12px;}' +
    '.tc-line{font:13px monospace;line-height:18px;color:#cfe0ee;white-space:pre-wrap;word-wrap:break-word;}' +
    '@media screen and (max-width:560px){.st .tc-file{width:100%;}}';
