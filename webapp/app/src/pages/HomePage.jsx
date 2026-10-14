import React from 'react';

export default function HomePage({open}) {
    return (
        <section aria-label="Home">
            <h1>NAC tools</h1>
            <p>Choose a tool to get started.</p>
            <div className="home-tools">
                <div className="home-tool">
                    <div className="app-panel">
                        <h2>Reload app</h2>
                        <p>Load the latest app from your PC.</p>
                        <button type="button" onClick={() => open('reload')}>Reload app</button>
                    </div>
                </div>
                <div className="home-tool">
                    <div className="app-panel">
                        <h2>Car status</h2>
                        <p>Read fuel, battery, range and mileage from your vehicle.</p>
                        <button type="button" onClick={() => open('carStatus')}>Car status</button>
                    </div>
                </div>
                <div className="home-tool">
                    <div className="app-panel">
                        <h2>Diagnostics</h2>
                        <p>Inspect bridges, check device information and save test reports on your PC.</p>
                        <button type="button" onClick={() => open('diagnostics')}>Diagnostics</button>
                    </div>
                </div>
            </div>
        </section>
    );
}
