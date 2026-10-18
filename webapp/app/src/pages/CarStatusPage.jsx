import {useState} from 'react';
import {collectCarStatus} from '../carStatus';
import {time} from '../format';
import {Frame, Row, Value, Button} from '../components/ui';

// Read-only native readings, only on Refresh status. onExit is absent in carstate.html.
export default function CarStatusPage({onExit}) {
    const [readings, setReadings] = useState(() => collectCarStatus(false));
    const [updated, setUpdated] = useState('Press Refresh status to read the available APIs.');
    function refresh() {
        setReadings(collectCarStatus(true));
        setUpdated('Last read: ' + time(new Date()));
    }
    return <Frame label="Car status page" title="Car status" status={updated} statusId="status-updated" onBack={onExit}
        actions={<Button primary onClick={refresh}>Refresh status</Button>}>
        <p className="st-desc">Snapshot readings. Range and mileage are always in km; the display unit is shown separately.</p>
        <div className="st-card">{readings.map(reading => <Row key={reading.id} label={reading.label} tip={reading.api}>
            <Value id={'car-' + reading.id} status={reading.status}>{reading.value}</Value></Row>)}</div>
        <p className="st-desc">Availability depends on vehicle and firmware. Missing readings are not zero values.</p>
    </Frame>;
}
