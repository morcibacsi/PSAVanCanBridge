#pragma once

#ifndef _CarSettings_h
    #define _CarSettings_h

#include <cstdint>

// The file contains the bytes as they are used in AEE2004 messages: 0x15B, 0x260, 0x1DB

// Configurable button (FCT_TCFG) codes. AEE2004: INFOS_PROFILS byte 8 bits 7-4 (0x15B/0x1DB/0x260).
const uint8_t CONFIGURABLE_BUTTON_2004_FUNCTION_STATUS          = 0b0000;
const uint8_t CONFIGURABLE_BUTTON_2004_BLACK_PANEL              = 0b0001;
const uint8_t CONFIGURABLE_BUTTON_2004_CEILING_LIGHT            = 0b0010;
const uint8_t CONFIGURABLE_BUTTON_2004_PROFILE_MENU             = 0b0011;
const uint8_t CONFIGURABLE_BUTTON_2004_CUSTOMIZATION_START_PAGE = 0b0100;
const uint8_t CONFIGURABLE_BUTTON_2004_ALERT_LOG                = 0b0101;
const uint8_t CONFIGURABLE_BUTTON_2004_FUNCTION_STATUS_2        = 0b0110;
const uint8_t CONFIGURABLE_BUTTON_2004_CUSTOMIZATION            = 0b1000;
const uint8_t CONFIGURABLE_BUTTON_2004_CMB_COLOR                = 0b1001;
const uint8_t CONFIGURABLE_BUTTON_2004_ALERT_CHECK              = 0b1010;
const uint8_t CONFIGURABLE_BUTTON_2004_NONE                     = 0b1111;

// AEE2010: ID_ECRAN_INFO_PROFILS 0x15B / ID_BSI_INF_PROFILS 0x260 byte 5 bits 3-0. Other values are unused.
const uint8_t CONFIGURABLE_BUTTON_2010_CEILING_LIGHT = 0b0000;
const uint8_t CONFIGURABLE_BUTTON_2010_BLACK_PANEL   = 0b0001;
const uint8_t CONFIGURABLE_BUTTON_2010_ALERT_LOG     = 0b0010;
const uint8_t CONFIGURABLE_BUTTON_2010_CUSTOMIZATION = 0b0011;
const uint8_t CONFIGURABLE_BUTTON_2010_CMB_COLOR     = 0b0100;
const uint8_t CONFIGURABLE_BUTTON_2010_MANUAL_CHECK  = 0b0101;
const uint8_t CONFIGURABLE_BUTTON_2010_NONE          = 0b1111;

// Conversions between the AEE2004 settings bytes (CarSettings_Struct) and the AEE2010 codes.
namespace CarSettingsConversion
{
    inline uint8_t ConfigurableButton2010To2004(uint8_t value)
    {
        switch (value)
        {
            case CONFIGURABLE_BUTTON_2010_CEILING_LIGHT: return CONFIGURABLE_BUTTON_2004_CEILING_LIGHT;
            case CONFIGURABLE_BUTTON_2010_BLACK_PANEL:   return CONFIGURABLE_BUTTON_2004_BLACK_PANEL;
            case CONFIGURABLE_BUTTON_2010_ALERT_LOG:     return CONFIGURABLE_BUTTON_2004_ALERT_LOG;
            case CONFIGURABLE_BUTTON_2010_CUSTOMIZATION: return CONFIGURABLE_BUTTON_2004_CUSTOMIZATION;
            case CONFIGURABLE_BUTTON_2010_CMB_COLOR:     return CONFIGURABLE_BUTTON_2004_CMB_COLOR;
            case CONFIGURABLE_BUTTON_2010_MANUAL_CHECK:  return CONFIGURABLE_BUTTON_2004_ALERT_CHECK;
            default:                                     return CONFIGURABLE_BUTTON_2004_NONE;
        }
    }

    inline uint8_t ConfigurableButton2004To2010(uint8_t value)
    {
        switch (value)
        {
            case CONFIGURABLE_BUTTON_2004_CEILING_LIGHT:            return CONFIGURABLE_BUTTON_2010_CEILING_LIGHT;
            case CONFIGURABLE_BUTTON_2004_BLACK_PANEL:              return CONFIGURABLE_BUTTON_2010_BLACK_PANEL;
            case CONFIGURABLE_BUTTON_2004_ALERT_LOG:                return CONFIGURABLE_BUTTON_2010_ALERT_LOG;
            case CONFIGURABLE_BUTTON_2004_CUSTOMIZATION:
            case CONFIGURABLE_BUTTON_2004_CUSTOMIZATION_START_PAGE: return CONFIGURABLE_BUTTON_2010_CUSTOMIZATION;
            case CONFIGURABLE_BUTTON_2004_CMB_COLOR:                return CONFIGURABLE_BUTTON_2010_CMB_COLOR;
            case CONFIGURABLE_BUTTON_2004_ALERT_CHECK:              return CONFIGURABLE_BUTTON_2010_MANUAL_CHECK;
            default:                                                return CONFIGURABLE_BUTTON_2010_NONE;
        }
    }

