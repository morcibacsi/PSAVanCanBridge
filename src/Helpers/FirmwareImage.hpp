#pragma once

#include <cstddef>
#include <cstdint>

#ifndef PLATFORM_NATIVE
#include "sdkconfig.h"
#endif

// Facts about ESP application images (esp_image_header_t) shared by the firmware
// update endpoint and the device API, which reports the chip so the app can check
// an image before uploading it.
namespace FirmwareImage
{
    constexpr uint8_t MAGIC = 0xE9;           // ESP_IMAGE_HEADER_MAGIC, byte 0
    constexpr size_t CHIP_ID_OFFSET = 12;     // chip_id, little endian, bytes 12-13

    // ESP_CHIP_ID_* values.
    constexpr const char* ChipName(uint16_t chipId)
    {
        switch (chipId)
        {
            case 0x0000: return "ESP32";
            case 0x0002: return "ESP32-S2";
            case 0x0005: return "ESP32-C3";
            case 0x0009: return "ESP32-S3";
            case 0x000C: return "ESP32-C2";
            case 0x000D: return "ESP32-C6";
            case 0x0010: return "ESP32-H2";
            case 0x0012: return "ESP32-P4";
            default: return "an unknown chip";
        }
    }

#if defined(CONFIG_IDF_TARGET_ESP32C6)
    constexpr uint16_t RUNNING_CHIP_ID = 0x000D;
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
    constexpr uint16_t RUNNING_CHIP_ID = 0x0005;
#elif defined(CONFIG_IDF_TARGET_ESP32)
    constexpr uint16_t RUNNING_CHIP_ID = 0x0000;
#else
    constexpr uint16_t RUNNING_CHIP_ID = 0xFFFF;  // Host builds.
#endif
}
