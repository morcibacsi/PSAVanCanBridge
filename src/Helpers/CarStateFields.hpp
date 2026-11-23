#pragma once

#include <cstddef>
#include <cstdint>
#include <cstring>

#include "CarState.hpp"

// The CarState fields the car state API shows (GET/POST carstate.json), each with
// its JSON name, a getter and a setter (nullptr when read-only). Kept apart from
// CarStateJson (which needs cJSON) so code without cJSON, such as the NAC app
// service in nac-uart-manager, can produce the same field set.
namespace CarStateFields
{
    struct Field
    {
        const char* name;
        uint64_t (*get)(const CarState& carState);
        // nullptr for fields the page can only read.
        void (*set)(CarState& carState, uint64_t value);
    };

    #define CARSTATE_FIELD(name, member) \
        { name, \
          [](const CarState& s) -> uint64_t { return s.member; }, \
          [](CarState& s, uint64_t value) { s.member = value; } }

    #define CARSTATE_READ_ONLY_FIELD(name, member) \
        { name, \
          [](const CarState& s) -> uint64_t { return s.member; }, \
          nullptr }

    // For structs without a 64-bit view: the first (up to) 8 bytes of the member, little endian.
    #define BYTES_OF(member) (sizeof(member) < sizeof(uint64_t) ? sizeof(member) : sizeof(uint64_t))
    #define CARSTATE_BYTES_FIELD(name, member) \
        { name, \
          [](const CarState& s) -> uint64_t { uint64_t v = 0; std::memcpy(&v, &s.member, BYTES_OF(s.member)); return v; }, \
          [](CarState& s, uint64_t value) { std::memcpy(static_cast<void*>(&s.member), &value, BYTES_OF(s.member)); } }

    // CarSettings is sent as its eight AEE2004 bytes; the AEE2010 extras after them are separate fields.
    static_assert(offsetof(CarSettings_Struct, ProfileNumber2010) == sizeof(uint64_t), "CarSettings bytes moved");

