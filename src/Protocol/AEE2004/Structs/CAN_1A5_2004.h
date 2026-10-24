// CAN_1A5_2004.h
#pragma once

#ifndef _CAN_1A5_2004_h
    #define _CAN_1A5_2004_h

#include <stdint.h>

// CANID: 1A5
const uint16_t CAN_ID_1A5_2004 = 0x1A5;
const uint8_t CAN_ID_1A5_2004_LEN = 1;

// Read right to left in documentation
union CAN_1A5_2004_Byte1Struct {
    struct {
        uint8_t volume                    : 5; // bit 0-4
        uint8_t volume_change_origin      : 3; // bit 5-7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_1A5_2004_Struct {
    CAN_1A5_2004_Byte1Struct Volume;
};

#endif
