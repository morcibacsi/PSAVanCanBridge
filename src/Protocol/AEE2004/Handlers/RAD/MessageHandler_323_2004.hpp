#pragma once

#ifndef _MessageHandler_323_2004_h
    #define _MessageHandler_323_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_323_2004.h"

class MessageHandler_323_2004 : public IMessageHandler<MessageHandler_323_2004>
{
    private:
        static constexpr uint8_t MinimumLength = 6;

        BusMessage message
        {
            .id = 0x323,
            .data = { 0 },
            .dataLength = 7,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

        static MultimediaSnapshot::PlayState ToPlayState(uint8_t status)
        {
            using PlayState = MultimediaSnapshot::PlayState;
            switch (status)
            {
                case 0: return PlayState::Stopped;
                case 1: return PlayState::Paused;
                case 2:
                case 5: return PlayState::Playing;
                case 3: return PlayState::FastForward;
                case 4: return PlayState::Rewind;
                default: return PlayState::Unknown;
            }
        }

    public:
        static constexpr uint32_t MessageId = 0x323;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit (or the KML); the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength < MinimumLength)
            {
                return;
            }

            CAN_323_2004_Struct packet{};
            std::memcpy(&packet, message.data, message.dataLength < sizeof(packet) ? message.dataLength : sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            // Both players report continuously, so only the selected source's state counts.
            using Source = MultimediaSnapshot::Source;
            if (multimedia->ActiveSource == Source::Bluetooth)
            {
                multimedia->Playback = ToPlayState(packet.BluetoothPlayer.data.bluetooth_player_status);
            }
            else if (multimedia->ActiveSource == Source::Usb || multimedia->ActiveSource == Source::Ipod)
            {
                multimedia->Playback = ToPlayState(packet.UsbPlayer.data.usb_player_status);
            }
        }
};
#endif
