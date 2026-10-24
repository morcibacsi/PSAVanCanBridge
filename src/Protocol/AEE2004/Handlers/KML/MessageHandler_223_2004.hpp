#pragma once

#ifndef _MessageHandler_223_2004_h
    #define _MessageHandler_223_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_223_2004.h"

class MessageHandler_223_2004 : public IMessageHandler<MessageHandler_223_2004>
{
    private:
        BusMessage message
        {
            .id = 0x223,
            .data = { 0 },
            .dataLength = 6,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x223;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the hands-free kit (KML) or the radio; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength < 3)
            {
                return;
            }

            CAN_223_2004_Struct packet{};
            std::memcpy(&packet, message.data, sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->CallDurationSeconds = packet.FirstCallHours.data.hours * 3600u +
                packet.FirstCallMinutes.data.value * 60u + packet.FirstCallSeconds.data.value;
        }
};
#endif
