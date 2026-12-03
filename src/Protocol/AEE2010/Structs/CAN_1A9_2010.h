#pragma once

#ifndef _CAN_1A9_2010
    #define _CAN_1A9_2010

#include <stdint.h>

// CANID: 0x1A9_2010, the head unit's button requests (8 bytes, every 200 ms and on change)
const uint16_t CAN_ID_1A9_2010 = 0x1A9;

// Read right to left in documentation
union CAN_1A9_2010_Byte1Struct {
    struct {
        uint8_t reset_trip2           : 1; // bit 0
        uint8_t reset_trip1           : 1; // bit 1
        uint8_t artiv_button_pushed   : 1; // bit 2
        uint8_t cpk_menu_selection    : 2; // bit 3-4
        uint8_t telematics_active     : 1; // bit 5
        uint8_t emergency_call_active : 1; // bit 6
        uint8_t black_panel_active    : 1; // bit 7
    }data;
  uint8_t asByte;
};

#endif
