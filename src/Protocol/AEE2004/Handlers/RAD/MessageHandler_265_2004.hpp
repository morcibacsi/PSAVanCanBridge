#pragma once

#ifndef _MessageHandler_265_2004_h
    #define _MessageHandler_265_2004_h

#include <cstdint>
#include <cstring>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_265_2004.h"

class MessageHandler_265_2004 : public IMessageHandler<MessageHandler_265_2004>
{
    private:
        BusMessage message
        {
            .id = 0x265,
            .data = { 0 },
            .dataLength = 4,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 500,
            .offsetMs = 0,
            .isActive = false
        };

        // Status 1 is available and 2 working; 0 is not available and 3 still decoding RDS.
        static bool IsAvailable(uint8_t status)
        {
            return status == 1 || status == 2;
        }

    public:
        static constexpr uint32_t MessageId = 0x265;

        BusMessage Generate(CarState* carState)
        {
            // Sent by the head unit; the bridge only listens.
            return message;
        }

        void Parse(CarState* carState, const BusMessage& message)
        {
            if (carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) || message.dataLength < CAN_ID_265_2004_LEN)
            {
                return;
            }

            CAN_265_2004_Struct packet{};
            std::memcpy(&packet, message.data, sizeof(packet));

            auto multimedia = carState->Multimedia.Update(carState->CurrenTime);
            // The RDS indicator of the radio is the AF function.
            multimedia->HasRds = packet.Rds.data.af_activated;
            multimedia->RdsAvailable = IsAvailable(packet.Rds.data.af_status);
            multimedia->AlternativeFrequencies = packet.Rds.data.af_activated;
            multimedia->TrafficAnnouncements = packet.Rds.data.ta_activated;
            multimedia->TrafficAvailable = IsAvailable(packet.Rds.data.ta_status);
            multimedia->TrafficAnnouncementActive = packet.Rds.data.ta_out;
            multimedia->ProgrammeType = packet.CurrentPty;
        }
};
#endif
