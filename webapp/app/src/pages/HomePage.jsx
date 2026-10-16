import {Frame, Nav} from '../components/ui';

const TOOLS = [
    ['telecoding', 'Telecoding', 'Load an ECU JSON; edit local drafts.'],
    ['dashboard', 'Dashboard', 'Bridge dashboard sample.'],
    ['setup', 'Setup', 'Bridge settings sample editor.'],
    ['multimedia', 'Multimedia', 'Now playing: media or radio.'],
    ['carStatus', 'Car status', 'Fuel, range, mileage and VIN.'],
    ['diagnostics', 'Diagnostics', 'Native bridges and browser tests.'],
    ['reload', 'Reload app', 'Load the latest code.']
];

// Home uses the Setup frame: a top bar and a grid of tools that fits 800 × 363 without paging
// (two columns from 600 px, three from 900 px); the Scroller rail covers smaller screens.
export default function HomePage({open, preview}) {
    return <Frame mods="hm" label="Home" title="NAC tools" status={preview ? 'PC preview · no device connection' : 'Choose a tool'}>
        <Nav label="Tools" grid onOpen={open} items={TOOLS.map(tool => ({key: tool[0], title: tool[1], summary: tool[2]}))} />
    </Frame>;
}
