#pragma once

#ifndef _MessageHandler_2A9_2010_h
    #define _MessageHandler_2A9_2010_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_2A9_2010.h"

class MessageHandler_2A9_2010 : public IMessageHandler<MessageHandler_2A9_2010>
{
    private:
        BusMessage message
        {
            .id = 0x2A9,
            .data = { 0 },
            .dataLength = 3,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x2A9;

        BusMessage Generate(CarState* carState)
        {
            // Phone status exported by the NAC/SMEG to the cluster; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) || message.dataLength < 2)
            {
                return;
            }

            CAN_2A9_2010_Struct packet{};
            std::memcpy(&packet, message.data, message.dataLength < sizeof(packet) ? message.dataLength : sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->HasPhone = true;
            multimedia->PhoneBattery = packet.Battery.data.level <= 100 ? packet.Battery.data.level : MultimediaSnapshot::UnknownByte;
            multimedia->PhoneSignal = packet.Signal.data.level <= 100 ? packet.Signal.data.level : MultimediaSnapshot::UnknownByte;
        }
};
#endif
