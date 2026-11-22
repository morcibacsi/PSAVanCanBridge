#pragma once

#ifndef _MessageHandler_260_2004_h
    #define _MessageHandler_260_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"

class MessageHandler_260_2004 : public IMessageHandler<MessageHandler_260_2004>
{
    private:
        BusMessage message
        {
            .id = 0x260,
            .data = {0},
            .dataLength = 8,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 500-10,
            .offsetMs = 730,
            .isActive = false
        };

        // 361 NUM_PROF1 (1, 2, 4 = profile 1-3, 7 = default) as a 260 NUM_PROF2 value. Profile 3 and the
        // default both map to the manufacturer profile, which NUM_PROF2 has no other code for.
        static uint8_t ActiveProfileIn260(uint8_t activeProfile)
        {
            switch (activeProfile)
            {
                case 0b001: return 1;
                case 0b010: return 2;
                default:    return 3; // profile 3, default, or no 361 received yet
            }
        }

    public:
        static constexpr uint32_t MessageId = 0x260;

        BusMessage Generate(CarState* carState)
        {
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (message.dataLength < 8)
            {
                return;
            }

            // BSI_INF_PROFILS (INFOS_PROFILS structure) carries one profile per frame and the BSI
            // cycles through them: byte 1 bits 1-0 NUM_PROF2 is 1 = profile 1, 2 = profile 2,
            // 3 = manufacturer profile. Only the active one (361 NUM_PROF1) is the car's setting.
            const uint8_t frameProfile = message.data[0] & 0x03;
            if (frameProfile != 0)
            {
                // Kept for profile switches from the head unit, which carry the target profile's settings.
                std::memcpy(carState->ProfileSettings[frameProfile], message.data, 8);
                carState->ProfileSettingsKnown[frameProfile] = true;
            }
            if (frameProfile != ActiveProfileIn260(carState->ActiveProfile))
            {
                return;
            }

            carState->CarSettings.Field1.asByte = message.data[0];
            carState->CarSettings.Field2.asByte = message.data[1];
            carState->CarSettings.Field3.asByte = message.data[2];
            carState->CarSettings.Field4.asByte = message.data[3];
            carState->CarSettings.Field5.asByte = message.data[4];
            carState->CarSettings.Field6.asByte = message.data[5];
            carState->CarSettings.Field7.asByte = message.data[6];
            carState->CarSettings.Field8.asByte = message.data[7];
        }
};
#endif
