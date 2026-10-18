#pragma once
#include <cstdint>
using SemaphoreHandle_t = void*;
using TaskHandle_t = void*;
constexpr int portMAX_DELAY = -1;
constexpr int pdPASS = 1;
#define pdMS_TO_TICKS(ms) (ms)
