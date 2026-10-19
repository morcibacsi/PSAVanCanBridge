#include "DeviceApi.hpp"
#include "Helpers/FirmwareImage.hpp"

#include <cstdio>
#include <cstring>

std::unique_ptr<cJSON, cJSONDeleter> DeviceApi::GetConfig()
{
    if (_configFile == nullptr)
    {
        printf("Config file is null\n");
        return nullptr;
    }
    return _configFile->GetAsJson();
}

void DeviceApi::SaveConfig(const char* json)
{
    _configFile->SaveJson(json);
    _configFile->Read();
}

cJSON* DeviceApi::GetTime() const
{
    cJSON *json = cJSON_CreateObject();
    cJSON_AddNumberToObject(json, "hour", _carState->Hour);
    cJSON_AddNumberToObject(json, "minute", _carState->Minute);
    cJSON_AddNumberToObject(json, "second", _carState->Second);
    cJSON_AddNumberToObject(json, "day", _carState->MDay);
    cJSON_AddNumberToObject(json, "month", _carState->Month);
    cJSON_AddNumberToObject(json, "year", _carState->Year);
    cJSON_AddStringToObject(json, "firmware_version", _carState->Version);
    // The app checks a firmware image against this before uploading it.
    cJSON_AddStringToObject(json, "chip", FirmwareImage::ChipName(FirmwareImage::RUNNING_CHIP_ID));
    return json;
}

void DeviceApi::SetTime(const cJSON* time)
{
    const double year = cJSON_GetNumberValue(cJSON_GetObjectItem(time, "year"));
    const double month = cJSON_GetNumberValue(cJSON_GetObjectItem(time, "month"));
    const double day = cJSON_GetNumberValue(cJSON_GetObjectItem(time, "day"));
    const double hour = cJSON_GetNumberValue(cJSON_GetObjectItem(time, "hour"));
    const double minute = cJSON_GetNumberValue(cJSON_GetObjectItem(time, "minute"));
    const cJSON* secondItem = cJSON_GetObjectItem(time, "second");
    const double second = cJSON_IsNumber(secondItem) ? cJSON_GetNumberValue(secondItem) : 0;

    printf("Set time: %04d-%02d-%02d %02d:%02d:%02d\n", (int)year, (int)month, (int)day, (int)hour, (int)minute, (int)second);
    _dateTimeProvider->SetDateTime((int)year, (int)month, (int)day, (int)hour, (int)minute, (int)second);
}

void DeviceApi::RequestVinRead(int radioType)
{
    _carState->RADIO_TYPE = radioType;
    printf("Request VIN read, radio type: %d\n", _carState->RADIO_TYPE);

    if (_immediateSignalCallback)
    {
        _immediateSignalCallback(ImmediateSignal::StartVinRead);
    }
}

const char* DeviceApi::RequestMultimediaControl(const cJSON* data)
{
    if (_carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010))
    {
        return "Multimedia controls require an AEE2010 destination.";
    }
    const char* action = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(data, "action"));
    if (!cJSON_IsObject(data) || action == nullptr)
    {
        return "Expected a multimedia action.";
    }
    using Action = MultimediaControl::Action;
    static constexpr struct { const char* name; Action action; } actions[] =
    {
        {"previous", Action::Previous}, {"next", Action::Next},
        {"volumeDown", Action::VolumeDown}, {"volumeUp", Action::VolumeUp},
        {"mute", Action::Mute}, {"source", Action::Source}
    };
    for (const auto& entry : actions)
    {
        if (strcmp(action, entry.name) == 0)
        {
            return _carState->MultimediaControlState.Request(entry.action) ? nullptr :
                "A remote button press is already in progress. Tap again shortly.";
        }
    }
    return "Unknown multimedia action.";
}
