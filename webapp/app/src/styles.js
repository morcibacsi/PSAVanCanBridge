// Base styles; every page uses the shared Setup frame (setup/styles.js) plus its own additions.
// Absolute positioning keeps navigation visible without flexbox or sticky support.
import setup from './setup/styles';
import dashboard from './dashboard/styles';
import telecoding from './telecoding/styles';
import multimedia from './multimedia/styles';
import home from './home/styles';

export default '.nac-app{position:absolute;top:0;right:0;bottom:0;left:0;' +
    'background:#17212b;color:white;font:18px sans-serif;padding:8px;box-sizing:border-box;' +
    'word-wrap:break-word;}' +
    '.nac-app .app-shell{position:relative;width:100%;height:100%;max-width:1200px;margin:0 auto;}' +
    '.nac-app button{display:inline-block;vertical-align:middle;font:18px sans-serif;color:white;max-width:100%;' +
    'box-sizing:border-box;}' +
    '.nac-app pre{white-space:pre-wrap;word-wrap:break-word;font:13px monospace;line-height:1.35;color:#cfe0ee;' +
    'background:#1e2c39;border:1px solid #2c3e4f;border-radius:8px;padding:8px 12px;margin:0 0 10px;}' +
    // A notice that needs an answer (a newer app, the NAC loader update): a dialog centred over the
    // dimmed app. Centred with a table cell (no flexbox or unprefixed transforms in the NAC's
    // WebKit). Sized for SD (800 x 363) too: two-thirds wide, 56 px buttons.
    '.nac-app .app-popup{position:absolute;top:0;left:0;display:table;width:100%;height:100%;z-index:50;' +
    'background:rgba(8,12,18,0.6);}' +
    '.nac-app .app-popup-cell{display:table-cell;vertical-align:middle;}' +
    '.nac-app .app-popup-box{width:66%;min-width:480px;max-width:800px;margin:0 auto;box-sizing:border-box;' +
    'background:#1e2c39;border:1px solid #4aa3f0;border-radius:12px;padding:22px 26px;' +
    'box-shadow:0 6px 30px rgba(0,0,0,0.6);text-align:center;}' +
    '.nac-app .app-popup-title{font-size:24px;line-height:30px;font-weight:bold;margin:0 0 10px;}' +
    '.nac-app .app-popup-text{font-size:18px;line-height:24px;color:#cfe0ee;margin:0 0 20px;}' +
    '.nac-app .app-popup-btns button{min-width:170px;height:56px;margin:0 8px;padding:0 24px;font-size:20px;' +
    'border:1px solid #3b5368;border-radius:8px;background:#24435f;}' +
    '.nac-app .app-popup-btns .app-popup-primary{background:#2f7fc4;border-color:#4aa3f0;}' +
    '.nac-app .app-popup-btns button:disabled{opacity:0.5;}' +
    // The NAC settings page (nac/NacFrame.jsx) covers the whole screen, past the app's padding.
    '.nac-app .app-nacpage{position:fixed;top:0;left:0;width:100%;height:100%;border:0;margin:0;z-index:60;' +
    'background:#17212b;}' +
    setup + dashboard + telecoding + multimedia + home;
