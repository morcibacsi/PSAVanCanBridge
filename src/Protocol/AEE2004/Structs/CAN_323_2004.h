// CAN_323_2004.h
#pragma once

#ifndef _CAN_323_2004_h
    #define _CAN_323_2004_h

#include <stdint.h>

// CANID: 323
const uint16_t CAN_ID_323_2004 = 0x323;
const uint8_t CAN_ID_323_2004_LEN = 7;

// Read right to left in documentation
union CAN_323_2004_Byte5Struct {
    struct {
        uint8_t usb_player_status         : 3; // bit 0-2
        uint8_t unused_3_4                : 2; // bit 3-4
        uint8_t usb_access_in_progress    : 1; // bit 5
        uint8_t playback_mode             : 2; // bit 6-7
    } data;
    uint8_t asByte;
};

union CAN_323_2004_Byte6Struct {
    struct {
        uint8_t bluetooth_player_status   : 3; // bit 0-2
        uint8_t bluetooth_access          : 1; // bit 3
        uint8_t bluetooth_track_command   : 2; // bit 4-5
        uint8_t analog_player_status      : 1; // bit 6
        uint8_t unused_7                  : 1; // bit 7
    } data;
    uint8_t asByte;
};

// Read left to right in documentation
struct CAN_323_2004_Struct {
    uint8_t UsbStatus;
    uint8_t UsbLists;
    uint8_t Peripherals;
    uint8_t BluetoothLists;
    CAN_323_2004_Byte5Struct UsbPlayer;
    CAN_323_2004_Byte6Struct BluetoothPlayer;
    uint8_t ListUnderConstruction;
};

#endif
