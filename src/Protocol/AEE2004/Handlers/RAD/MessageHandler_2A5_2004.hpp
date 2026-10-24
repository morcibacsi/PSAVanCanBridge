#pragma once

#ifndef _MessageHandler_2A5_2004_h
    #define _MessageHandler_2A5_2004_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"

class MessageHandler_2A5_2004 : public IMessageHandler<MessageHandler_2A5_2004>
{
    private:
        BusMessage message
        {
            .id = 0x2A5,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x2A5;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength == 0)
            {
                return;
            }

            // Eight characters of the RDS programme service name, padded with spaces.
            const size_t length = message.dataLength < 8 ? message.dataLength : 8;
            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            MultimediaText::Set(multimedia->StationName, message.data, length);
        }
};
#endif
