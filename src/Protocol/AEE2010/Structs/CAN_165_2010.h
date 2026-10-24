// CAN_165_2010.h
#pragma once

#ifndef _CAN_165_2010_h
    #define _CAN_165_2010_h

#include <stdint.h>

// CANID: 165
const uint16_t CAN_ID_165_2010 = 0x165;
const uint8_t CAN_ID_165_2010_LEN = 5;

// Read right to left in documentation
union CAN_165_2010_Byte1Struct {
    struct {
        uint8_t usb_source_type           : 1; // bit 0
        uint8_t dynamics_compression      : 1; // bit 1
        uint8_t hifi_version              : 1; // bit 2
        uint8_t bi_tuner                  : 1; // bit 3
        uint8_t radio_on_request          : 1; // bit 4
        uint8_t mute                      : 1; // bit 5
        uint8_t ampli_on                  : 1; // bit 6
        uint8_t power                     : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_165_2010_Byte2Struct {
    struct {
        uint8_t timeshift_hold_request    : 1; // bit 0
        uint8_t usb_source                : 2; // bit 1-2
        uint8_t cd_changer_source         : 2; // bit 3-4
        uint8_t cd_source                 : 2; // bit 5-6
        uint8_t tuner_source              : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_165_2010_Byte3Struct {
    struct {
        uint8_t source_change_rejected    : 3; // bit 0-2
        uint8_t source_kml                : 1; // bit 3
        uint8_t source_selected           : 3; // bit 4-6
        uint8_t source_mix                : 1; // bit 7
    } data;
    uint8_t asByte;
};
union CAN_165_2010_Byte4Struct {
    struct {
        uint8_t bluetooth_source          : 2; // bit 0-1
        uint8_t digital_radio             : 3; // bit 2-4
        uint8_t cd_audio_compression      : 3; // bit 5-7
    } data;
    uint8_t asByte;
};
// Read left to right in documentation
struct CAN_165_2010_Struct {
    CAN_165_2010_Byte1Struct Status;
    CAN_165_2010_Byte2Struct Sources;
    CAN_165_2010_Byte3Struct Selection;
    CAN_165_2010_Byte4Struct Formats;
    uint8_t MixedChannel;
};

#endif
