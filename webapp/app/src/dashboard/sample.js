// Invented preview values, not captured vehicle readings or persisted history.
export const car = {
    Ignition: 1, IsReverseEngaged: 0, NightMode: 0, Speed: 0, Rpm: 6400,
    FuelLevel: 64, ExternalTemperature: 124, Odometer: 1234560,
    EngineOilTemperature: 130, CoolantTemperature: 128, EngineOilLevel: 85,
    MaintenanceSignKm: 0, MaintenanceKilometers: 300, SOURCE_PROTOCOL: 2,
    GearBoxSelection: 0, GearBoxMode: 0, GearPositionCmb: 0, GearPositionInDriving: 0, ManualGearRatio: 140,
    InstantConsumption: 65535, RemainingRange: 520, TotalRange: 800, ConsumptionForCMB: 0,
    Trip1Speed: 42, Trip1Distance: 180, Trip1Consumption: 65,
    Trip2Speed: 48, Trip2Distance: 1250, Trip2Consumption: 62,
    CruiseControlActivateFunction: 0, CruiseControlStatusOfSelectedFunction: 0,
    CruiseControlSelectedFunction: 0, CruiseControlSpeed: 65535,
    DoorStatus: 128, ParkingAidStatus: '0', CarSignalLights: '65', CarIndicatorLights: '0',
    AlertHistory1: '562949953421312', AlertHistory2: '0', AlertHistory3: '0'
};
export const fuel = {
    checkpoint: {timestamp: '2026-01-02T12:00:00', odometer: 1234560, fuelPercent: 64},
    refills: [{timestamp: '2026-01-01T10:30:00', odometer: 1231000, beforePercent: 20, afterPercent: 90}]
};
