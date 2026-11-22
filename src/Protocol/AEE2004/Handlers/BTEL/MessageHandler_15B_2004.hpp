#pragma once

#ifndef _MessageHandler_15B_2004_h
    #define _MessageHandler_15B_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../../../Helpers/CarSettings.h"
#include "../../../ImmediateSignal.hpp"

class MessageHandler_15B_2004 : public IMessageHandler<MessageHandler_15B_2004>
{
    private:
        ImmediateSignalCallback _immediateSignalCallback = nullptr;

        BusMessage message
        {
            .id = 0x15B,
            .command = 0,
            .data = {0},
            .dataLength = 8,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 1000,
            .offsetMs = 130,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x15B;

        void SetImmediateSignalCallback(ImmediateSignalCallback immediateSignalCallback) { _immediateSignalCallback = immediateSignalCallback; }

        // EMF_CDE_MODIF_PROFILS: asks the BSI to apply these settings. CarSettings holds them in this
        // frame's byte layout (INFOS_PROFILS); the head unit's changes are converted when parsed.
        BusMessage Generate(CarState* carState)
        {
            // A request from the head unit (settings change or profile switch) is sent as it was built;
            // otherwise the current settings.
            if (carState->CarSettingsRequestSet)
            {
                std::memcpy(message.data, carState->CarSettingsRequest, 8);
            }
            else
            {
                std::memcpy(message.data, &carState->CarSettings, 8);
            }

            CarSettings_Byte1Struct field1{};
            field1.asByte = message.data[0];
            field1.data.data_valid = 0; // VALID_INFO: 0 = valid information
            if (field1.data.profile_number == 0)
            {
                field1.data.profile_number = 1; // no profile known yet
            }
            message.data[0] = field1.asByte;

            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {

        }
};
#endif
