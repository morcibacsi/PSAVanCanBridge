#pragma once

#ifndef _MessageHandler_0A4_2004_h
    #define _MessageHandler_0A4_2004_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../../IsoTpReassembler.hpp"

// Radio text or CD text pushed by the radio to the display (EMF) as an ISO-TP transfer.
// The display sends the flow control (0x09F); the bridge only reassembles what it hears.
class MessageHandler_0A4_2004 : public IMessageHandler<MessageHandler_0A4_2004>
{
    private:
        static constexpr uint8_t TypeRadioText = 1;
        static constexpr uint8_t TypeCdText = 2;
        static constexpr uint8_t InfoCdArtistAlbum = 1;
        static constexpr size_t CdTextHeaderLength = 4;
        static constexpr size_t CdTextFieldLength = 20;

        // A 4-byte header and up to 64 characters of radio text.
        IsoTpReassembler<68> _transport;

        BusMessage message
        {
            .id = 0x0A4,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2004,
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
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) ||
                !_transport.Feed(message, carState->CurrenTime))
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
                // The radio text layout has the same 4-byte header as CD text, unused here.
                if (length > CdTextHeaderLength)
                {
                    MultimediaText::Set(multimedia->RadioText, payload + CdTextHeaderLength, length - CdTextHeaderLength);
                }
                return;
            }

            if (type != TypeCdText || length <= CdTextHeaderLength)
            {
                return;
            }

            // Two fixed 20-character fields: CD artist/album or track artist/title.
            const uint8_t infoType = payload[2] >> 5;
            const bool artistAvailable = payload[2] & 0x10;
            const bool titleAvailable = payload[2] & 0x08;
            const uint8_t* first = payload + CdTextHeaderLength;
            const size_t firstLength = length - CdTextHeaderLength < CdTextFieldLength ? length - CdTextHeaderLength : CdTextFieldLength;
            const size_t secondOffset = CdTextHeaderLength + CdTextFieldLength;
            const size_t secondLength = length <= secondOffset ? 0
                : (length - secondOffset < CdTextFieldLength ? length - secondOffset : CdTextFieldLength);

            if (artistAvailable)
            {
                MultimediaText::Set(multimedia->Artist, first, firstLength);
            }
            else
            {
                MultimediaText::Clear(multimedia->Artist);
            }
            if (infoType == InfoCdArtistAlbum)
            {
                MultimediaText::Set(multimedia->Album, payload + secondOffset, secondLength);
            }
            else if (titleAvailable)
            {
                MultimediaText::Set(multimedia->Title, payload + secondOffset, secondLength);
            }
            else
            {
                MultimediaText::Clear(multimedia->Title);
            }
            if (payload[3] >= 1 && payload[3] <= 254)
            {
                multimedia->TrackNumber = payload[3];
            }
        }
};
#endif