    // AEE2004 TEMPO_EXT_PHARE: 15 s per step. AEE2010 TEMPO_EXT_PHARE: 0 = 15 s, 1 = 30 s, 2 = 60 s.
    inline uint8_t FollowMeHome2010To2004(uint8_t value)
    {
        return value == 0 ? 1 : value == 1 ? 2 : 4;
    }

    inline uint8_t FollowMeHome2004To2010(uint8_t value)
    {
        return value <= 1 ? 0 : value == 2 ? 1 : 2;
    }

    // AEE2004 NUM_PROF2: 1 = profile 1, 2 = profile 2, 3 = manufacturer profile, 0 = unknown.
    // AEE2010 FCT_MENU_USER_PROFIL (0x260): 0 = default profile, 1 = user profile 1, 2 = user profile 2.
    inline uint8_t Profile2004To2010(uint8_t value)
    {
        return value == 1 || value == 2 ? value : 0;
    }

    // AEE2010 FCT_USER_PROFIL (0x15B): 0 = default, 1-3 = user profile 1-3. AEE2004 has no user
    // profile 3, so it returns 0 (no AEE2004 profile) for it.
    inline uint8_t Profile2010To2004(uint8_t value)
    {
        return value == 1 || value == 2 ? value : value == 0 ? 3 : 0;
    }
}

union CarSettings_Byte1Struct{
    struct {
        uint8_t profile_number : 2; // bit 1
        uint8_t data_valid     : 1; // bit 2
        uint8_t menu_visible   : 1; // bit 3
        uint8_t unknown47      : 4; // bit 4-7
    } data;
    uint8_t asByte;
};

union CarSettings_Byte2Struct{
    struct {
        uint8_t automatic_parking_brake                : 1; // bit 0
        uint8_t driver_welcome                         : 1; // bit 1
        uint8_t partial_window_drop                    : 1; // bit 2
        uint8_t locking_mode                           : 1; // bit 3
        uint8_t automatic_door_lock_when_leave_the_car : 1; // bit 4
        uint8_t trunk_is_closed_until_directly_opened  : 1; // bit 5
        uint8_t unused6                                : 1; // bit 6
        uint8_t selective_opening_key                  : 1; // bit 7
    } data;
    uint8_t asByte;
};

union CarSettings_Byte3Struct{
    struct {
        uint8_t follow_me_home_time          : 4; // bit 0-3 0: 0 seconds, 1: 15 seconds, 2: 30 seconds, 3: 45 seconds, 4: 60 seconds
        uint8_t automatic_headlights_enabled : 1; // bit 4
        uint8_t follow_me_home_enabled       : 1; // bit 5
        uint8_t unused6                      : 1; // bit 6
        uint8_t adaptive_lights              : 1; // bit 7
    } data;
    uint8_t asByte;
};

union CarSettings_Byte4Struct{
    struct {
        uint8_t highway_beam_enabled                   : 1; // bit 0
        uint8_t driver_welcome_exterior                : 1; // bit 1
        uint8_t unused25                               : 4; // bit 2-5
        uint8_t daylight_running_light_enabled         : 1; // bit 6
        uint8_t ambience_light                         : 1; // bit 7
    } data;
    uint8_t asByte;
};

union CarSettings_Byte5Struct{
    struct {
        uint8_t unused : 8; // bit 0-7
    } data;
    uint8_t asByte;
};

union CarSettings_Byte6Struct{
    struct {
        uint8_t unused03                               : 4; // bit 0-3
        uint8_t auto_rear_wiper_enabled                : 1; // bit 4
        uint8_t unused6                                : 1; // bit 5
        uint8_t aas_status                             : 2; // bit 6-7  0: none, 1: sound, 2: visual, 3: sound and visual
    } data;
    uint8_t asByte;
};

union CarSettings_Byte7Struct{
    struct {
        uint8_t unused                                 : 5; // bit 0-4
        uint8_t blind_spot_monitoring_type             : 2; // bit 5-6 (SAM: 0 none, 1 audio, 2 visual, 3 visual and audio)
        uint8_t securoscope                            : 1; // bit 7 (SECU)
    } data;
    uint8_t asByte;
};

union CarSettings_Byte8Struct{
    struct {
        uint8_t unused02                      : 3; // bit 0-2
        uint8_t dsg_enabled                   : 1; // bit 3
        uint8_t configurable_button_function  : 4; // bit 4-7
    } data;
    uint8_t asByte;
};

struct CarSettings_Struct {
    CarSettings_Byte1Struct Field1;
    CarSettings_Byte2Struct Field2;
    CarSettings_Byte3Struct Field3;
    CarSettings_Byte4Struct Field4;
    CarSettings_Byte5Struct Field5;
    CarSettings_Byte6Struct Field6;
    CarSettings_Byte7Struct Field7;
    CarSettings_Byte8Struct Field8;
    uint8_t ProfileNumber2010 = 0;
    uint8_t FollowMeHomeTime2010 = 0;
    uint8_t ConfigurableButtonFunction2010 = 0;
};
#endif
