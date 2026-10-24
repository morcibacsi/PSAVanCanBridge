// CAN_3A5_2010.h
#pragma once

#ifndef _CAN_3A5_2010_h
    #define _CAN_3A5_2010_h

#include <stdint.h>

// CANID: 3A5
const uint16_t CAN_ID_3A5_2010 = 0x3A5;
const uint8_t CAN_ID_3A5_2010_LEN = 8;

// Read right to left in documentation
union CAN_3A5_2010_Byte4Struct {
    struct {
        uint8_t elapsed_seconds           : 6; // bit 0-5
        uint8_t track_change_origin       : 2; // bit 6-7
    } data;
    uint8_t asByte;
};
union CAN_3A5_2010_Byte5Struct {
    struct {
        uint8_t text_data_available       : 2; // bit 0-1
        uint8_t list_type                 : 3; // bit 2-4
        uint8_t source                    : 3; // bit 5-7
    } data;
    uint8_t asByte;
};
union CAN_3A5_2010_Byte8Struct {
    struct {
        uint8_t unused_0_3                : 4; // bit 0-3
        uint8_t playback_mode             : 2; // bit 4-5
        uint8_t repeat_mode               : 2; // bit 6-7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_3A5_2010_Struct {
    uint8_t TrackNumberHigh;
    uint8_t TrackNumberLow;
    uint8_t ElapsedMinutes;
    CAN_3A5_2010_Byte4Struct Elapsed;
    CAN_3A5_2010_Byte5Struct Media;
    uint8_t TrackCountHigh;
    uint8_t TrackCountLow;
    CAN_3A5_2010_Byte8Struct Mode;
};

#endif
