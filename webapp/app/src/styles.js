// Percentage columns, conservative media queries and measured whole-card paging.
// Absolute positioning keeps navigation visible without flexbox or sticky support.
import setup from './setup/styles';
import dashboard from './dashboard/styles';
import telecoding from './telecoding/styles';
import multimedia from './multimedia/styles';

export default '.nac-app{position:absolute;top:0;right:0;bottom:0;left:0;' +
    'background:#17212b;color:white;font:18px sans-serif;padding:8px;box-sizing:border-box;' +
    'word-wrap:break-word;}' +
    '.nac-app .app-shell{position:relative;width:100%;height:100%;max-width:1200px;margin:0 auto;}' +
    '.nac-app .app-header{position:absolute;top:0;left:0;right:0;height:56px;' +
    'border-bottom:1px solid #536a80;box-sizing:border-box;}' +
    '.nac-app main{position:absolute;top:64px;bottom:0;left:0;right:0;overflow:hidden;}' +
    '.nac-app main.page-only{top:0;}' +
    '.nac-app .app-badge{display:inline-block;vertical-align:middle;font-weight:bold;' +
    'font-size:16px;color:#b6d5ec;padding:8px 12px 8px 0;}' +
    '.nac-app h1{font-size:26px;margin:0 0 8px;}' +
    '.nac-app h2{font-size:20px;margin:0 0 8px;}' +
    '.nac-app p{line-height:1.35;margin:8px 0;}' +
    '.nac-app .app-panel{background:#223241;border:1px solid #536a80;padding:10px;margin:0 0 8px;' +
    'box-sizing:border-box;}' +
    '.nac-app .home-tools,.nac-app .diagnostics-columns,.nac-app .status-cards{font-size:0;}' +
    '.nac-app .home-tool,.nac-app .diagnostics-tools,.nac-app .diagnostics-details,.nac-app .status-card{' +
    'display:inline-block;vertical-align:top;font-size:18px;box-sizing:border-box;max-width:100%;}' +
    '.nac-app .home-tool,.nac-app .status-card{width:33.33%;min-width:240px;padding-right:8px;}' +
    '.nac-app .home-tool{width:33.33%;}' +
    '.nac-app .home-tool button{width:100%;margin:0;}' +
    '.nac-app .home-tool p{font-size:14px;margin:4px 0 0;}' +
    '.nac-app .status-toolbar span{display:inline-block;vertical-align:middle;margin:4px 8px;}' +
    '.nac-app .status-value{font-size:24px;font-weight:bold;margin:6px 0;}' +
    '.nac-app .status-unavailable,.nac-app .status-unread{color:#c4d1dc;}' +
    '.nac-app .status-error,.nac-app .status-invalid{color:#ffd29e;}' +
    '.nac-app .diagnostics-tools{width:66%;min-width:500px;padding-right:8px;}' +
    '.nac-app .diagnostics-details{width:34%;min-width:260px;}' +
    '.nac-app button,.nac-app select{display:inline-block;vertical-align:middle;font:18px sans-serif;' +
    'padding:8px 10px;margin:2px;min-height:44px;max-width:100%;box-sizing:border-box;}' +
    '.nac-app button{color:white;background:#305778;border:1px solid #77a0bf;}' +
    '.nac-app button:disabled{background:#3b4651;color:#a9b5c0;}' +
    '.nac-app label{display:block;margin:0 0 6px;}' +
    '.nac-app pre{white-space:pre-wrap;word-wrap:break-word;font:14px monospace;' +
    'line-height:1.35;border:1px solid #536a80;padding:8px;margin:8px 0 0;}' +
    '.nac-app .app-muted{font-size:14px;color:#c4d1dc;}' +
    '.nac-app .report-status{border-top:1px solid #536a80;padding-top:4px;}' +
    '.nac-app .tap-panel{position:relative;width:100%;height:100%;}' +
    '.nac-app .tap-body{position:absolute;top:0;left:0;right:0;bottom:0;overflow:hidden;}' +
    '.nac-app .tap-paged>.tap-body{bottom:48px;}' +
    '.nac-app .tap-controls{position:absolute;bottom:0;left:0;right:0;height:44px;}' +
    '.nac-app .tap-controls button{' +
    'display:inline-block;width:50%;height:44px;font-size:14px;text-align:center;padding:4px;margin:0;}' +
    '.nac-app .tap-compact.tap-paged>.tap-body{right:104px;bottom:0;}' +
    '.nac-app .tap-compact>.tap-controls{left:auto;top:0;width:104px;}' +
    '.nac-app .tap-choice{display:inline-block;width:100%;vertical-align:middle;}' +
    '.nac-app .tap-choice>button{width:15%;padding:4px;margin:0;}' +
    '.nac-app .tap-choice>select{width:70%;margin:0;}' + setup + dashboard + telecoding + multimedia;
