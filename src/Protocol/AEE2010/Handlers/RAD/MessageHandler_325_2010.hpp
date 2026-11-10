#pragma once

#ifndef _MessageHandler_325_2010_h
    #define _MessageHandler_325_2010_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_325_2010.h"

// Player states of the radio's CD, USB and Bluetooth players. The NAC reports its media
// through the audio export (0x328) instead.
class MessageHandler_325_2010 : public IMessageHandler<MessageHandler_325_2010>
{
    private:
        static constexpr uint8_t MinimumLength = 2;
        static constexpr uint8_t PlayerDisconnected = 5;
        static constexpr uint8_t PlayerUnavailable = 6;

        BusMessage message
        {
            .id = 0x325,
            .data = { 0 },
            .dataLength = 4,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

        // USB and Bluetooth: 0 stop, 1 paused, 2 playing, 3 fast forward, 4 rewind,
        // 5 disconnected, 6 unavailable.
        static MultimediaSnapshot::PlayState FromPlayer(uint8_t status)
        {
            using PlayState = MultimediaSnapshot::PlayState;
            switch (status)
            {
                case 0: return PlayState::Stopped;
                case 1: return PlayState::Paused;
                case 2: return PlayState::Playing;
                case 3: return PlayState::FastForward;
                case 4: return PlayState::Rewind;
                default: return PlayState::Unknown;
            }
        }

        // The CD player counts from "disc absent": 1 stop, 2 paused, 3 playing, 4 forward, 5 rewind.
        static MultimediaSnapshot::PlayState FromCd(uint8_t status)
        {
            return status >= 1 && status <= 5 ? FromPlayer(status - 1) : MultimediaSnapshot::PlayState::Unknown;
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
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) ||
                carState->RADIO_TYPE == CarState::RADIO_TYPE_NAC || message.dataLength < MinimumLength)
            {
                return;
            }

            CAN_325_2010_Struct packet{};
            std::memcpy(&packet, message.data, message.dataLength < sizeof(packet) ? message.dataLength : sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            // AEE2010's 0x1A3 has no connection flag, so the Bluetooth player tells whether a
            // phone is connected: an RD45 reports 5 until the phone connects, then 0-2.
            const uint8_t bluetooth = packet.Players.data.bluetooth_player_status;
            if (bluetooth == PlayerDisconnected)
            {
                multimedia->HasPhoneConnection = true;
                multimedia->PhoneConnected = false;
                multimedia->CallState = MultimediaSnapshot::Call::None;
                multimedia->CallCount = 0;
                MultimediaText::Clear(multimedia->Caller);
                MultimediaText::Clear(multimedia->PhoneOperator);
                MultimediaText::Clear(multimedia->StreamingDevice);
            }
            else if (bluetooth < PlayerUnavailable)
            {
                multimedia->HasPhoneConnection = true;
                multimedia->PhoneConnected = true;
            }

            // All players report continuously, so only the selected source's state counts.
            using Source = MultimediaSnapshot::Source;
            switch (multimedia->ActiveSource)
            {
                case Source::Bluetooth:
                    multimedia->Playback = FromPlayer(packet.Players.data.bluetooth_player_status);
                    break;
                case Source::Usb:
                case Source::Ipod:
                    multimedia->Playback = FromPlayer(packet.Players.data.usb_player_status);
                    break;
                case Source::Cd:
                    multimedia->Playback = FromCd(packet.Cd.data.cd_player_status);
                    break;
                default:
                    break;
            }
        }
};
#endif
