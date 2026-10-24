// CAN_363_2004.h
#pragma once

#ifndef _CAN_363_2004_h
    #define _CAN_363_2004_h

#include <stdint.h>

// CANID: 363
const uint16_t CAN_ID_363_2004 = 0x363;
const uint8_t CAN_ID_363_2004_LEN = 8;

// Read right to left in documentation
union CAN_363_2004_Byte6Struct {
    struct {
        uint8_t elapsed_negative          : 1; // bit 0
        uint8_t list_type                 : 3; // bit 1-3
        uint8_t list_number_low           : 4; // bit 4-7
    } data;
    uint8_t asByte;
};
union CAN_363_2004_Byte7Struct {
    struct {
        uint8_t track_change_origin       : 2; // bit 0-1
        uint8_t elapsed_seconds           : 6; // bit 2-7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_363_2004_Struct {
    uint8_t TrackIndexHigh;
    uint8_t TrackIndexLow;
    uint8_t TrackCountHigh;
    uint8_t TrackCountLow;
    uint8_t ListNumberHigh;
    CAN_363_2004_Byte6Struct List;
    CAN_363_2004_Byte7Struct Elapsed;
    uint8_t ElapsedMinutes;
};

#endif
