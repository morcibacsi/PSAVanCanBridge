// Multimedia additions to the Setup frame. Block, inline-block and table layout only.
const shape = 'content:"";position:absolute;';
export default '.mm-top{margin:0 0 10px;font-size:0;}' +
    '.mm-live{float:right;font-size:15px;line-height:40px;color:#9fb2c3;}' +
    '.st .mm-live .st-sw{margin-left:10px;}' +
    '.mm-hero{display:block;overflow:hidden;box-sizing:border-box;margin:0 0 10px;padding:14px 16px;background:#1e2c39;' +
    'border:1px solid #2c3e4f;border-radius:8px;box-shadow:inset 0 3px 0 #2f7fc4;}' +
    '.mm-icon{float:left;position:relative;width:64px;height:64px;}' +
    '.mm-icon:before{' + shape + 'left:0;top:0;width:64px;height:64px;border-radius:32px;background:#2f7fc4;}' +
    '.mm-stop:before{background:#3a4b5b;}' +
    '.mm-play:after{' + shape + 'left:25px;top:18px;border-left:20px solid #fff;border-top:14px solid transparent;' +
    'border-bottom:14px solid transparent;}' +
    '.mm-pause:after{' + shape + 'left:22px;top:19px;width:6px;height:26px;border-left:7px solid #fff;border-right:7px solid #fff;}' +
    '.mm-stop:after{' + shape + 'left:22px;top:22px;width:20px;height:20px;background:#dfe7ee;}' +
    '.mm-icon+.mm-info{overflow:hidden;padding-left:16px;}' +
    '.mm-tags{display:block;font-size:0;}' +
    '.mm-tag{display:inline-block;margin:0 6px 6px 0;padding:0 8px;border:1px solid #3b5368;border-radius:12px;' +
    'font-size:12px;line-height:20px;color:#9fb2c3;}' +
    '.mm-tag.mm-on{border-color:#4aa3f0;color:#9fd0ff;}' +
    '.mm-big{display:block;font-size:40px;line-height:48px;font-weight:bold;}' +
    '.mm-title{display:block;font-size:22px;line-height:28px;font-weight:bold;}' +
    '.mm-line{display:block;font-size:15px;line-height:21px;color:#cfe0ee;}' +
    '.mm-dim{color:#9fb2c3;}' +
    '.mm-track{display:block;margin-top:6px;font-size:13px;color:#9fb2c3;}' +
    '.st .mm-unavailable,.st .mm-empty{color:#6f8294;}' +
    '.st .mm-invalid,.st .mm-error{color:#f2c46b;}';
