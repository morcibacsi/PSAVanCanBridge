#pragma once

#ifndef _MessageHandler_325_2004_h
    #define _MessageHandler_325_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_325_2004.h"

class MessageHandler_325_2004 : public IMessageHandler<MessageHandler_325_2004>
{
    private:
        BusMessage message
        {
            .id = 0x325,
            .data = { 0 },
            .dataLength = 3,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

        static MultimediaSnapshot::PlayState ToPlayState(uint8_t status)
        {
            using PlayState = MultimediaSnapshot::PlayState;
            switch (status)
            {
                case 2: return PlayState::Paused;
                case 3:
                case 6:
                case 7: return PlayState::Playing;
                case 4: return PlayState::FastForward;
                case 5: return PlayState::Rewind;
                default: return PlayState::Stopped;
            }
        }

    public:
        static constexpr uint32_t MessageId = 0x325;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength < 2)
            {
                return;
            }

            CAN_325_2004_Struct packet{};
            std::memcpy(&packet, message.data, message.dataLength < sizeof(packet) ? message.dataLength : sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            // The internal CD player reports this continuously, also while another source plays.
            if (multimedia->ActiveSource == MultimediaSnapshot::Source::Cd)
            {
                multimedia->Playback = ToPlayState(packet.Player.data.status);
            }
        }
};
#endif
