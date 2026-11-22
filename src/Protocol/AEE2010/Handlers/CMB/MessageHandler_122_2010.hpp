#pragma once

#ifndef _MessageHandler_122_2010_h
    #define _MessageHandler_122_2010_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"

/*
    MULTIPLEXED_BUTTONS_STATUS_2 of the FMUX front panel (PSA-RE AEE2010 LS.INFO-DIV 122):
    bytes 1-6 key states (key 1 = byte 1 bit 7 ... key 44 = byte 6 bit 4, key 45 bit 3, BP key bit 2),
    byte 6 bits 1-0 knob 1/2 sync request (1 = no synchronization requested),
    bytes 7-8 knob 1/2 step counters.
    There is no physical panel to read; keys and knob steps come from FrontPanelControlState.
*/
class MessageHandler_122_2010 : public IMessageHandler<MessageHandler_122_2010>
{
    private:
        BusMessage message
        {
            .id = 0x122,
            .data = { 0 },
            .dataLength = 8,
            .protocol = ProtocolType::AEE2010,
            .periodicityMs = 200,
            .offsetMs = 0,
            .isActive = true
        };
    public:
        static constexpr uint32_t MessageId = 0x122;

        BusMessage Generate(CarState* carState)
        {
            message.data[0] = 0x00;
            message.data[1] = 0x00;
            message.data[2] = 0x00;
            message.data[3] = 0x00;
            message.data[4] = 0x00;
            message.data[5] = 0x03; // no knob synchronization requested, so knob steps count
            message.data[6] = 0x00;
            message.data[7] = 0x00;

            BusMessage output = message;
            carState->FrontPanelControlState.Apply(output.data, output.dataLength);
            return output;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {

        }
};
#endif
