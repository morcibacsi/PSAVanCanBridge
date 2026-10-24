#pragma once

#ifndef _MessageHandler_3A5_2010_h
    #define _MessageHandler_3A5_2010_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_3A5_2010.h"

class MessageHandler_3A5_2010 : public IMessageHandler<MessageHandler_3A5_2010>
{
    private:
        static constexpr uint16_t LargestValidCount = 65533;

        BusMessage message
        {
            .id = 0x3A5,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

        static uint16_t Valid(uint16_t value)
        {
            return value > LargestValidCount ? MultimediaSnapshot::UnknownWord : value;
        }

    public:
        static constexpr uint32_t MessageId = 0x3A5;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) ||
                carState->RADIO_TYPE == CarState::RADIO_TYPE_NAC || message.dataLength < 7)
            {
                return;
            }

            CAN_3A5_2010_Struct packet{};
            std::memcpy(&packet, message.data, message.dataLength < sizeof(packet) ? message.dataLength : sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            using Source = MultimediaSnapshot::Source;
            if (multimedia->ActiveSource != Source::Cd && multimedia->ActiveSource != Source::Usb &&
                multimedia->ActiveSource != Source::Ipod && multimedia->ActiveSource != Source::Bluetooth)
            {
                return;
            }
            multimedia->TrackNumber = Valid(static_cast<uint16_t>((packet.TrackNumberHigh << 8) | packet.TrackNumberLow));
            multimedia->TrackCount = Valid(static_cast<uint16_t>((packet.TrackCountHigh << 8) | packet.TrackCountLow));
            multimedia->ElapsedSeconds = packet.ElapsedMinutes > 253
                ? MultimediaSnapshot::UnknownWord
                : static_cast<uint16_t>(packet.ElapsedMinutes * 60 + packet.Elapsed.data.elapsed_seconds);
        }
};
#endif
