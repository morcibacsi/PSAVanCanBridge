#pragma once

#ifndef _MessageHandler_1A5_2010_h
    #define _MessageHandler_1A5_2010_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_1A5_2010.h"

class MessageHandler_1A5_2010 : public IMessageHandler<MessageHandler_1A5_2010>
{
    private:
        BusMessage message
        {
            .id = 0x1A5,
            .data = { 0 },
            .dataLength = 1,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x1A5;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) || message.dataLength < CAN_ID_1A5_2010_LEN)
            {
                return;
            }

            CAN_1A5_2010_Struct packet{};
            std::memcpy(&packet, message.data, sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->Volume = packet.Volume.data.volume;
        }
};
#endif
