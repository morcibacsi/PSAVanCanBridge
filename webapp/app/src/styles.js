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
    // A transient notice (e.g. the NAC loader auto-update) over the bottom of the app.
    '.nac-app .app-toast{position:absolute;left:8px;right:8px;bottom:8px;z-index:50;' +
    'background:#1e2c39;border:1px solid #3b5368;border-radius:8px;padding:10px 14px;line-height:22px;' +
    'box-shadow:0 2px 10px rgba(0,0,0,0.4);}' +
    '.nac-app .app-toast button{margin-left:12px;padding:4px 12px;border:1px solid #3b5368;border-radius:6px;' +
    'background:#24435f;}' +
    setup + dashboard + telecoding + multimedia + home;
