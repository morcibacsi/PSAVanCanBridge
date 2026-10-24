// CAN_1A3_2010.h
#pragma once

#ifndef _CAN_1A3_2010_h
    #define _CAN_1A3_2010_h

#include <stdint.h>

// CANID: 1A3
const uint16_t CAN_ID_1A3_2010 = 0x1A3;
const uint8_t CAN_ID_1A3_2010_LEN = 7;

// Read left to right in documentation
struct CAN_1A3_2010_Struct {
    uint8_t Options;
    uint8_t Messages;
    uint8_t NetworkQuality;
    uint8_t BatteryPercent;
};

#endif
