#pragma once

#ifndef _MessageHandler_165_2010_h
    #define _MessageHandler_165_2010_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_165_2010.h"

class MessageHandler_165_2010 : public IMessageHandler<MessageHandler_165_2010>
{
    private:
        BusMessage message
        {
            .id = 0x165,
            .data = { 0 },
            .dataLength = 5,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 100,
            .offsetMs = 0,
            .isActive = false
        };

        static MultimediaSnapshot::Source ToSource(uint8_t selection, bool ipod)
        {
            using Source = MultimediaSnapshot::Source;
            switch (selection)
            {
                case 1: return Source::Tuner;
                case 2: return Source::Cd;
                case 3: return Source::CdChanger;
                case 4:
                case 5: return Source::Aux;
                case 6: return ipod ? Source::Ipod : Source::Usb;
                case 7: return Source::Bluetooth;
                default: return Source::Unknown;
            }
        }

    public:
        static constexpr uint32_t MessageId = 0x165;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) || message.dataLength < 3)
            {
                return;
            }

            CAN_165_2010_Struct packet{};
            std::memcpy(&packet, message.data, message.dataLength < sizeof(packet) ? message.dataLength : sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->HasPower = true;
            multimedia->Power = packet.Status.data.power;
            multimedia->HasMute = true;
            multimedia->Mute = packet.Status.data.mute;
            // The NAC reports its source through the audio export (0x328) instead.
            if (carState->RADIO_TYPE == CarState::RADIO_TYPE_NAC)
            {
                return;
            }
            const auto source = packet.Status.data.power
                ? ToSource(packet.Selection.data.source_selected, packet.Status.data.usb_source_type)
                : MultimediaSnapshot::Source::Off;
            if (source != multimedia->ActiveSource)
            {
                // Track details of the previous source would otherwise be shown for the new one.
                multimedia.ClearMedia();
                multimedia->ActiveSource = source;
            }
        }
};
#endif
