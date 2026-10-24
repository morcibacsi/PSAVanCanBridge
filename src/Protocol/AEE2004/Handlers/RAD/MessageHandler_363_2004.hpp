#pragma once

#ifndef _MessageHandler_363_2004_h
    #define _MessageHandler_363_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_363_2004.h"

class MessageHandler_363_2004 : public IMessageHandler<MessageHandler_363_2004>
{
    private:
        static constexpr uint16_t LargestValidCount = 65533;

        BusMessage message
        {
            .id = 0x363,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

        static uint16_t Valid(uint16_t value)
        {
            return value > LargestValidCount ? MultimediaSnapshot::UnknownWord : value;
        }

    public:
        static constexpr uint32_t MessageId = 0x363;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit (or the KML for streaming); the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength < CAN_ID_363_2004_LEN)
            {
                return;
            }

            CAN_363_2004_Struct packet{};
            std::memcpy(&packet, message.data, sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            using Source = MultimediaSnapshot::Source;
            if (multimedia->ActiveSource != Source::Usb && multimedia->ActiveSource != Source::Ipod &&
                multimedia->ActiveSource != Source::Bluetooth)
            {
                return;
            }
            multimedia->TrackNumber = Valid(static_cast<uint16_t>((packet.TrackIndexHigh << 8) | packet.TrackIndexLow));
            multimedia->TrackCount = Valid(static_cast<uint16_t>((packet.TrackCountHigh << 8) | packet.TrackCountLow));
            multimedia->ElapsedSeconds = packet.List.data.elapsed_negative || packet.ElapsedMinutes > 253
                ? MultimediaSnapshot::UnknownWord
                : static_cast<uint16_t>(packet.ElapsedMinutes * 60 + packet.Elapsed.data.elapsed_seconds);
        }
};
#endif
