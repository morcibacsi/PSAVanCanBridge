#pragma once

#ifndef _MessageHandler_361_2010_h
    #define _MessageHandler_361_2010_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_361_2010.h"

// This contains available options info
class MessageHandler_361_2010 : public IMessageHandler<MessageHandler_361_2010>
{
    private:
        BusMessage message
        {
            .id = 0x361,
            .data = {0},
            .dataLength = 7,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 500,
            .offsetMs = 180,
            .isActive = true
        };
    public:
        static constexpr uint32_t MessageId = 0x361;

        // AvailableOptionsStruct_2010 has the byte layout of this frame (ID_BSI_INF_CFG, bytes 1-7),
        // so every option set in CarState reaches the head unit, not only a hand-picked subset.
        BusMessage Generate(CarState* carState)
        {
            std::memcpy(message.data, &carState->AvailableOptions.asUint64, 7);
            return message;
        }

        // From an AEE2010 BSI (AEE2010 source): the same bytes back into CarState.
        void Parse(CarState* carState, const BusMessage& message)
        {
            if (message.dataLength < 4)
            {
                return;
            }
            uint64_t options = 0;
            std::memcpy(&options, message.data, message.dataLength < 7 ? message.dataLength : 7);
            carState->AvailableOptions.asUint64 = options;
        }
};
#endif
