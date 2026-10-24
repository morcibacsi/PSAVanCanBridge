// CAN_223_2010.h
#pragma once

#ifndef _CAN_223_2010_h
    #define _CAN_223_2010_h

#include <stdint.h>

// CANID: 223
const uint16_t CAN_ID_223_2010 = 0x223;
const uint8_t CAN_ID_223_2010_LEN = 8;

// Read right to left in documentation
union CAN_223_2010_Byte1Struct {
    struct {
        uint8_t unused_0_2                : 3; // bit 0-2
        uint8_t hours                     : 5; // bit 3-7
    } data;
    uint8_t asByte;
};
union CAN_223_2010_Byte2Struct {
    struct {
        uint8_t unused_0_1                : 2; // bit 0-1
        uint8_t value                     : 6; // bit 2-7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_223_2010_Struct {
    CAN_223_2010_Byte1Struct FirstCallHours;
    CAN_223_2010_Byte2Struct FirstCallMinutes;
    CAN_223_2010_Byte2Struct FirstCallSeconds;
};

#endif
