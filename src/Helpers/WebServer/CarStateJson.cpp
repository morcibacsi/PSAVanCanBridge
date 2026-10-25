#include "CarStateJson.hpp"
#include "../ConfigFile.hpp"

#include <cstdint>

namespace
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

    constexpr Field FIELDS[] =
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
        CARSTATE_READ_ONLY_FIELD("MaintenanceSignKm", MaintenanceSignKm),
        CARSTATE_READ_ONLY_FIELD("MaintenanceKilometers", MaintenanceKilometers.asUint16),
        { "KeepWebServerAlive",
          [](const CarState& s) -> uint64_t { return s.DiagConnected ? 1 : 0; },
          [](CarState& s, uint64_t value) { s.DiagConnected = value == 1; } },
        CARSTATE_FIELD("EmulateTripButtonPress", EmulateTripButtonPress),
        CARSTATE_FIELD("AlertHistory1", AlertHistory1.asUint64),
        CARSTATE_FIELD("AlertHistory2", AlertHistory2.asUint64),
        CARSTATE_FIELD("AlertHistory3", AlertHistory3.asUint64),
        CARSTATE_READ_ONLY_FIELD("SOURCE_PROTOCOL", SOURCE_PROTOCOL),
        CARSTATE_READ_ONLY_FIELD("GearBoxMode", GearBoxMode),
        CARSTATE_READ_ONLY_FIELD("GearBoxSelection", GearBoxSelection),
        CARSTATE_READ_ONLY_FIELD("GearPositionCmb", GearPositionCmb),
        CARSTATE_READ_ONLY_FIELD("GearPositionInDriving", GearPositionInDriving),
        CARSTATE_READ_ONLY_FIELD("ManualGearRatio", ManualGearRatio),
    };

    #undef CARSTATE_FIELD
    #undef CARSTATE_READ_ONLY_FIELD
}

namespace CarStateJson
{
    cJSON* Create(const CarState& carState)
    {
        cJSON* json = cJSON_CreateObject();
        if (json == nullptr)
        {
            return nullptr;
        }

        for (const auto& field : FIELDS)
        {
            // Values above 2^53 are written as strings so the page keeps all bits.
            ConfigFile::cJSON_AddUInt64Smart(json, field.name, field.get(carState));
        }
        return json;
    }

    void Apply(CarState& carState, cJSON* json)
    {
        for (const auto& field : FIELDS)
        {
            if (field.set != nullptr)
            {
                field.set(carState, ConfigFile::getJsonInt(json, field.name, 0));
            }
        }
    }
}
