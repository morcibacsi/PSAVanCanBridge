#include "CarStateJson.hpp"
#include "../ConfigFile.hpp"

#include <cstddef>
#include <cstdint>
#include <cstring>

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

    // For structs without a 64-bit view: the first (up to) 8 bytes of the member, little endian.
    #define BYTES_OF(member) (sizeof(member) < sizeof(uint64_t) ? sizeof(member) : sizeof(uint64_t))
    #define CARSTATE_BYTES_FIELD(name, member) \
        { name, \
          [](const CarState& s) -> uint64_t { uint64_t v = 0; std::memcpy(&v, &s.member, BYTES_OF(s.member)); return v; }, \
          [](CarState& s, uint64_t value) { std::memcpy(static_cast<void*>(&s.member), &value, BYTES_OF(s.member)); } }

    // CarSettings is sent as its eight AEE2004 bytes; the AEE2010 extras after them are separate fields.
    static_assert(offsetof(CarSettings_Struct, ProfileNumber2010) == sizeof(uint64_t), "CarSettings bytes moved");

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

    const char* RequestRemoteButton(CarState& carState, const cJSON* json)
    {
        // Frame byte and bit, as PSA-RE numbers them minus one.
        struct Position { const char* name; uint8_t byteIndex; uint8_t bit; bool aee2010Only; };
        static constexpr Position steeringWheelButtons[] =
        {
            {"voice", 1, 0, false}, {"leftPush", 1, 1, false}, {"mode", 1, 2, false}, {"menu", 1, 3, false},
            {"escape", 1, 4, false}, {"validation", 1, 5, false}, {"scrollUnderflow", 1, 6, false}, {"scrollOverflow", 1, 7, false},
            {"telephone", 2, 7, false},
            {"volumeKnobUnderflow", 4, 0, true}, {"volumeKnobOverflow", 4, 1, true}, {"acRecycling", 4, 3, true},
            {"cmbEscape", 4, 4, true}, {"cmbValidation", 4, 5, true}, {"cmbScrollUnderflow", 4, 6, true}, {"cmbScrollOverflow", 4, 7, true}
        };
        // Scroll counters; the AEE2004 frame has only the navigation one.
        static constexpr Position steeringWheelCounters[] =
        {
            {"nav", 0, 0, false}, {"cmb", 3, 0, true}, {"volume", 5, 0, true}
        };
        static constexpr const char* Busy = "A button press is already in progress. Tap again shortly.";

        if (!cJSON_IsObject(json))
        {
            return "Expected a JSON object.";
        }
        const bool aee2010 = carState.DESTINATION_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2010);
        const bool aee2004 = carState.DESTINATION_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2004);
        const char* target = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(json, "target"));
        const cJSON* stepItem = cJSON_GetObjectItemCaseSensitive(json, "step");
        const int step = cJSON_IsNumber(stepItem) ? static_cast<int>(stepItem->valuedouble) : 0;
        if (cJSON_IsNumber(stepItem) && (step < -16 || step > 16 || step == 0))
        {
            return "step must be -16 to 16 and not 0.";
        }

        if (target != nullptr && strcmp(target, "steeringWheel") == 0)
        {
            if (!aee2004 && !aee2010)
            {
                return "Steering wheel controls (0A2) require an AEE2004 or AEE2010 destination.";
            }
            const char* button = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(json, "button"));
            const char* scroll = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(json, "scroll"));
            const Position* table = button != nullptr ? steeringWheelButtons : steeringWheelCounters;
            const size_t count = button != nullptr ? sizeof(steeringWheelButtons) / sizeof(steeringWheelButtons[0])
                                                   : sizeof(steeringWheelCounters) / sizeof(steeringWheelCounters[0]);
            const char* name = button != nullptr ? button : scroll;
            if (name == nullptr || (button == nullptr && step == 0))
            {
                return "Expected a button, or a scroll with a step.";
            }
            for (size_t i = 0; i < count; i++)
            {
                if (strcmp(name, table[i].name) != 0)
                {
                    continue;
                }
                if (table[i].aee2010Only && !aee2010)
                {
                    return "This control is unused in the AEE2004 0A2 frame.";
                }
                if (button != nullptr)
                {
                    return carState.SteeringWheelControlState.Press(table[i].byteIndex, table[i].bit) ? nullptr : Busy;
                }
                return carState.SteeringWheelControlState.Step(table[i].byteIndex, static_cast<int8_t>(step)) ? nullptr : Busy;
            }
            return "Unknown steering wheel control.";
        }

        if (target != nullptr && strcmp(target, "trip") == 0)
        {
            if (!aee2004 && !aee2010)
            {
                return "The trip button (221) requires an AEE2004 or AEE2010 destination.";
            }
            // 221 byte 1 bit 3, right stick (trip computer) button, in both generations.
            return carState.TripButtonControlState.Press(0, 3) ? nullptr : Busy;
        }

        if (target != nullptr && strcmp(target, "frontPanel") == 0)
        {
            if (!aee2010)
            {
                return "FMUX front panel keys (122) require an AEE2010 destination.";
            }
            const cJSON* key = cJSON_GetObjectItemCaseSensitive(json, "key");
            const cJSON* knob = cJSON_GetObjectItemCaseSensitive(json, "knob");
            if (cJSON_IsString(key) && strcmp(key->valuestring, "bp") == 0)
            {
                return carState.FrontPanelControlState.Press(5, 2) ? nullptr : Busy;
            }
            if (cJSON_IsNumber(key))
            {
                const int number = static_cast<int>(key->valuedouble);
                if (number < 1 || number > 45 || number != key->valuedouble)
                {
                    return "key must be 1 to 45 or \"bp\".";
                }
                // Key 1 is byte 1 bit 7, key 8 byte 1 bit 0, ... key 45 byte 6 bit 3.
                const uint8_t index = static_cast<uint8_t>(number - 1);
                return carState.FrontPanelControlState.Press(index / 8, 7 - index % 8) ? nullptr : Busy;
            }
            if (cJSON_IsNumber(knob))
            {
                const int number = static_cast<int>(knob->valuedouble);
                if ((number != 1 && number != 2) || step == 0)
                {
                    return "knob must be 1 or 2 with a step.";
                }
                // Knob step counters are bytes 7 and 8.
                return carState.FrontPanelControlState.Step(static_cast<uint8_t>(5 + number), static_cast<int8_t>(step)) ? nullptr : Busy;
            }
            return "Expected a key or a knob with a step.";
        }
        return "target must be steeringWheel, frontPanel or trip.";
    }
}
