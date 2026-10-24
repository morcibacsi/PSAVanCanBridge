// CAN_225_2010.h
#pragma once

#ifndef _CAN_225_2010_h
    #define _CAN_225_2010_h

#include <stdint.h>

// CANID: 225
const uint16_t CAN_ID_225_2010 = 0x225;
const uint8_t CAN_ID_225_2010_LEN = 6;

// Read right to left in documentation
union CAN_225_2010_Byte1Struct {
    struct {
        uint8_t current_memory            : 4; // bit 0-3
        uint8_t search_status             : 4; // bit 4-7
    } data;
    uint8_t asByte;
};
union CAN_225_2010_Byte2Struct {
    struct {
        uint8_t frequency_high            : 3; // bit 0-2
        uint8_t unused_3_4                : 2; // bit 3-4
        uint8_t band                      : 3; // bit 5-7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_225_2010_Struct {
    CAN_225_2010_Byte1Struct Search;
    CAN_225_2010_Byte2Struct Band;
    uint8_t FrequencyLow;
    uint8_t TunerLevel;
    uint8_t Stream;
    uint8_t Encoding;
};

#endif
