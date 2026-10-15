// Percentage columns, conservative media queries and measured whole-card paging.
// Absolute positioning keeps navigation visible without flexbox or sticky support.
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
    '.nac-app .setup-shell>.app-header{height:40px;}' +
    '.nac-app .setup-shell>.app-header button{min-height:36px;height:36px;font-size:16px;padding:4px 10px;margin:0;}' +
    '.nac-app .setup-shell>main{top:46px;}' +
    '.nac-app .setup-page{position:relative;height:100%;}' +
    '.nac-app .setup-heading h1{display:inline-block;font-size:22px;vertical-align:middle;margin:0 12px 0 0;}' +
    '.nac-app .setup-heading span{display:inline-block;font-size:14px;margin-right:10px;}' +
    '.nac-app .setup-sample{color:#ffd29e;border:1px solid #a38b68;padding:4px;}' +
    '.nac-app .setup-screen{position:absolute;top:32px;bottom:68px;left:0;right:0;padding:6px;overflow:hidden;' +
    'box-sizing:border-box;background:#223241;border:1px solid #536a80;}' +
    '.nac-app .setup-menu{font-size:0;}' +
    '.nac-app .setup-menu button{width:49%;height:54px;vertical-align:top;margin:0 1% 4px 0;padding:4px;}' +
    '.nac-app .setup-page button,.nac-app .setup-page select{min-height:36px;height:36px;font-size:16px;padding:4px 6px;}' +
    '.nac-app .setup-step-controls{position:absolute;left:0;right:0;bottom:30px;height:36px;font-size:0;text-align:center;}' +
    '.nac-app .setup-step-controls button{width:20%;height:36px;margin:0;font-size:14px;padding:4px;}' +
    '.nac-app .setup-step-controls span{display:inline-block;width:20%;font-size:16px;vertical-align:middle;}' +
    '.nac-app .setup-feedback{position:absolute;left:0;right:0;bottom:0;height:28px;border-top:1px solid #536a80;}' +
    '.nac-app .setup-feedback p{position:absolute;left:0;right:88px;top:0;margin:0;line-height:28px;' +
    'font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '.nac-app .setup-feedback button{position:absolute;right:0;top:0;width:80px;height:28px;min-height:28px;margin:0;font-size:14px;}' +
    '.nac-app .setup-explanation{white-space:pre-wrap;font-size:18px;line-height:22px;margin:0;}' +
    '.nac-app .setup-fields{font-size:0;}' +
    '.nac-app .setup-field-cell{display:inline-block;vertical-align:top;height:88px;padding:0 8px 4px 0;box-sizing:border-box;font-size:16px;}' +
    '.nac-app .setup-field{position:relative;margin:0;padding:0;}' +
    '.nac-app .setup-label{display:block;font-size:16px;font-weight:bold;height:36px;line-height:18px;margin:0 34px 2px 0;}' +
    '.nac-app .setup-page .setup-field-help{position:absolute;right:0;top:0;width:30px;min-height:30px;height:30px;margin:0;padding:0;}' +
    '.nac-app .setup-screen input,.nac-app .setup-screen textarea{font:16px sans-serif;padding:4px;' +
    'width:100%;height:36px;box-sizing:border-box;}' +
    '.nac-app .setup-screen .app-muted{margin:4px 0;font-size:14px;}' +
    '.nac-app .setup-screen h2{font-size:20px;margin:0 0 4px;}' +
    '.nac-app .setup-toggle{display:block;line-height:36px;}' +
    '.nac-app .setup-toggle input{width:28px;height:28px;vertical-align:middle;margin:0 12px 0 0;}' +
    '.nac-app .setup-array{font-size:0;}' +
    '.nac-app .setup-array label{display:inline-block;width:25%;padding-right:6px;font-size:12px;box-sizing:border-box;}' +
    '.nac-app .setup-array input{height:30px;}' +
    '.nac-app .setup-json-editor{position:relative;height:100%;padding-bottom:40px;box-sizing:border-box;}' +
    '.nac-app .setup-json-editor textarea{height:100%;min-height:36px;padding:4px;font:14px monospace;overflow:hidden;}' +
    '.nac-app .setup-json-actions{position:absolute;bottom:0;left:0;right:0;font-size:0;}' +
    '.nac-app .setup-json-actions button{width:25%;height:36px;margin:2px 0 0;font-size:14px;padding:4px;}' +
    '.nac-app .setup-sidebar{display:none;}' +
    '@media screen and (min-width:1000px) and (min-height:540px){' +
    '.nac-app .setup-sidebar{display:block;position:absolute;top:32px;bottom:30px;left:0;width:180px;}' +
    '.nac-app .setup-sidebar button{display:block;width:100%;margin:0 0 3px;text-align:left;font-size:14px;}' +
    '.nac-app .setup-sidebar button[aria-current=page]{background:#517f9f;border-color:white;}' +
    '.nac-app .setup-screen,.nac-app .setup-step-controls{left:188px;}' +
    '.nac-app .setup-selecting .setup-sidebar{display:none;}' +
    '.nac-app .setup-selecting .setup-screen,.nac-app .setup-selecting .setup-step-controls{left:0;}' +
    '}' +
    '.nac-app .dashboard-page{position:relative;height:100%;}' +
    '.nac-app .dashboard-heading h1{display:inline-block;font-size:22px;margin:0 12px 0 0;vertical-align:middle;}' +
    '.nac-app .dashboard-heading span{display:inline-block;font-size:14px;margin-right:10px;}' +
    '.nac-app .dashboard-sample{color:#ffd29e;border:1px solid #a38b68;padding:3px;}' +
    '.nac-app .dashboard-tabs{position:absolute;top:30px;left:0;right:0;font-size:0;}' +
    '.nac-app .dashboard-page button{height:36px;min-height:36px;margin:0;padding:4px;font-size:14px;}' +
    '.nac-app .dashboard-tabs button{width:16.66%;}' +
    '.nac-app .dashboard-tabs button[aria-current=page]{background:#517f9f;border-color:white;}' +
    '.nac-app .dashboard-status{position:absolute;top:67px;left:0;right:0;font-size:0;}' +
    '.nac-app .dashboard-status span{display:inline-block;width:25%;font-size:13px;line-height:22px;}' +
    '.nac-app .dashboard-screen{position:absolute;top:92px;bottom:40px;left:0;right:0;font-size:0;overflow:hidden;}' +
    '.nac-app .dashboard-cell{display:inline-block;vertical-align:top;height:84px;padding:0 6px 6px 0;box-sizing:border-box;}' +
    '.nac-app .dashboard-card{height:100%;padding:4px;border:1px solid #536a80;background:#223241;box-sizing:border-box;}' +
    '.nac-app .dashboard-label{font-size:14px;line-height:15px;height:30px;}' +
    '.nac-app .dashboard-value{font-size:20px;line-height:24px;font-weight:bold;}' +
    '.nac-app .dashboard-text-value{font-size:16px;}' +
    '.nac-app .dashboard-unit{font-size:12px;line-height:14px;color:#c4d1dc;}' +
    '.nac-app .dashboard-unavailable{font-size:16px;color:#c4d1dc;}' +
    '.nac-app .dashboard-warning{background:#41361b;border-color:#d4af54;}' +
    '.nac-app .dashboard-critical{background:#4b2426;border-color:#e68080;}' +
    '.nac-app .dashboard-normal{border-color:#70c89a;}' +
    '.nac-app .dashboard-cold{border-color:#77c8f2;}' +
    '.nac-app .dashboard-controls{position:absolute;bottom:0;left:0;right:0;font-size:0;}' +
    '.nac-app .dashboard-controls button{width:17%;}' +
    '.nac-app .dashboard-controls span{display:inline-block;width:49%;font-size:14px;text-align:center;vertical-align:middle;}' +
    '.nac-app .dashboard-with-delete span{width:32%;}' +
    '.nac-app .telecoding-page{position:relative;height:100%;}' +
    '.nac-app .telecoding-heading h1{display:inline-block;font-size:22px;margin:0 12px 0 0;}' +
    '.nac-app .telecoding-heading span{font-size:14px;color:#ffd29e;}' +
    '.nac-app .telecoding-page button,.nac-app .telecoding-page select{min-height:36px;height:36px;font-size:14px;margin:0;padding:4px;}' +
    '.nac-app .telecoding-toolbar{position:absolute;top:30px;left:0;right:0;font-size:0;}' +
    '.nac-app .telecoding-toolbar button{width:25%;}' +
    '.nac-app .telecoding-body{position:absolute;top:68px;bottom:68px;left:0;right:0;overflow:hidden;font-size:16px;}' +
    '.nac-app .telecoding-body input,.nac-app .telecoding-body textarea{font:16px sans-serif;height:36px;width:100%;box-sizing:border-box;padding:4px;}' +
    '.nac-app .telecoding-definition p{font-size:14px;margin:4px 0;}' +
    '.nac-app .telecoding-zone-cell{display:inline-block;vertical-align:top;height:60px;padding:0 6px 4px 0;box-sizing:border-box;}' +
    '.nac-app .telecoding-zone-cell button{height:56px;width:100%;text-align:left;word-wrap:break-word;}' +
    '.nac-app .telecoding-fields{position:absolute;top:20px;left:0;right:0;bottom:0;font-size:0;}' +
    '.nac-app .telecoding-page .telecoding-zone-title{font-size:13px;line-height:18px;height:20px;min-height:20px;padding:0 4px;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '.nac-app .telecoding-field-cell{display:inline-block;vertical-align:top;height:72px;padding:0 8px 4px 0;box-sizing:border-box;font-size:14px;}' +
    '.nac-app .telecoding-field{position:relative;}' +
    '.nac-app .telecoding-field>label{height:30px;line-height:15px;overflow:hidden;margin:0 34px 2px 0;}' +
    '.nac-app .telecoding-page .telecoding-help{position:absolute;right:0;top:0;width:30px;height:30px;min-height:30px;}' +
    '.nac-app .telecoding-field .telecoding-toggle{height:36px;line-height:36px;margin:0;}' +
    '.nac-app .telecoding-toggle input{width:26px;height:26px;vertical-align:middle;margin:0 8px 0 0;}' +
    '.nac-app .telecoding-input{font-size:0;}' +
    '.nac-app .telecoding-input input{width:80%;vertical-align:middle;}' +
    '.nac-app .telecoding-input button{width:20%;}' +
    '.nac-app .telecoding-raw{position:relative;height:100%;padding:24px 0 40px;box-sizing:border-box;}' +
    '.nac-app .telecoding-raw>label{position:absolute;top:0;left:0;font-size:14px;}' +
    '.nac-app .telecoding-raw textarea{height:100%;resize:none;overflow:hidden;font:14px monospace;}' +
    '.nac-app .telecoding-raw>div{position:absolute;bottom:0;left:0;right:0;font-size:0;}' +
    '.nac-app .telecoding-raw button{width:25%;}' +
    '.nac-app .telecoding-details{white-space:pre-wrap;font-size:16px;line-height:22px;margin:0;}' +
    '.nac-app .telecoding-controls{position:absolute;bottom:30px;left:0;right:0;font-size:0;}' +
    '.nac-app .telecoding-controls button,.nac-app .telecoding-controls span{display:inline-block;width:20%;vertical-align:middle;}' +
    '.nac-app .telecoding-controls span{font-size:14px;text-align:center;}' +
    '.nac-app .telecoding-status{position:absolute;bottom:0;left:0;right:0;height:28px;}' +
    '.nac-app .telecoding-status>span{position:absolute;top:0;left:0;right:90px;font-size:13px;line-height:28px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '.nac-app .telecoding-status button{position:absolute;right:0;top:0;min-height:28px;height:28px;width:80px;}' +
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
    '.nac-app .tap-choice>select{width:70%;margin:0;}';
