import React, {useState} from 'react';
import {collectCarStatus} from '../carStatus';

export default function CarStatusPage() {
    const [readings, setReadings] = useState(() => collectCarStatus(false));
    const [updated, setUpdated] = useState('Press Refresh status to read the available APIs.');

    function refresh() {
        setReadings(collectCarStatus(true));
        setUpdated('Last read: ' + new Date().toLocaleTimeString());
    }

    return (
        <section aria-label="Car status page">
            <h1>Car status</h1>
            <div className="status-toolbar">
                <button type="button" onClick={refresh}>Refresh status</button>
                <span role="status" aria-live="polite" data-testid="status-updated">{updated}</span>
            </div>
            <p className="app-muted">Snapshot readings. Range and mileage are always in km; the display unit is shown separately.</p>
            <div className="status-cards" aria-live="polite">
                {readings.map(reading => (
                    <div className="status-card" key={reading.id}>
                        <div className="app-panel">
                            <h2>{reading.label}</h2>
                            <p className={'status-value status-' + reading.status}
                                data-testid={'car-' + reading.id}>{reading.value}</p>
                            <p className="app-muted">{reading.api}</p>
                        </div>
                    </div>
                ))}
            </div>
            <p className="app-muted">Availability depends on vehicle and firmware. Missing readings are not zero values.</p>
        </section>
    );
}
