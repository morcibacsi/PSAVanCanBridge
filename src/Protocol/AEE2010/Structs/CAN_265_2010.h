// CAN_265_2010.h
#pragma once

#ifndef _CAN_265_2010_h
    #define _CAN_265_2010_h

#include <stdint.h>

// CANID: 265
const uint16_t CAN_ID_265_2010 = 0x265;
const uint8_t CAN_ID_265_2010_LEN = 4;

// Read right to left in documentation
union CAN_265_2010_Byte1Struct {
    struct {
        uint8_t unused_0                  : 1; // bit 0
        uint8_t ta_out                    : 1; // bit 1
        uint8_t ta_status                 : 2; // bit 2-3
        uint8_t ta_activated              : 1; // bit 4
        uint8_t af_status                 : 2; // bit 5-6
        uint8_t af_activated              : 1; // bit 7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_265_2010_Struct {
    CAN_265_2010_Byte1Struct Rds;
    uint8_t CurrentPty;
    uint8_t Dab;
    uint8_t RadioText;
};

#endif
