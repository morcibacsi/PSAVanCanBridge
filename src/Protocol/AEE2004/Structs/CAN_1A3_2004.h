// CAN_1A3_2004.h
#pragma once

#ifndef _CAN_1A3_2004_h
    #define _CAN_1A3_2004_h

#include <stdint.h>

// CANID: 1A3
const uint16_t CAN_ID_1A3_2004 = 0x1A3;
const uint8_t CAN_ID_1A3_2004_LEN = 7;

// Read right to left in documentation
union CAN_1A3_2004_Byte1Struct {
    struct {
        uint8_t roaming                   : 1; // bit 0
        uint8_t auto_pickup               : 1; // bit 1
        uint8_t secret_mode               : 1; // bit 2
        uint8_t headset_profile           : 1; // bit 3
        uint8_t connection_error          : 1; // bit 4
        uint8_t manual_connection         : 1; // bit 5
        uint8_t connecting                : 1; // bit 6
        uint8_t connected                 : 1; // bit 7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_1A3_2004_Struct {
    CAN_1A3_2004_Byte1Struct Connection;
    uint8_t Messages;
    uint8_t NetworkQuality;
    uint8_t BatteryPercent;
};

#endif
