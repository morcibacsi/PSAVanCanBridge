#pragma once

#ifndef _MessageHandler_1A3_2004_h
    #define _MessageHandler_1A3_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_1A3_2004.h"

class MessageHandler_1A3_2004 : public IMessageHandler<MessageHandler_1A3_2004>
{
    private:
        BusMessage message
        {
            .id = 0x1A3,
            .data = { 0 },
            .dataLength = 7,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 200,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x1A3;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the hands-free kit (KML) or the radio; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength < 4)
            {
                return;
            }

            CAN_1A3_2004_Struct packet{};
            std::memcpy(&packet, message.data, sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->HasPhone = true;
            multimedia->HasPhoneConnection = true;
            multimedia->PhoneConnected = packet.Connection.data.connected;
            multimedia->PhoneSignal = packet.NetworkQuality <= 100 ? packet.NetworkQuality : MultimediaSnapshot::UnknownByte;
            multimedia->PhoneBattery = packet.BatteryPercent <= 100 ? packet.BatteryPercent : MultimediaSnapshot::UnknownByte;
            if (!multimedia->PhoneConnected)
            {
                multimedia->CallState = MultimediaSnapshot::Call::None;
                multimedia->CallCount = 0;
                MultimediaText::Clear(multimedia->Caller);
            }
        }
};
#endif
