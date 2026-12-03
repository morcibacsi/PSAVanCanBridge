#pragma once

#ifndef _MessageHandler_1A9_2010_h
    #define _MessageHandler_1A9_2010_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_1A9_2010.h"

class MessageHandler_1A9_2010 : public IMessageHandler<MessageHandler_1A9_2010>
{
    private:
        BusMessage message
        {
            .id = 0x1A9,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 200,
            .offsetMs = 25,
            .isActive = false
        };
    public:
        static constexpr uint32_t MessageId = 0x1A9;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (message.dataLength < 1)
            {
                return;
            }
            CAN_1A9_2010_Byte1Struct byte1{};
            byte1.asByte = message.data[0];

            // only the time of the request is kept, it runs out by itself
            if (byte1.data.reset_trip1)
            {
                carState->HeadUnitResetTrip1Time = carState->CurrenTime;
            }
            if (byte1.data.reset_trip2)
            {
                carState->HeadUnitResetTrip2Time = carState->CurrenTime;
            }
        }
};
#endif
