// CAN_3A5_2004.h
#pragma once

#ifndef _CAN_3A5_2004_h
    #define _CAN_3A5_2004_h

#include <stdint.h>

// CANID: 3A5
const uint16_t CAN_ID_3A5_2004 = 0x3A5;
const uint8_t CAN_ID_3A5_2004_LEN = 6;

// Read right to left in documentation
union CAN_3A5_2004_Byte5Struct {
    struct {
        uint8_t elapsed_seconds           : 7; // bit 0-6
        uint8_t elapsed_negative          : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_3A5_2004_Byte6Struct {
    struct {
        uint8_t unused_0_6                : 7; // bit 0-6
        uint8_t manual_change             : 1; // bit 7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_3A5_2004_Struct {
    uint8_t TrackNumber;
    uint8_t DurationMinutes;
    uint8_t DurationSeconds;
    uint8_t ElapsedMinutes;
    CAN_3A5_2004_Byte5Struct ElapsedSeconds;
    CAN_3A5_2004_Byte6Struct Change;
};

#endif
