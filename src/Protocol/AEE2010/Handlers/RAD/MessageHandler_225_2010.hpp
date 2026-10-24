#pragma once

#ifndef _MessageHandler_225_2010_h
    #define _MessageHandler_225_2010_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_225_2010.h"

class MessageHandler_225_2010 : public IMessageHandler<MessageHandler_225_2010>
{
    private:
        static constexpr uint16_t LargestValidFrequency = 2045;

        BusMessage message
        {
            .id = 0x225,
            .data = { 0 },
            .dataLength = 6,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x225;

        // Shared with the NAC audio export (0x328), which uses the same band list.
        static MultimediaSnapshot::Band ToBand(uint8_t band)
        {
            using Band = MultimediaSnapshot::Band;
            switch (band)
            {
                case 1: return Band::Fm1;
                case 2: return Band::Fm2;
                case 3: return Band::Dab;
                case 4: return Band::FmAutostore;
                case 5: return Band::Mw;
                case 6: return Band::Lw;
                default: return Band::Unknown;
            }
        }

        // FM is counted in 50 kHz steps from 50 MHz, AM directly in kHz, as on the VAN radios.
        // Not confirmed by captures yet; the raw steps stay available to the API.
        static uint32_t ToKhz(MultimediaSnapshot::Band band, uint16_t steps)
        {
            using Band = MultimediaSnapshot::Band;
            switch (band)
            {
                case Band::Fm1:
                case Band::Fm2:
                case Band::FmAutostore:
                    return 50000 + steps * 50;
                case Band::Mw:
                case Band::Lw:
                    return steps;
                default:
                    return 0;
            }
        }

        static void SetTuner(MultimediaSnapshot& multimedia, uint8_t band, uint8_t preset, uint16_t steps)
        {
            multimedia.TunerBand = ToBand(band);
            multimedia.Preset = preset;
            if (steps <= LargestValidFrequency)
            {
                multimedia.FrequencySteps = steps;
                multimedia.FrequencyKhz = ToKhz(multimedia.TunerBand, steps);
            }
        }

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) ||
                carState->RADIO_TYPE == CarState::RADIO_TYPE_NAC || message.dataLength < 3)
            {
                return;
            }

            CAN_225_2010_Struct packet{};
            std::memcpy(&packet, message.data, message.dataLength < sizeof(packet) ? message.dataLength : sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            SetTuner(*multimedia, packet.Band.data.band, packet.Search.data.current_memory,
                static_cast<uint16_t>((packet.Band.data.frequency_high << 8) | packet.FrequencyLow));
        }
};
#endif
