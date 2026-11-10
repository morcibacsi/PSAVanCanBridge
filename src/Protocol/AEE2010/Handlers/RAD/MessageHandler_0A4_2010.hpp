#pragma once

#ifndef _MessageHandler_0A4_2010_h
    #define _MessageHandler_0A4_2010_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../../IsoTpReassembler.hpp"

// Radio text, CD/ID3 text or station name pushed by the radio to the display as an ISO-TP
// transfer. The display sends the flow control (0x09F); the bridge only reassembles.
class MessageHandler_0A4_2010 : public IMessageHandler<MessageHandler_0A4_2010>
{
    private:
        static constexpr uint8_t TypeRadioText = 1;
        static constexpr uint8_t TypeCdText = 2;
        static constexpr uint8_t TypeStation = 3;
        static constexpr size_t StationNameLength = 33;

        IsoTpReassembler<200> _transport;

        BusMessage message
        {
            .id = 0x0A4,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x0A4;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010) ||
                carState->RADIO_TYPE == CarState::RADIO_TYPE_NAC || !_transport.Feed(message, carState->CurrenTime))
            {
                return;
            }

            const uint8_t* payload = _transport.Data();
            const uint16_t length = _transport.Length();
            if (length < 2)
            {
                return;
            }

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            const uint8_t type = payload[0] >> 4;
            if (type == TypeRadioText)
            {
                MultimediaText::Set(multimedia->RadioText, payload + 1, length - 1u);
                return;
            }
            if (type == TypeStation)
            {
                const size_t available = length - 1u;
                MultimediaText::Set(multimedia->StationName, payload + 1,
                    available < StationNameLength ? available : StationNameLength);
                return;
            }
            if (type != TypeCdText || length < 3)
            {
                return;
            }

            // The flags tell which strings follow, highest flag first: the album (or directory,
            // genre, playlist) as additional information, the title, then the artist (order
            // confirmed on an RD45).
            const bool additionalPresent = payload[1] & 0x04;
            const bool titleSent = payload[1] & 0x02;
            const bool artistSent = payload[1] & 0x01;
            const uint8_t* cursor = payload + 2;
            const uint8_t* end = payload + length;
            const uint8_t* text = nullptr;
            size_t textLength = 0;

            MultimediaText::Clear(multimedia->Artist);
            MultimediaText::Clear(multimedia->Title);
            MultimediaText::Clear(multimedia->Album);
            if (additionalPresent && MultimediaText::NextString(cursor, end, text, textLength))
            {
                MultimediaText::Set(multimedia->Album, text, textLength);
            }
            if (titleSent && MultimediaText::NextString(cursor, end, text, textLength))
            {
                MultimediaText::Set(multimedia->Title, text, textLength);
            }
            if (artistSent && MultimediaText::NextString(cursor, end, text, textLength))
            {
                MultimediaText::Set(multimedia->Artist, text, textLength);
            }
        }
};
#endif
