import {Frame, Button} from '../components/ui';

// The fourth value: the tool works only with the bridge (no NAC-side source for it). Dashboard
// falls back to the NAC's own CAN (car/nacCarState.js), Multimedia to the NAC's native getters.
const TOOLS = [
    ['dashboard', 'Dashboard', 'Live car state and fuel history.', false],
    ['multimedia', 'Multimedia', 'Now playing: media or radio.', false],
    ['setup', 'Setup', 'Bridge settings.', true],
    ['telecoding', 'Telecoding', 'Read, edit and write ECU zones.', true]
];
export const NEEDS_BRIDGE = 'Needs the bridge, which can\'t be reached.';

// Home: the four tools as large tiles filling the screen (2 × 2, one column on phones; see
// home/styles.js). Reload app sits in the top bar; Car status and Diagnostics open from it.
// offline: the bridge can't be reached, so the tools that need it are disabled.
// nac: {title, busy, problem, onOpen} when the NAC app service has a NAC settings page (App.jsx):
// a button next to Reload app; it needs only the NAC, so it stays while the bridge is offline.
export default function HomePage({open, preview, offline, nac}) {
    const status = nac && nac.problem ? nac.problem : preview ? 'PC preview · no device connection' :
        offline ? 'Bridge not reachable · Setup and Telecoding need it' : 'Choose a tool';
    const actions = [<Button key="reload" onClick={() => open('reload')}>Reload app</Button>];
    if (nac) {
        actions.unshift(<Button key="nac" disabled={nac.busy} onClick={nac.onOpen}>
            {nac.busy ? 'Opening...' : nac.title}</Button>);
    }
    return <Frame mods="hm" label="Home" title="PSA VAN-CAN Bridge tools" status={status}
        kind={nac && nac.problem ? 'error' : ''} actions={actions}>
        <nav className="hm-tiles" aria-label="Tools">{TOOLS.map((tool, index) =>
            <div key={tool[0]} className={'hm-cell hm-c' + index}>
                <button type="button" className={'hm-tile hm-' + tool[0]} data-key={tool[0]}
                    disabled={offline && tool[3]} onClick={() => open(tool[0])}>
                    <span className="hm-in"><span className="hm-mid">
                        <span className="hm-icon" aria-hidden="true" />
                        <span className="hm-txt"><span className="st-ititle">{tool[1]}</span>
                            <span className="st-isum">{offline && tool[3] ? NEEDS_BRIDGE : tool[2]}</span></span>
                    </span></span>
                </button>
            </div>)}</nav>
    </Frame>;
}
