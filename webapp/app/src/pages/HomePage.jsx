import {Frame, Button} from '../components/ui';

const TOOLS = [
    ['dashboard', 'Dashboard', 'Live car state and fuel history.'],
    ['multimedia', 'Multimedia', 'Now playing: media or radio.'],
    ['setup', 'Setup', 'Bridge settings.'],
    ['telecoding', 'Telecoding', 'Read, edit and write ECU zones.']
];

// Home: the four tools as large tiles filling the screen (2 × 2, one column on phones; see
// home/styles.js). Reload app sits in the top bar; Car status and Diagnostics open from it.
export default function HomePage({open, preview}) {
    return <Frame mods="hm" label="Home" title="PSA VAN-CAN Bridge tools" status={preview ? 'PC preview · no device connection' : 'Choose a tool'}
        actions={<Button onClick={() => open('reload')}>Reload app</Button>}>
        <nav className="hm-tiles" aria-label="Tools">{TOOLS.map((tool, index) =>
            <div key={tool[0]} className={'hm-cell hm-c' + index}>
                <button type="button" className={'hm-tile hm-' + tool[0]} data-key={tool[0]} onClick={() => open(tool[0])}>
                    <span className="hm-in"><span className="hm-mid">
                        <span className="hm-icon" aria-hidden="true" />
                        <span className="hm-txt"><span className="st-ititle">{tool[1]}</span>
                            <span className="st-isum">{tool[2]}</span></span>
                    </span></span>
                </button>
            </div>)}</nav>
    </Frame>;
}
