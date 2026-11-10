// CAN_325_2010.h
#pragma once

#ifndef _CAN_325_2010_h
    #define _CAN_325_2010_h

#include <stdint.h>

// CANID: 325
const uint16_t CAN_ID_325_2010 = 0x325;
const uint8_t CAN_ID_325_2010_LEN = 4;

// Read right to left in documentation
union CAN_325_2010_Byte1Struct {
    struct {
        uint8_t cd_player_status          : 3; // bit 0-2
        uint8_t disc_type                 : 1; // bit 3
        uint8_t cd_overheating            : 1; // bit 4
        uint8_t disk_direction            : 1; // bit 5
        uint8_t cd_player_error           : 1; // bit 6
        uint8_t disc_error                : 1; // bit 7
    } data;
    uint8_t asByte;
};

union CAN_325_2010_Byte2Struct {
    struct {
        uint8_t bluetooth_player_status   : 3; // bit 0-2
        uint8_t usb_player_status         : 3; // bit 3-5
        uint8_t access_cd                 : 2; // bit 6-7
    } data;
    uint8_t asByte;
};

// Read left to right in documentation
struct CAN_325_2010_Struct {
    CAN_325_2010_Byte1Struct Cd;
    CAN_325_2010_Byte2Struct Players;
    uint8_t Access;
    uint8_t Errors;
};

#endif
