#pragma once

#ifndef _MessageHandler_260_2010_h
    #define _MessageHandler_260_2010_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_260_2010.h"

class MessageHandler_260_2010 : public IMessageHandler<MessageHandler_260_2010>
{
    private:
        BusMessage message
        {
            .id = 0x260,
            .data = {0},
            .dataLength = 8,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 500-250,
            .offsetMs = 440,
            .isActive = true
        };

    public:
        static constexpr uint32_t MessageId = 0x260;

        BusMessage Generate(CarState* carState)
        {
            CAN_260_2010_Byte1Struct byte1{};
            byte1.data.consumption_unit = carState->CONSUMPTION_UNIT;
            byte1.data.distance_unit    = carState->DISTANCE_UNIT;
            byte1.data.language         = carState->LANGUAGE;
            byte1.data.unit_and_language_data_valid = 1;

            CAN_260_2010_Byte2Struct byte2{};
            byte2.data.volume_unit      = carState->VOLUME_UNIT;
            byte2.data.temperature_unit = carState->TEMPERATURE_UNIT;
            byte2.data.ambience_level   = carState->AMBIENCE_LEVEL;
            byte2.data.sound_harmony    = carState->SOUND_HARMONY;
            // DISPO_PARAM is 1 when available; the AEE2004 VALID_INFO it comes from is 0 when valid.
            byte2.data.data_valid       = carState->CarSettings.Field1.data.data_valid == 0 ? 1 : 0;

            // CarSettings holds the AEE2004 INFOS_PROFILS bytes; bytes 3-6 here follow ID_BSI_INF_PROFILS.
            const CarSettings_Struct& settings = carState->CarSettings;
            CAN_260_2010_Byte3Struct byte3{};
            byte3.data.ambience_lighting        = settings.Field4.data.ambience_light;
            byte3.data.drl                      = settings.Field4.data.daylight_running_light_enabled;
            byte3.data.adaptive_lighting        = settings.Field3.data.adaptive_lights;
            byte3.data.welcome                  = settings.Field2.data.driver_welcome;
            byte3.data.selective_openings_key   = settings.Field2.data.selective_opening_key;
            byte3.data.automatic_electric_brake = settings.Field2.data.automatic_parking_brake;

            CAN_260_2010_Byte4Struct byte4{};
            byte4.data.automatic_lights         = settings.Field3.data.automatic_headlights_enabled;
            byte4.data.unlock_lighting          = settings.Field4.data.driver_welcome_exterior; // AEE2004 greeting light
            byte4.data.highway_lighting         = settings.Field4.data.highway_beam_enabled;
            byte4.data.follow_me_home           = settings.Field3.data.follow_me_home_enabled;
            byte4.data.follow_me_home_duration  = CarSettingsConversion::FollowMeHome2004To2010(settings.Field3.data.follow_me_home_time);

            CAN_260_2010_Byte5Struct byte5{};
            byte5.data.configurable_button           = CarSettingsConversion::ConfigurableButton2004To2010(settings.Field8.data.configurable_button_function);
            byte5.data.auto_wiper_in_reverse         = settings.Field6.data.auto_rear_wiper_enabled;
            byte5.data.blindspot_monitoring_feedback = settings.Field7.data.blind_spot_monitoring_type != 0;
            byte5.data.aas_user_return_type          = settings.Field6.data.aas_status != 0;

            CAN_260_2010_Byte6Struct byte6{};
            byte6.data.user_profile              = CarSettingsConversion::Profile2004To2010(settings.Field1.data.profile_number);
            byte6.data.dsg_initialization_status = settings.Field8.data.dsg_enabled;
            byte6.data.braking_on_alarm_risk     = 0;

            message.data[0] = byte1.asByte;
            message.data[1] = byte2.asByte;
            message.data[2] = byte3.asByte;
            message.data[3] = byte4.asByte;
            message.data[4] = byte5.asByte;
            message.data[5] = byte6.asByte;
            message.data[6] = 0x00;
            message.data[7] = 0x00;

            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {

        }
};
#endif
