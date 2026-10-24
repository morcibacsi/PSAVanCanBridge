#pragma once

#include <memory>
#include "cJSON.h"
#include "../CarState.hpp"
#include "../ConfigFile.hpp"
#include "../../Application/IDateTimeProvider.hpp"
#include "../../Protocol/ImmediateSignal.hpp"

// Device commands shared by the HTTP API and the Setup WebSocket API.
// Transport independent: callers parse requests and send the responses.
class DeviceApi
{
  public:
    DeviceApi(
        CarState* carState,
        ConfigFile* configFile,
        IDateTimeProvider* dateTimeProvider,
        ImmediateSignalCallback immediateSignalCallback
    ) : _carState(carState),
        _configFile(configFile),
        _dateTimeProvider(dateTimeProvider),
        _immediateSignalCallback(immediateSignalCallback)
    {
    }

    // Returns nullptr when the configuration cannot be read.
    std::unique_ptr<cJSON, cJSONDeleter> GetConfig();
    // Stores the configuration JSON text and reloads it into CarState.
    void SaveConfig(const char* json);

    // Current date, time and firmware version; the caller owns the result.
    cJSON* GetTime() const;
    // Expects year, month, day, hour, minute and an optional second.
    void SetTime(const cJSON* time);

    void RequestVinRead(int radioType);
    const char* RequestMultimediaControl(const cJSON* data);
    // What the head unit reports on the destination bus; the caller owns the result.
    cJSON* GetMultimedia() const;

  private:
    CarState* _carState = nullptr;
    ConfigFile* _configFile = nullptr;
    IDateTimeProvider* _dateTimeProvider = nullptr;
    ImmediateSignalCallback _immediateSignalCallback = nullptr;
};
