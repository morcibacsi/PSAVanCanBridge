// CAN_325_2004.h
#pragma once

#ifndef _CAN_325_2004_h
    #define _CAN_325_2004_h

#include <stdint.h>

// CANID: 325
const uint16_t CAN_ID_325_2004 = 0x325;
const uint8_t CAN_ID_325_2004_LEN = 3;

// Read right to left in documentation
union CAN_325_2004_Byte1Struct {
    struct {
        uint8_t random_play               : 2; // bit 0-1
        uint8_t repeat                    : 2; // bit 2-3
        uint8_t track_mode                : 1; // bit 4
        uint8_t unused_5_6                : 2; // bit 5-6
        uint8_t list_requested            : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_325_2004_Byte2Struct {
    struct {
        uint8_t status                    : 3; // bit 0-2
        uint8_t text_available            : 1; // bit 3
        uint8_t disc_error                : 1; // bit 4
        uint8_t disc_upside_down          : 1; // bit 5
        uint8_t unused_6                  : 1; // bit 6
        uint8_t access_in_progress        : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_325_2004_Byte3Struct {
    struct {
        uint8_t unused_0_5                : 6; // bit 0-5
        uint8_t player_error              : 1; // bit 6
        uint8_t overheating               : 1; // bit 7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_325_2004_Struct {
    CAN_325_2004_Byte1Struct Mode;
    CAN_325_2004_Byte2Struct Player;
    CAN_325_2004_Byte3Struct Faults;
};

#endif
