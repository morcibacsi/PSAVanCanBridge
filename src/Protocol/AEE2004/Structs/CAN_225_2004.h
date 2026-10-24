// CAN_225_2004.h
#pragma once

#ifndef _CAN_225_2004_h
    #define _CAN_225_2004_h

#include <stdint.h>

// CANID: 225
const uint16_t CAN_ID_225_2004 = 0x225;
const uint8_t CAN_ID_225_2004_LEN = 5;

// Read right to left in documentation
union CAN_225_2004_Byte1Struct {
    struct {
        uint8_t search_status             : 4; // bit 0-3
        uint8_t tuner_sensitivity         : 1; // bit 4
        uint8_t search_direction          : 1; // bit 5
        uint8_t manual_tuning             : 1; // bit 6
        uint8_t display_list              : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_225_2004_Byte2Struct {
    struct {
        uint8_t unused_0_3                : 4; // bit 0-3
        uint8_t current_memory            : 4; // bit 4-7
    } data;
    uint8_t asByte;
};
union CAN_225_2004_Byte3Struct {
    struct {
        uint8_t unused_0_3                : 4; // bit 0-3
        uint8_t band                      : 3; // bit 4-6
        uint8_t pty_available             : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_225_2004_Byte4Struct {
    struct {
        uint8_t frequency_high            : 3; // bit 0-2
        uint8_t unused_3_7                : 5; // bit 3-7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_225_2004_Struct {
    CAN_225_2004_Byte1Struct Search;
    CAN_225_2004_Byte2Struct Memory;
    CAN_225_2004_Byte3Struct Band;
    CAN_225_2004_Byte4Struct FrequencyHigh;
    uint8_t FrequencyLow;
};

#endif
