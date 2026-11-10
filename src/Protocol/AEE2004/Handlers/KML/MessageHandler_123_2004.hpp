#pragma once

#ifndef _MessageHandler_123_2004_h
    #define _MessageHandler_123_2004_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../../IsoTpReassembler.hpp"

// Telephone data from the hands-free kit (KML) to the display as an ISO-TP transfer, flow
// control 0x29F from the display. Three modes are decoded: calls (the state of up to two calls
// and the first available caller text, name or number), operator (the network's name) and
// streaming (the phone's name).
class MessageHandler_123_2004 : public IMessageHandler<MessageHandler_123_2004>
{
    private:
        static constexpr uint8_t ModeCall = 1;
        static constexpr uint8_t ModeOperator = 2;
        static constexpr uint8_t ModeStreaming = 4;
        static constexpr size_t OperatorNameOffset = 2;
        static constexpr uint8_t StreamingDisconnected = 2;
        static constexpr size_t StreamingNameOffset = 1;
        static constexpr size_t CallInfoOffset = 3;
        static constexpr size_t CallInfoLength = 20;

        IsoTpReassembler<96> _transport;

        BusMessage message
        {
            .id = 0x123,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 1000,
            .offsetMs = 0,
            .isActive = false
        };

        // type: 2 incoming, 1 outgoing (a captured incoming call is type 2, the reverse of PSA-RE's
        // old list); status per the KML call status list.
        static MultimediaSnapshot::Call ToCall(uint8_t type, uint8_t status)
        {
            using Call = MultimediaSnapshot::Call;
            switch (status)
            {
                case 3: return type == 1 ? Call::Outgoing : Call::Incoming;
                case 4: return Call::Active;
                case 5: return Call::Held;
                case 6: return Call::Outgoing;
                case 8: return Call::Incoming;
                default: return Call::None;
            }
        }

    public:
        static constexpr uint32_t MessageId = 0x123;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the hands-free kit; the bridge only listens.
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
            if (length >= OperatorNameOffset && (payload[0] >> 4) == ModeOperator)
            {
                // The texts fill their slots in flag order, so an announced operator comes first.
                auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
                if ((payload[1] & 0x80) && length > OperatorNameOffset)
                {
                    const size_t available = length - OperatorNameOffset;
                    MultimediaText::Set(multimedia->PhoneOperator, payload + OperatorNameOffset,
                        available < CallInfoLength ? available : CallInfoLength);
                }
                else
                {
                    MultimediaText::Clear(multimedia->PhoneOperator);
                }
                return;
            }
            if (length >= 1 && (payload[0] >> 4) == ModeStreaming)
            {
                auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
                if (((payload[0] >> 1) & 0x03) == StreamingDisconnected)
                {
                    MultimediaText::Clear(multimedia->StreamingDevice);
                }
                else if ((payload[0] & 0x01) && length > StreamingNameOffset)
                {
                    const size_t available = length - StreamingNameOffset;
                    MultimediaText::Set(multimedia->StreamingDevice, payload + StreamingNameOffset,
                        available < CallInfoLength ? available : CallInfoLength);
                }
                return;
            }
            if (length < CallInfoOffset || (payload[0] >> 4) != ModeCall)
            {
                return;
            }

            using Call = MultimediaSnapshot::Call;
            const Call first = ToCall(payload[1] >> 6, (payload[1] >> 2) & 0x0F);
            const Call second = ToCall(payload[2] >> 6, (payload[2] >> 2) & 0x0F);
            const bool firstTextAvailable = payload[1] & 0x03;

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            multimedia->HasPhone = true;
            multimedia->CallCount = static_cast<uint8_t>((first != Call::None) + (second != Call::None));
            multimedia->CallState = first != Call::None ? first : second;
            if (multimedia->CallState == Call::None)
            {
                multimedia->CallDurationSeconds = 0xFFFFFFFF;
            }
            if (first != Call::None && firstTextAvailable && length > CallInfoOffset)
            {
                const size_t available = length - CallInfoOffset;
                MultimediaText::Set(multimedia->Caller, payload + CallInfoOffset,
                    available < CallInfoLength ? available : CallInfoLength);
            }
            else
            {
                MultimediaText::Clear(multimedia->Caller);
            }
        }
};
#endif
