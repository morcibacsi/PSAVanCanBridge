#pragma once

#ifndef _MessageHandler_3A5_2004_h
    #define _MessageHandler_3A5_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_3A5_2004.h"

class MessageHandler_3A5_2004 : public IMessageHandler<MessageHandler_3A5_2004>
{
    private:
        static constexpr uint8_t Unavailable = 0xFF;
        static constexpr uint8_t SecondsUnavailable = 0x7F;

        BusMessage message
        {
            .id = 0x3A5,
            .data = { 0 },
            .dataLength = 6,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x3A5;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength < 5)
            {
                return;
            }

            CAN_3A5_2004_Struct packet{};
            std::memcpy(&packet, message.data, message.dataLength < sizeof(packet) ? message.dataLength : sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            if (multimedia->ActiveSource != MultimediaSnapshot::Source::Cd)
            {
                return;
            }
            multimedia->TrackNumber = packet.TrackNumber == Unavailable ? MultimediaSnapshot::UnknownWord : packet.TrackNumber;
            multimedia->DurationSeconds = packet.DurationMinutes == Unavailable || packet.DurationSeconds == Unavailable
                ? MultimediaSnapshot::UnknownWord
                : static_cast<uint16_t>(packet.DurationMinutes * 60 + packet.DurationSeconds);
            multimedia->ElapsedSeconds = packet.ElapsedMinutes == Unavailable ||
                packet.ElapsedSeconds.data.elapsed_seconds == SecondsUnavailable || packet.ElapsedSeconds.data.elapsed_negative
                ? MultimediaSnapshot::UnknownWord
                : static_cast<uint16_t>(packet.ElapsedMinutes * 60 + packet.ElapsedSeconds.data.elapsed_seconds);
        }
};
#endif
