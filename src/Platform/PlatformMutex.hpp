#pragma once

#include <cstdint>

#ifdef PLATFORM_NATIVE
#include <chrono>
#include <mutex>
#include <thread>

inline void PlatformSleepOneTick()
{
    std::this_thread::yield();
}

class PlatformRecursiveMutex
{
    std::recursive_timed_mutex _mutex;

public:
    bool Lock(uint32_t timeoutMs)
    {
        return _mutex.try_lock_for(std::chrono::milliseconds(timeoutMs));
    }

    void Unlock()
    {
        _mutex.unlock();
    }
};

#else
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

inline void PlatformSleepOneTick()
{
    vTaskDelay(1);
}

class PlatformRecursiveMutex
{
    SemaphoreHandle_t _mutex;

public:
    PlatformRecursiveMutex() : _mutex(xSemaphoreCreateRecursiveMutex()) {}

    bool Lock(uint32_t timeoutMs)
    {
        return xSemaphoreTakeRecursive(_mutex, pdMS_TO_TICKS(timeoutMs)) == pdTRUE;
    }

    void Unlock()
    {
        xSemaphoreGiveRecursive(_mutex);
    }
};
#endif

