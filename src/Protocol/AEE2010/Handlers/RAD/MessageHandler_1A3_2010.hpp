#pragma once

#ifndef _MessageHandler_1A3_2010_h
    #define _MessageHandler_1A3_2010_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_1A3_2010.h"

class MessageHandler_1A3_2010 : public IMessageHandler<MessageHandler_1A3_2010>
{
    private:
        BusMessage message
        {
            .id = 0x1A3,
            .data = { 0 },
            .dataLength = 7,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 200,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x1A3;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit's hands-free function; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) || message.dataLength < 4)
            {
                return;
            }

            CAN_1A3_2010_Struct packet{};
            std::memcpy(&packet, message.data, sizeof(packet));

            // Unlike AEE2004 this layout has no phone-connected flag.
            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->HasPhone = true;
            multimedia->PhoneSignal = packet.NetworkQuality <= 100 ? packet.NetworkQuality : MultimediaSnapshot::UnknownByte;
            multimedia->PhoneBattery = packet.BatteryPercent <= 100 ? packet.BatteryPercent : MultimediaSnapshot::UnknownByte;
        }
};
#endif
