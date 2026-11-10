#pragma once

#ifndef _MessageHandler_123_2010_h
    #define _MessageHandler_123_2010_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../../IsoTpReassembler.hpp"

// Call and phone status from the radio's hands-free function to the display as an ISO-TP
// transfer, flow control 0x29F from the display. Two modes are decoded: ongoing calls and the
// wireless connection status. PSA-RE does not describe the latter; an RD45 sends two flag bytes
// and three NUL-terminated strings: the connected phone, the operator and the streaming phone.
class MessageHandler_123_2010 : public IMessageHandler<MessageHandler_123_2010>
{
    private:
        static constexpr uint8_t ModeOngoingCalls = 1;
        static constexpr uint8_t ModeConnection = 2;
        static constexpr size_t CallInfoOffset = 2;
        static constexpr size_t ConnectionTextOffset = 2;

        IsoTpReassembler<112> _transport;

        BusMessage message
        {
            .id = 0x123,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

        static MultimediaSnapshot::Call ToCall(uint8_t status)
        {
            using Call = MultimediaSnapshot::Call;
            switch (status)
            {
                case 4: return Call::Incoming;
                case 5: return Call::Outgoing;
                case 6:
                case 8: return Call::Active;
                case 7: return Call::Held;
                default: return Call::None;
            }
        }

        // A missing string clears its field, so a disconnected phone leaves no stale name.
        static void ParseConnection(CarState* carState, const uint8_t* payload, uint16_t length)
        {
            const uint8_t* cursor = payload + ConnectionTextOffset;
            const uint8_t* end = payload + length;
            const uint8_t* phone = nullptr;
            const uint8_t* network = nullptr;
            const uint8_t* streaming = nullptr;
            size_t phoneLength = 0;
            size_t networkLength = 0;
            size_t streamingLength = 0;
            MultimediaText::NextString(cursor, end, phone, phoneLength);
            MultimediaText::NextString(cursor, end, network, networkLength);
            MultimediaText::NextString(cursor, end, streaming, streamingLength);

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->HasPhone = true;
            MultimediaText::Set(multimedia->PhoneOperator, network, networkLength);
            // The page names the phone while Bluetooth streaming has no track tags.
            if (streamingLength > 0)
            {
                MultimediaText::Set(multimedia->StreamingDevice, streaming, streamingLength);
            }
            else
            {
                MultimediaText::Set(multimedia->StreamingDevice, phone, phoneLength);
            }
        }

    public:
        static constexpr uint32_t MessageId = 0x123;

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
            if (length >= ConnectionTextOffset && (payload[0] >> 4) == ModeConnection)
            {
                ParseConnection(carState, payload, length);
                return;
            }
            if (length < CallInfoOffset || (payload[0] >> 4) != ModeOngoingCalls)
            {
                return;
            }

            using Call = MultimediaSnapshot::Call;
            const Call first = ToCall(payload[0] & 0x0F);
            const Call second = ToCall((payload[1] >> 2) & 0x0F);
            const bool firstTextSent = payload[1] & 0xC0;

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->HasPhone = true;
            multimedia->CallCount = static_cast<uint8_t>((first != Call::None) + (second != Call::None));
            multimedia->CallState = first != Call::None ? first : second;
            if (multimedia->CallState == Call::None)
            {
                multimedia->CallDurationSeconds = 0xFFFFFFFF;
            }

            const uint8_t* cursor = payload + CallInfoOffset;
            const uint8_t* text = nullptr;
            size_t textLength = 0;
            if (first != Call::None && firstTextSent &&
                MultimediaText::NextString(cursor, payload + length, text, textLength))
            {
                MultimediaText::Set(multimedia->Caller, text, textLength);
            }
            else
            {
                MultimediaText::Clear(multimedia->Caller);
            }
        }
};
#endif
