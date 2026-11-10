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
        // The RD45 reports signal and battery as 0-4, not the percentage of the KML layout.
        static constexpr uint8_t Rd45LevelMaximum = 4;
        static constexpr uint8_t Rd45PercentPerLevel = 25;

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

        static uint8_t ToPercent(uint8_t value, bool rd45)
        {
            if (rd45)
            {
                return value <= Rd45LevelMaximum ? static_cast<uint8_t>(value * Rd45PercentPerLevel) : MultimediaSnapshot::UnknownByte;
            }
            return value <= 100 ? value : MultimediaSnapshot::UnknownByte;
        }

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
            const bool rd45 = carState->RADIO_TYPE == CarState::RADIO_TYPE_RD45;
            multimedia->PhoneSignal = ToPercent(packet.NetworkQuality, rd45);
            multimedia->PhoneBattery = ToPercent(packet.BatteryPercent, rd45);
            if (!multimedia->PhoneConnected)
            {
                multimedia->CallState = MultimediaSnapshot::Call::None;
                multimedia->CallCount = 0;
                MultimediaText::Clear(multimedia->Caller);
                MultimediaText::Clear(multimedia->PhoneOperator);
            }
        }
};
#endif
