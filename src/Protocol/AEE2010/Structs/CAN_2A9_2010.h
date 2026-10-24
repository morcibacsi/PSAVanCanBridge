// CAN_2A9_2010.h
#pragma once

#ifndef _CAN_2A9_2010_h
    #define _CAN_2A9_2010_h

#include <stdint.h>

// CANID: 2A9
const uint16_t CAN_ID_2A9_2010 = 0x2A9;
const uint8_t CAN_ID_2A9_2010_LEN = 3;

// Read right to left in documentation
union CAN_2A9_2010_Byte1Struct {
    struct {
        uint8_t level                     : 7; // bit 0-6
        uint8_t unused_7                  : 1; // bit 7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_2A9_2010_Struct {
    CAN_2A9_2010_Byte1Struct Battery;
    CAN_2A9_2010_Byte1Struct Signal;
    uint8_t Internet;
};

#endif
