import {Frame, Nav} from '../components/ui';

const TOOLS = [
    ['dashboard', 'Dashboard', 'Live car state and fuel history.'],
    ['multimedia', 'Multimedia', 'Now playing: media or radio.'],
    ['setup', 'Setup', 'Bridge settings.'],
    ['telecoding', 'Telecoding', 'Read, edit and write ECU zones.'],
    // Car status and Diagnostics are opened from the Reload app page.
    ['reload', 'Reload app', 'Load the latest code; more tools.']
];

// Home uses the Setup frame: a top bar and a grid of tools that fits 800 × 363 without paging
// (two columns from 600 px, three from 900 px); the Scroller rail covers smaller screens.
export default function HomePage({open, preview}) {
    return <Frame mods="hm" label="Home" title="NAC tools" status={preview ? 'PC preview · no device connection' : 'Choose a tool'}>
        <Nav label="Tools" grid onOpen={open} items={TOOLS.map(tool => ({key: tool[0], title: tool[1], summary: tool[2]}))} />
    </Frame>;
}
