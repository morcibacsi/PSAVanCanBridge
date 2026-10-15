import React from 'react';
import Scroller from '../components/Scroller';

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
    return <section className="st hm" aria-label="Home">
        <header className="st-bar">
            <div className="st-head"><h1 className="st-title">NAC tools</h1>
                <div className="st-sub">{preview ? 'PC preview · no device connection' : 'Choose a tool'}</div></div>
        </header>
        <div className="st-main"><Scroller label="tools">
            <nav className="st-nav st-grid" aria-label="Tools">
                {TOOLS.map(tool => <button type="button" key={tool[0]} className="st-item" onClick={() => open(tool[0])}>
                    <span className="st-ititle">{tool[1]}</span>
                    <span className="st-isum">{tool[2]}</span>
                </button>)}
            </nav>
        </Scroller></div>
    </section>;
}
