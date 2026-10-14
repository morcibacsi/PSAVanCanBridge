// Explicit read-only API list. Nothing collected here is sent to the PC.
const readings = [
    {id: 'fuelLevel', label: 'Fuel level', bridge: 'Car', method: 'GetFuelLevel', unit: '%', percentage: true},
    {id: 'batteryLevel', label: 'Battery level', bridge: 'Car', method: 'GetBatteryLevel', unit: '%', percentage: true},
    {id: 'fuelRange', label: 'Fuel range', bridge: 'Car', method: 'GetFuelAutonomy', unit: 'km'},
    {id: 'batteryRange', label: 'Battery range', bridge: 'Car', method: 'GetBatteryAutonomy', unit: 'km'},
    {id: 'mileage', label: 'Mileage', bridge: 'Car', method: 'GetMileage', unit: 'km'},
    {id: 'vin', label: 'Vehicle VIN', bridge: 'Car', method: 'GetVINCode', length: 17},
    {id: 'distanceUnit', label: 'Display distance unit', bridge: 'Device', method: 'GetDistanceUnit', choice: true}
];

export function collectCarStatus(refresh) {
    return readings.map(reading => {
        const result = {id: reading.id, label: reading.label,
            api: reading.bridge + '.' + reading.method + '()', value: 'Not read yet', status: 'unread'};
        if (!refresh) { return result; }
        try {
            const bridge = window[reading.bridge];
            if (!bridge || typeof bridge[reading.method] !== 'function') {
                result.value = 'Not exposed';
                result.status = 'unavailable';
                return result;
            }
            // Invoke as a bridge member to preserve the native receiver.
            const value = bridge[reading.method]();
            const valid = reading.length ? typeof value === 'string' && value.length === reading.length :
                reading.choice ? value === 'km' || value === 'miles' :
                typeof value === 'number' && isFinite(value) && value >= 0 &&
                (!reading.percentage || value <= 100);
            result.status = valid ? 'ok' : 'invalid';
            result.value = valid ? String(value) + (reading.unit ? ' ' + reading.unit : '') : 'Invalid response';
        } catch (error) {
            result.status = 'error';
            result.value = 'Read failed';
        }
        return result;
    });
}
