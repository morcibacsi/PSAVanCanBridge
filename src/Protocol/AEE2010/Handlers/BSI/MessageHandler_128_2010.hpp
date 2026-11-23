#pragma once

#ifndef _MessageHandler_128_2010_h
    #define _MessageHandler_128_2010_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_128_2010.h"

class MessageHandler_128_2010 : public IMessageHandler<MessageHandler_128_2010>
{
    private:
        BusMessage message
        {
            .id = 0x128,
            .data = {0},
            .dataLength = 8,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 200,
            .offsetMs = 60,
            .isActive = true
        };
    public:
        static constexpr uint32_t MessageId = 0x128;

        BusMessage Generate(CarState* carState)
        {
            Can2010CombineLightsByte1 field0{};
            field0.data.right_turn_indicator    = carState->CarSignalLights.data.right_turn_indicator;
            field0.data.left_turn_indicator     = carState->CarSignalLights.data.left_turn_indicator;
            field0.data.front_foglight          = carState->CarSignalLights.data.front_foglight;
            field0.data.rear_foglight           = carState->CarSignalLights.data.rear_foglight;
            field0.data.low_beam_on             = carState->CarSignalLights.data.low_beam_on;
            field0.data.high_beam_on            = carState->CarSignalLights.data.high_beam_on;
            field0.data.parking_light_indicator = carState->CarSignalLights.data.parking_light_indicator;
            field0.data.drl                     = carState->CarSignalLights.data.drl;

            /*
            field0.data.right_turn_indicator    = _dataBroker->RightTurnIndicator;
            field0.data.left_turn_indicator     = _dataBroker->LeftTurnIndicator;
            field0.data.front_foglight          = _dataBroker->FrontFog;
            field0.data.rear_foglight           = _dataBroker->RearFog;
            field0.data.low_beam_on             = _dataBroker->LowBeam;
            field0.data.high_beam_on            = _dataBroker->HighBeam;
            field0.data.parking_light_indicator = _dataBroker->SideLights;
            field0.data.drl                     = _dataBroker->DRL;
            */
        //
        //TODO
        ///*
            Can2010CombineLightsByte2 field1{};
            field1.data.display_blinking         = carState->GearBlinking;
            field1.data.gear_position_in_driving = carState->GearPositionInDriving;
            field1.data.gear_position            = carState->GearPositionCmb;

            Can2010CombineLightsByte3 field2{};
            field2.data.auto_gearbox_selection     = carState->GearBoxSelection;
            field2.data.recommended_gear_direction = carState->RecommendedGearDirection;
            field2.data.auto_gearbox_mode          = carState->GearBoxMode;
            field2.data.recommended_gear_blinking  = carState->RecommendedGearBlinking;

        //*/
            Can2010CombineLightsByte4 field3{};
            field3.data.fse_inhibited                      = carState->CarSignalLights.data.fse_inhibited;
            field3.data.handbrake_signal                   = carState->CarSignalLights.data.handbrake_signal;
            field3.data.foot_on_break_indicator            = carState->CarSignalLights.data.foot_on_break_indicator;
            field3.data.passenger_airbag_activated         = carState->CarSignalLights.data.passenger_airbag_activated;
            field3.data.child_security_active              = carState->CarSignalLights.data.child_security_active;
            field3.data.stop_light                         = carState->CarSignalLights.data.stop_light;
            field3.data.service_indicator_exclamation      = carState->CarSignalLights.data.service_indicator_exclamation;
            /*
            field3.data.fse_inhibited                      = _dataBroker->FSEDisabled;
            field3.data.handbrake_signal                   = _dataBroker->Handbrake;
            field3.data.foot_on_break_indicator            = _dataBroker->FootOnBrake;
            field3.data.passenger_airbag_activated         = _dataBroker->PassengerAirbagDeactivated;
            field3.data.child_security_active              = _dataBroker->ChildSafetyActivated;
            field3.data.stop_light                         = _dataBroker->StopOnCMB;
            field3.data.service_indicator_exclamation      = _dataBroker->ServiceOnCMB;
            */

            Can2010CombineLightsByte5 field4{};
            field4.data.suspension_status                  = carState->CarSignalLights.data.suspension_status;
            field4.data.esp_in_progress                    = carState->CarSignalLights.data.esp_in_progress;
            field4.data.esp_inactivated                    = carState->CarSignalLights.data.esp_inactivated;
            field4.data.operation_indicator_light_blinking = carState->CarSignalLights.data.operation_indicator_light_blinking;
            field4.data.operation_indicator_light_on       = carState->CarSignalLights.data.operation_indicator_light_on;

            field4.data.door_open                          = carState->DoorStatus.asByte > 0;
            field4.data.diesel_pre_heating                 = carState->CarSignalLights.data.diesel_pre_heating;

            /*
            field4.data.suspension_status                  = _dataBroker->SuspensionStatus;
            field4.data.esp_in_progress                    = _dataBroker->EspInRegulation;
            field4.data.esp_inactivated                    = _dataBroker->EspDeactivated;
            field4.data.operation_indicator_light_blinking = _dataBroker->SpaceMeasureBlinking;
            field4.data.operation_indicator_light_on       = _dataBroker->SpaceMeasureOn;

            field4.data.door_open                          = _dataBroker->DoorStatusByte > 0;
            field4.data.diesel_pre_heating                 = _dataBroker->PreHeatingStatus;
            */
            Can2010CombineLightsByte6 field5{};
            field5.data.row1_rl_seatbelt_forgotten          = carState->CarSignalLights.data.row1_rl_seatbelt_forgotten;
            field5.data.scr_indicator                       = carState->CarSignalLights.data.scr_indicator;
            field5.data.passenger_seatbelt_warning_blinking = carState->CarSignalLights.data.passenger_seatbelt_warning_blinking;
            field5.data.passenger_seatbelt_warning          = carState->CarSignalLights.data.passenger_seatbelt_warning;
            field5.data.driver_seatbelt_warning             = carState->CarSignalLights.data.driver_seatbelt_warning;
            field5.data.driver_seatbelt_warning_blinking    = carState->CarSignalLights.data.driver_seatbelt_warning_blinking;
            field5.data.fuel_level_low                      = carState->CarSignalLights.data.fuel_level_low;
            /*
            field5.data.row1_rl_seatbelt_forgotten          = _dataBroker->Row1RLSeatBelt;
            field5.data.scr_indicator                       = _dataBroker->SCRIndicator;
            field5.data.passenger_seatbelt_warning_blinking = _dataBroker->PassengerSeatbeltBlinking;
            field5.data.passenger_seatbelt_warning          = _dataBroker->PassengerSeatbeltWarning;
            field5.data.driver_seatbelt_warning             = _dataBroker->DriverSeatbeltWarning;
            field5.data.driver_seatbelt_warning_blinking    = _dataBroker->DriverSeatbeltWarningBlinking;
            field5.data.fuel_level_low                      = _dataBroker->FuelLow;
            */
            Can2010CombineLightsByte7 field6{};
            field6.data.activate_front_passenger_protection = carState->CarSignalLights.data.activate_front_passenger_protection;
            field6.data.warning_light_active                = carState->CarSignalLights.data.warning_light_active;
            field6.data.row1_rr_seatbelt_forgotten_blinking = carState->CarSignalLights.data.row1_rr_seatbelt_forgotten_blinking;
            field6.data.row1_rr_seatbelt_forgotten          = carState->CarSignalLights.data.row1_rr_seatbelt_forgotten;
            field6.data.row1_rc_seatbelt_forgotten_blinking = carState->CarSignalLights.data.row1_rc_seatbelt_forgotten_blinking;
            field6.data.row1_rc_seatbelt_forgotten          = carState->CarSignalLights.data.row1_rc_seatbelt_forgotten;
            field6.data.row1_rl_seatbelt_forgotten_blinking = carState->CarSignalLights.data.row1_rl_seatbelt_forgotten_blinking;

            field6.data.cmb_active = 1;

            if (carState->USE_IGNITION_SIGNAL_FROM_SOURCE_BUS)
            {
                field6.data.cmb_active = carState->CarSignalLights.data.cmb_active;
            }

            /*
            field6.data.activate_front_passenger_protection = _dataBroker->ActivatePassengerProtection;
            field6.data.warning_light_active                = _dataBroker->WarningLight;
            field6.data.row1_rr_seatbelt_forgotten_blinking = _dataBroker->Row1RRSeatBeltBlinking;
            field6.data.row1_rr_seatbelt_forgotten          = _dataBroker->Row1RRSeatBelt;
            field6.data.row1_rc_seatbelt_forgotten_blinking = _dataBroker->Row1RCSeatBeltBlinking;
            field6.data.row1_rc_seatbelt_forgotten          = _dataBroker->Row1RCSeatBelt;
            field6.data.row1_rl_seatbelt_forgotten_blinking = _dataBroker->Row1RLSeatBeltBlinking;
            */

            Can2010CombineLightsByte8 field7{};
            field7.data.change_personalization              = carState->CarSignalLights.data.change_personalization;
            field7.data.change_color                        = carState->CarSignalLights.data.change_color;
            field7.data.ready_lamp                          = carState->CarSignalLights.data.ready_lamp;
            field7.data.minc_blinking                       = carState->CarSignalLights.data.minc_blinking;
            field7.data.foot_on_clutch                      = carState->CarSignalLights.data.foot_on_clutch;
            /*
            field7.data.change_personalization              = _dataBroker->ChangePersonalization;
            field7.data.change_color                        = _dataBroker->ChangeColor;
            field7.data.ready_lamp                          = _dataBroker->Ready;
            field7.data.minc_blinking                       = _dataBroker->MINCBlinking;
            field7.data.foot_on_clutch                      = _dataBroker->FootOnClutch;
            */

            //TODO
            message.data[0] = field0.asByte;
            message.data[1] = field1.asByte;
            message.data[2] = field2.asByte;
            message.data[3] = field3.asByte;
            message.data[4] = field4.asByte;
            message.data[5] = field5.asByte;
            message.data[6] = field6.asByte;
            message.data[7] = field7.asByte;

            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            // The inverse of Generate(): lamps, gear display and warning lights. door_open
            // ("any door") can't say which door; the doors come from 0x236.
            if (message.dataLength < 8)
            {
                return;
            }
            CarSignalLightsStruct& lights = carState->CarSignalLights;

            Can2010CombineLightsByte1 field0{};
            field0.asByte = message.data[0];
            lights.data.right_turn_indicator    = field0.data.right_turn_indicator;
            lights.data.left_turn_indicator     = field0.data.left_turn_indicator;
            lights.data.front_foglight          = field0.data.front_foglight;
            lights.data.rear_foglight           = field0.data.rear_foglight;
            lights.data.low_beam_on             = field0.data.low_beam_on;
            lights.data.high_beam_on            = field0.data.high_beam_on;
            lights.data.parking_light_indicator = field0.data.parking_light_indicator;
            lights.data.drl                     = field0.data.drl;

            Can2010CombineLightsByte2 field1{};
            field1.asByte = message.data[1];
            carState->GearBlinking          = field1.data.display_blinking;
            carState->GearPositionInDriving = field1.data.gear_position_in_driving;
            carState->GearPositionCmb       = field1.data.gear_position;

            Can2010CombineLightsByte3 field2{};
            field2.asByte = message.data[2];
            carState->GearBoxSelection         = field2.data.auto_gearbox_selection;
            carState->RecommendedGearDirection = field2.data.recommended_gear_direction;
            carState->GearBoxMode              = field2.data.auto_gearbox_mode;
            carState->RecommendedGearBlinking  = field2.data.recommended_gear_blinking;

            Can2010CombineLightsByte4 field3{};
            field3.asByte = message.data[3];
            lights.data.fse_inhibited                 = field3.data.fse_inhibited;
            lights.data.handbrake_signal              = field3.data.handbrake_signal;
            lights.data.foot_on_break_indicator       = field3.data.foot_on_break_indicator;
            lights.data.passenger_airbag_activated    = field3.data.passenger_airbag_activated;
            lights.data.child_security_active         = field3.data.child_security_active;
            lights.data.stop_light                    = field3.data.stop_light;
            lights.data.service_indicator_exclamation = field3.data.service_indicator_exclamation;

            Can2010CombineLightsByte5 field4{};
            field4.asByte = message.data[4];
            lights.data.suspension_status                  = field4.data.suspension_status;
            lights.data.esp_in_progress                    = field4.data.esp_in_progress;
            lights.data.esp_inactivated                    = field4.data.esp_inactivated;
            lights.data.operation_indicator_light_blinking = field4.data.operation_indicator_light_blinking;
            lights.data.operation_indicator_light_on       = field4.data.operation_indicator_light_on;
            lights.data.diesel_pre_heating                 = field4.data.diesel_pre_heating;

            Can2010CombineLightsByte6 field5{};
            field5.asByte = message.data[5];
            lights.data.row1_rl_seatbelt_forgotten          = field5.data.row1_rl_seatbelt_forgotten;
            lights.data.scr_indicator                       = field5.data.scr_indicator;
            lights.data.passenger_seatbelt_warning_blinking = field5.data.passenger_seatbelt_warning_blinking;
            lights.data.passenger_seatbelt_warning          = field5.data.passenger_seatbelt_warning;
            lights.data.driver_seatbelt_warning             = field5.data.driver_seatbelt_warning;
            lights.data.driver_seatbelt_warning_blinking    = field5.data.driver_seatbelt_warning_blinking;
            lights.data.fuel_level_low                      = field5.data.fuel_level_low;

            Can2010CombineLightsByte7 field6{};
            field6.asByte = message.data[6];
            lights.data.activate_front_passenger_protection = field6.data.activate_front_passenger_protection;
            lights.data.warning_light_active                = field6.data.warning_light_active;
            lights.data.row1_rr_seatbelt_forgotten_blinking = field6.data.row1_rr_seatbelt_forgotten_blinking;
            lights.data.row1_rr_seatbelt_forgotten          = field6.data.row1_rr_seatbelt_forgotten;
            lights.data.row1_rc_seatbelt_forgotten_blinking = field6.data.row1_rc_seatbelt_forgotten_blinking;
            lights.data.row1_rc_seatbelt_forgotten          = field6.data.row1_rc_seatbelt_forgotten;
            lights.data.row1_rl_seatbelt_forgotten_blinking = field6.data.row1_rl_seatbelt_forgotten_blinking;
            lights.data.cmb_active                          = field6.data.cmb_active;

            Can2010CombineLightsByte8 field7{};
            field7.asByte = message.data[7];
            lights.data.change_personalization = field7.data.change_personalization;
            lights.data.change_color           = field7.data.change_color;
            lights.data.ready_lamp             = field7.data.ready_lamp;
            lights.data.minc_blinking          = field7.data.minc_blinking;
            lights.data.foot_on_clutch         = field7.data.foot_on_clutch;
        }
};
#endif
