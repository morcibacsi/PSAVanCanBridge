#pragma once

#ifndef _MessageHandler_167_h
    #define _MessageHandler_167_h

#include <cstdint>

#include "../../../IMessageHandler.hpp"
#include "../../Structs/CAN_167_2004.h"
#include "../../../../Helpers/TripResetRequest.hpp"

class MessageHandler_167 : public IMessageHandler<MessageHandler_167>
{
    private:
        BusMessage message
        {
            .id = MessageId,
            .data = {0},
            .dataLength = 8,
            .protocol = ProtocolType::AEE2004,
            .periodicityMs = 100,
            .offsetMs = 65,
            .isActive = false
        };
    public:
        static constexpr uint32_t MessageId = 0x167;

        BusMessage Generate(CarState* carState)
        {
            // Sent only to an AEE2004 car whose display the bridge emulates. Silent with the
            // ignition off, so the network can sleep.
            message.isActive = carState->SOURCE_PROTOCOL == static_cast<uint8_t>(ProtocolType::AEE2004)
                && carState->EMULATE_DISPLAY_ON_SOURCE
                && carState->Ignition;

            Can2004_167Byte1 byte1{};
            byte1.data.trip_data_on_odometer = ODOMETER_TRIP_INFO_NOT_MANAGED_BY_EMF;
            byte1.data.reset_maintenance     = MAINTENANCE_RESET_NOT_REQUESTED;
            byte1.data.reset_trip1           = TripResetRequest::Trip1(carState);
            byte1.data.reset_trip2           = TripResetRequest::Trip2(carState);

            message.data[0] = byte1.asByte;
            message.data[1] = CAN2004_167_GENERAL_REQUEST_IDLE;
            message.data[2] = 0xFF; // total trip mileage not available
            message.data[3] = 0xFF;
            message.data[4] = 0x7F; // no interactive message displayed
            message.data[5] = 0xFF;
            message.data[6] = 0x00;
            message.data[7] = 0x00;

            return message;
        }

        void Parse(CarState* carState, const BusMessage& msg)
        {
            CAN2004_167Struct packet;
            std::memcpy(&packet, msg.data, sizeof(packet));

            carState->CurrentEmfMode = packet.EMFRequest.data.trip_data_on_odometer;
        }
};
#endif
