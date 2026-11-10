#pragma once

#ifndef _MessageHandler_2E3_2004_h
    #define _MessageHandler_2E3_2004_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../../IsoTpReassembler.hpp"

// USB/streaming lists sent to the display as ISO-TP transfers (flow control 0x15F from the
// display). Only the ID3 tag of the current track is used; the browse lists are ignored.
class MessageHandler_2E3_2004 : public IMessageHandler<MessageHandler_2E3_2004>
{
    private:
        static constexpr uint8_t ListTypeId3Tag = 6;

        // Browse lists are much longer; they are cut short and never decoded.
        IsoTpReassembler<128> _transport;

        BusMessage message
        {
            .id = 0x2E3,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

    public:
        static constexpr uint32_t MessageId = 0x2E3;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit (or the KML); the bridge only listens.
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
            if (length < 1 || (payload[0] >> 4) != ListTypeId3Tag)
            {
                return;
            }

            const bool artistAvailable = payload[0] & 0x02;
            const bool titleAvailable = payload[0] & 0x01;
            const uint8_t* cursor = payload + 1;
            const uint8_t* end = payload + length;
            const uint8_t* text = nullptr;
            size_t textLength = 0;

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            MultimediaText::Clear(multimedia->Artist);
            MultimediaText::Clear(multimedia->Title);
            // The title comes first (RD45 log: it is the string that changes with the track).
            if (titleAvailable && MultimediaText::NextString(cursor, end, text, textLength))
            {
                MultimediaText::Set(multimedia->Title, text, textLength);
            }
            if (artistAvailable && MultimediaText::NextString(cursor, end, text, textLength))
            {
                MultimediaText::Set(multimedia->Artist, text, textLength);
            }
        }
};
#endif
