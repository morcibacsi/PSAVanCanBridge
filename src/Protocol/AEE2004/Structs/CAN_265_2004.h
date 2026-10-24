// CAN_265_2004.h
#pragma once

#ifndef _CAN_265_2004_h
    #define _CAN_265_2004_h

#include <stdint.h>

// CANID: 265
const uint16_t CAN_ID_265_2004 = 0x265;
const uint8_t CAN_ID_265_2004_LEN = 4;

// Read right to left in documentation
union CAN_265_2004_Byte1Struct {
    struct {
        uint8_t regional_mode             : 1; // bit 0
        uint8_t ta_out                    : 1; // bit 1
        uint8_t ta_status                 : 2; // bit 2-3
        uint8_t ta_activated              : 1; // bit 4
        uint8_t af_status                 : 2; // bit 5-6
        uint8_t af_activated              : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_265_2004_Byte2Struct {
    struct {
        uint8_t unused_0                  : 1; // bit 0
        uint8_t tmc_status                : 2; // bit 1-2
        uint8_t tmc_activated             : 1; // bit 3
        uint8_t pty_status                : 2; // bit 4-5
        uint8_t pty_mode                  : 2; // bit 6-7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_265_2004_Struct {
    CAN_265_2004_Byte1Struct Rds;
    CAN_265_2004_Byte2Struct Pty;
    uint8_t SelectedPty;
    uint8_t CurrentPty;
};

#endif
