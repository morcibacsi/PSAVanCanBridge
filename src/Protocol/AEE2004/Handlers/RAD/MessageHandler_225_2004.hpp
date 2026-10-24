#pragma once

#ifndef _MessageHandler_225_2004_h
    #define _MessageHandler_225_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_225_2004.h"

class MessageHandler_225_2004 : public IMessageHandler<MessageHandler_225_2004>
{
    private:
        static constexpr uint16_t FrequencyUnchanged = 2047;

        BusMessage message
        {
            .id = 0x225,
            .data = { 0 },
            .dataLength = 5,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

        static MultimediaSnapshot::Band ToBand(uint8_t band)
        {
            using Band = MultimediaSnapshot::Band;
            switch (band)
            {
                case 1: return Band::Fm1;
                case 2: return Band::Fm2;
                case 3: return Band::Fm3;
                case 4: return Band::FmAutostore;
                case 5: return Band::Mw;
                default: return Band::Unknown;
            }
        }

    public:
        static constexpr uint32_t MessageId = 0x225;

        // FM is counted in 50 kHz steps from 50 MHz, AM directly in kHz, as on the VAN radios.
        // Not confirmed by captures yet; the raw steps stay available to the API.
        static uint32_t ToKhz(MultimediaSnapshot::Band band, uint16_t steps)
        {
            using Band = MultimediaSnapshot::Band;
            switch (band)
            {
                case Band::Fm1:
                case Band::Fm2:
                case Band::Fm3:
                case Band::FmAutostore:
                    return 50000 + steps * 50;
                case Band::Mw:
                case Band::Lw:
                    return steps;
                default:
                    return 0;
            }
        }

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength < CAN_ID_225_2004_LEN)
            {
                return;
            }

            CAN_225_2004_Struct packet{};
            std::memcpy(&packet, message.data, sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->TunerBand = ToBand(packet.Band.data.band);
            multimedia->Preset = packet.Memory.data.current_memory;
            const uint16_t steps = static_cast<uint16_t>((packet.FrequencyHigh.data.frequency_high << 8) | packet.FrequencyLow);
            if (steps != FrequencyUnchanged)
            {
                multimedia->FrequencySteps = steps;
                multimedia->FrequencyKhz = ToKhz(multimedia->TunerBand, steps);
            }
        }
};
#endif