    inline constexpr Field FIELDS[] =
    {
        CARSTATE_FIELD("Ignition", Ignition),
        CARSTATE_FIELD("IgnitionMode", IgnitionMode),
        CARSTATE_FIELD("KeyPosition", KeyPosition),
        CARSTATE_FIELD("IsReverseEngaged", IsReverseEngaged),
        CARSTATE_FIELD("ExternalTemperature", ExternalTemperature),
        CARSTATE_FIELD("NightMode", NightMode),
        CARSTATE_FIELD("DashboardBrightness", DashboardBrightness),
        CARSTATE_FIELD("EngineOilTemperature", EngineOilTemperature),
        CARSTATE_FIELD("FuelLevel", FuelLevel),
        CARSTATE_FIELD("EngineOilLevel", EngineOilLevel),
        CARSTATE_FIELD("CruiseControlActivateFunction", CruiseControlActivateFunction),
        CARSTATE_FIELD("CruiseControlStatusOfSelectedFunction", CruiseControlStatusOfSelectedFunction),
        CARSTATE_FIELD("CruiseControlSelectedFunction", CruiseControlSelectedFunction),
        CARSTATE_FIELD("CruiseControlSpeed", CruiseControlSpeed.asUint16),
        CARSTATE_FIELD("Speed", Speed.asUint16),
        CARSTATE_FIELD("Rpm", Rpm.asUint16),
        CARSTATE_FIELD("Odometer", Odometer.asUint24),
        CARSTATE_FIELD("DoorStatus", DoorStatus.asByte),
        CARSTATE_FIELD("RadioRemote", RadioRemote.asUint64),
        CARSTATE_FIELD("RightStickButtonPushed", RightStickButtonPushed),
        CARSTATE_FIELD("InstantConsumption", InstantConsumption.asUint16),
        CARSTATE_FIELD("RemainingRange", RemainingRange.asUint16),
        CARSTATE_FIELD("TotalRange", TotalRange.asUint16),
        CARSTATE_FIELD("Trip1Speed", Trip1Speed),
        CARSTATE_FIELD("Trip1Distance", Trip1Distance.asUint16),
        CARSTATE_FIELD("Trip1Consumption", Trip1Consumption.asUint16),
        CARSTATE_FIELD("Trip2Speed", Trip2Speed),
        CARSTATE_FIELD("Trip2Distance", Trip2Distance.asUint16),
        CARSTATE_FIELD("Trip2Consumption", Trip2Consumption.asUint16),
        CARSTATE_READ_ONLY_FIELD("ConsumptionForCMB", ConsumptionForCMB),
        CARSTATE_FIELD("ParkingAidStatus", ParkingAidStatus.asNumeric),
        CARSTATE_FIELD("CoolantTemperature", CoolantTemperature),
        CARSTATE_FIELD("CarSignalLights", CarSignalLights.asUint64),
        CARSTATE_FIELD("CarIndicatorLights", CarIndicatorLights.asUint64),
        CARSTATE_FIELD("MaintenanceSignKm", MaintenanceSignKm),
        CARSTATE_FIELD("MaintenanceKilometers", MaintenanceKilometers.asUint16),
        { "KeepWebServerAlive",
          [](const CarState& s) -> uint64_t { return s.DiagConnected ? 1 : 0; },
          [](CarState& s, uint64_t value) { s.DiagConnected = value == 1; } },
        CARSTATE_FIELD("AlertHistory1", AlertHistory1.asUint64),
        CARSTATE_FIELD("AlertHistory2", AlertHistory2.asUint64),
        CARSTATE_FIELD("AlertHistory3", AlertHistory3.asUint64),
        CARSTATE_READ_ONLY_FIELD("SOURCE_PROTOCOL", SOURCE_PROTOCOL),
        CARSTATE_FIELD("GearBoxMode", GearBoxMode),
        CARSTATE_FIELD("GearBoxSelection", GearBoxSelection),
        CARSTATE_FIELD("GearPositionCmb", GearPositionCmb),
        CARSTATE_FIELD("GearPositionInDriving", GearPositionInDriving),
        CARSTATE_READ_ONLY_FIELD("ManualGearRatio", ManualGearRatio),
        CARSTATE_BYTES_FIELD("CarSettings", CarSettings),
        CARSTATE_FIELD("CarSettingsProfileNumber2010", CarSettings.ProfileNumber2010),
        CARSTATE_FIELD("CarSettingsFollowMeHomeTime2010", CarSettings.FollowMeHomeTime2010),
        CARSTATE_FIELD("CarSettingsConfigurableButtonFunction2010", CarSettings.ConfigurableButtonFunction2010),
        CARSTATE_FIELD("AvailableOptions", AvailableOptions.asUint64),
        CARSTATE_FIELD("ActiveProfile", ActiveProfile),
        CARSTATE_FIELD("AdvisedSpeedFromNacInKmh", AdvisedSpeedFromNacInKmh),
        CARSTATE_FIELD("SpeedLimitFromNacAuthorized", SpeedLimitFromNacAuthorized),
        // asByte is only 32 bits and misses Temperature, so the whole union is copied.
        CARSTATE_BYTES_FIELD("AirConditionerStatus", AirConditionerStatus),
        CARSTATE_FIELD("AirConEvaporatorTemperature1", AirConEvaporatorTemperature1),
        CARSTATE_FIELD("AirConEvaporatorTemperature2", AirConEvaporatorTemperature2),
        CARSTATE_FIELD("AirConLeftTemperature", AirConLeftTemperature),
        CARSTATE_FIELD("AirConRightTemperature", AirConRightTemperature),
        CARSTATE_FIELD("AirConMonoMode", AirConMonoMode),
        CARSTATE_FIELD("AirConDirectionLeft", AirConDirectionLeft),
        CARSTATE_FIELD("AirConDirectionRight", AirConDirectionRight),
        CARSTATE_FIELD("UreaRemaining", UreaRemaining.asUint16),
        CARSTATE_FIELD("ShowUreaRemaining", ShowUreaRemaining),
        CARSTATE_FIELD("OdometerStates", OdometerStates.asUint64),
        CARSTATE_FIELD("SteeringAngle", SteeringAngle.asUint16),
        CARSTATE_FIELD("SteeringSpeed", SteeringSpeed),
        CARSTATE_FIELD("SteeringStatus", SteeringStatus),
        CARSTATE_FIELD("EngineRunning", EngineRunning),
        CARSTATE_FIELD("EngineStatus", EngineStatus),
        CARSTATE_FIELD("FactoryMode", FactoryMode),
        CARSTATE_FIELD("EconomyMode", EconomyMode),
        CARSTATE_FIELD("WiperStatus", WiperStatus),
        CARSTATE_FIELD("IsReverseCameraOn", IsReverseCameraOn),
        CARSTATE_FIELD("BlackPanelStatus", BlackPanelStatus),
        CARSTATE_FIELD("ResetMaintenance", ResetMaintenance),
        CARSTATE_FIELD("AirbagDisabled", AirbagDisabled),
        CARSTATE_FIELD("DistanceUnit", DistanceUnit),
        CARSTATE_FIELD("SpeedInKmh", SpeedInKmh),
        CARSTATE_FIELD("State_AutoLockEnabled", State_AutoLockEnabled),
        CARSTATE_FIELD("State_AutoLightsEnabled", State_AutoLightsEnabled),
        CARSTATE_FIELD("State_AutoWipeEnabled", State_AutoWipeEnabled),
        CARSTATE_FIELD("SpeedDisplayedOnCmb", SpeedDisplayedOnCmb),
        CARSTATE_FIELD("ABRFault", ABRFault),
        CARSTATE_FIELD("ABSInProgess", ABSInProgess),
        CARSTATE_FIELD("BrakeFluidLevelAlert", BrakeFluidLevelAlert),
        CARSTATE_FIELD("BrakePadsWorn", BrakePadsWorn),
        CARSTATE_FIELD("GearBlinking", GearBlinking),
        CARSTATE_FIELD("RecommendedGearBlinking", RecommendedGearBlinking),
        CARSTATE_FIELD("RecommendedGearDirection", RecommendedGearDirection),
        CARSTATE_FIELD("DisplayMessage", DisplayMessage.asUint64),
        CARSTATE_FIELD("OilLevelRestart", OilLevelRestart),
        CARSTATE_FIELD("FuelTankCapacity", FuelTankCapacity),
        CARSTATE_FIELD("CurrentEmfMode", CurrentEmfMode),
        CARSTATE_FIELD("ResetTotals", ResetTotals),
        CARSTATE_FIELD("ResetCumulative", ResetCumulative),
        CARSTATE_FIELD("DistanceForCMB", DistanceForCMB.asUint16),
        CARSTATE_FIELD("RearLeftWheelCounter", RearLeftWheelCounter.asUint16),
        CARSTATE_FIELD("RearRightWheelCounter", RearRightWheelCounter.asUint16),
        CARSTATE_FIELD("TripOnCMB", TripOnCMB.asUint24),
        CARSTATE_FIELD("SpeedValidationInfo", SpeedValidationInfo),
        CARSTATE_FIELD("IsMaintenanceDue", IsMaintenanceDue),
        CARSTATE_FIELD("WrenchIcon", WrenchIcon),
        CARSTATE_FIELD("MaintenanceSignKmBlinking", MaintenanceSignKmBlinking),
        CARSTATE_FIELD("MaintenanceSignTime", MaintenanceSignTime),
        CARSTATE_FIELD("MaintenanceSignTimeBlinking", MaintenanceSignTimeBlinking),
        CARSTATE_FIELD("MaintenanceTime", MaintenanceTime.asUint16),
        CARSTATE_FIELD("Hour", Hour),
        CARSTATE_FIELD("Minute", Minute),
        CARSTATE_FIELD("Second", Second),
        CARSTATE_FIELD("MDay", MDay),
        CARSTATE_FIELD("Month", Month),
        CARSTATE_FIELD("Year", Year),
        CARSTATE_FIELD("CarLedStatusByte1", CarLedStatusByte1.asByte),
        CARSTATE_FIELD("CarLedStatusByte2", CarLedStatusByte2.asByte),
        CARSTATE_FIELD("CarLedStatusByte3", CarLedStatusByte3.asByte),
        CARSTATE_FIELD("CarLedStatusByte4", CarLedStatusByte4.asByte),
        CARSTATE_FIELD("InvalidConsumption", InvalidConsumption),
        CARSTATE_FIELD("InvalidRemainingRange", InvalidRemainingRange),
        CARSTATE_FIELD("LeftStickButtonPushed", LeftStickButtonPushed),
        CARSTATE_FIELD("Trip1LastResetSince", Trip1LastResetSince.asUint16),
        CARSTATE_FIELD("Trip2LastResetSince", Trip2LastResetSince.asUint16),
        CARSTATE_FIELD("DeadlockActive", DeadlockActive),
        CARSTATE_FIELD("AutoWipingActive", AutoWipingActive),
        CARSTATE_FIELD("AutoHeadlampActive", AutoHeadlampActive),
        CARSTATE_FIELD("PassengerAirbag", PassengerAirbag),
        CARSTATE_FIELD("EspDeactivated", EspDeactivated),
        CARSTATE_FIELD("SteeringWheelRemote", SteeringWheelRemote.asUint64),
        CARSTATE_READ_ONLY_FIELD("DESTINATION_PROTOCOL", DESTINATION_PROTOCOL),
    };

    #undef CARSTATE_FIELD
    #undef CARSTATE_READ_ONLY_FIELD
    #undef CARSTATE_BYTES_FIELD
    #undef BYTES_OF
}
