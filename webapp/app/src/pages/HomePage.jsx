import React from 'react';

export default function HomePage({open}) {
    return (
        <section aria-label="Home">
            <h1>NAC tools</h1>
            <div className="home-tools">
                <div className="home-tool">
                    <div className="app-panel">
                        <button type="button" onClick={() => open('telecoding')}>Telecoding</button>
                        <p>Load an ECU JSON; edit local drafts.</p>
                    </div>
                </div>
                <div className="home-tool">
                    <div className="app-panel">
                        <button type="button" onClick={() => open('dashboard')}>Dashboard</button>
                        <p>Bridge dashboard sample.</p>
                    </div>
                </div>
                <div className="home-tool">
                    <div className="app-panel">
                        <button type="button" onClick={() => open('setup')}>Setup</button>
                        <p>Bridge settings sample editor.</p>
                    </div>
                </div>
                <div className="home-tool">
                    <div className="app-panel">
                        <button type="button" onClick={() => open('reload')}>Reload app</button>
                        <p>Load the latest code.</p>
                    </div>
                </div>
                <div className="home-tool">
                    <div className="app-panel">
                        <button type="button" onClick={() => open('multimedia')}>Multimedia</button>
                        <p>Now playing: media or radio.</p>
                    </div>
                </div>
                <div className="home-tool">
                    <div className="app-panel">
                        <button type="button" onClick={() => open('carStatus')}>Car status</button>
                        <p>Fuel, range, mileage and VIN.</p>
                    </div>
                </div>
                <div className="home-tool">
                    <div className="app-panel">
                        <button type="button" onClick={() => open('diagnostics')}>Diagnostics</button>
                        <p>Native bridges and browser tests.</p>
                    </div>
                </div>
            </div>
        </section>
    );
}
