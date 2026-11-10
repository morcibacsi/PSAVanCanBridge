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
    if (_carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2004) &&
        _carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010))
    {
        return "Multimedia controls require an AEE2004 or AEE2010 destination.";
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

namespace
{
    using Snapshot = MultimediaSnapshot;

    const char* SourceName(Snapshot::Source source)
    {
        static constexpr const char* names[] =
            { "unknown", "off", "tuner", "cd", "cdChanger", "aux", "usb", "ipod", "bluetooth", "phone", "other" };
        const size_t index = static_cast<size_t>(source);
        return index < sizeof(names) / sizeof(names[0]) ? names[index] : "unknown";
    }

    const char* PlayStateName(Snapshot::PlayState state)
    {
        static constexpr const char* names[] = { "unknown", "stopped", "playing", "paused", "fastForward", "rewind" };
        const size_t index = static_cast<size_t>(state);
        return index < sizeof(names) / sizeof(names[0]) ? names[index] : "unknown";
    }

    const char* BandName(Snapshot::Band band)
    {
        static constexpr const char* names[] = { nullptr, "FM1", "FM2", "FM3", "FMT", "MW", "LW", "DAB" };
        const size_t index = static_cast<size_t>(band);
        return index < sizeof(names) / sizeof(names[0]) ? names[index] : nullptr;
    }

    const char* TunerStateName(Snapshot::TunerState state)
    {
        static constexpr const char* names[] = { nullptr, "idle", "seeking", "list", "noReception" };
        const size_t index = static_cast<size_t>(state);
        return index < sizeof(names) / sizeof(names[0]) ? names[index] : nullptr;
    }

    const char* CallName(Snapshot::Call call)
    {
        static constexpr const char* names[] = { "none", "incoming", "outgoing", "active", "held" };
        const size_t index = static_cast<size_t>(call);
        return index < sizeof(names) / sizeof(names[0]) ? names[index] : "none";
    }

    // Unknown values are sent as null so the page can tell them from zero.
    void AddNumber(cJSON* json, const char* name, uint32_t value, uint32_t unknown)
    {
        if (value == unknown)
        {
            cJSON_AddNullToObject(json, name);
        }
        else
        {
            cJSON_AddNumberToObject(json, name, value);
        }
    }

    void AddFlag(cJSON* json, const char* name, bool known, bool value)
    {
        if (known)
        {
            cJSON_AddBoolToObject(json, name, value);
        }
        else
        {
            cJSON_AddNullToObject(json, name);
        }
    }
}

cJSON* DeviceApi::GetMultimedia() const
{
    // About 700 bytes: kept off the web server task's stack.
    std::unique_ptr<Snapshot> data(new Snapshot());
    const bool consistent = _carState->Multimedia.Read(*data);

    cJSON* json = cJSON_CreateObject();
    cJSON_AddNumberToObject(json, "protocol", _carState->DESTINATION_PROTOCOL);
    cJSON_AddNumberToObject(json, "radioType", _carState->RADIO_TYPE);
    if (!consistent || data->UpdatedAt == 0)
    {
        cJSON_AddNullToObject(json, "ageMs");
    }
    else
    {
        const uint64_t now = _carState->CurrenTime;
        cJSON_AddNumberToObject(json, "ageMs", now > data->UpdatedAt ? static_cast<double>(now - data->UpdatedAt) : 0);
    }
    AddFlag(json, "power", data->HasPower, data->Power);
    AddFlag(json, "mute", data->HasMute, data->Mute);
    AddNumber(json, "volume", data->Volume, Snapshot::UnknownByte);
    cJSON_AddStringToObject(json, "source", SourceName(data->ActiveSource));

    cJSON* media = cJSON_AddObjectToObject(json, "media");
    cJSON_AddStringToObject(media, "state", PlayStateName(data->Playback));
    cJSON_AddStringToObject(media, "title", data->Title);
    cJSON_AddStringToObject(media, "artist", data->Artist);
    cJSON_AddStringToObject(media, "album", data->Album);
    cJSON_AddStringToObject(media, "device", data->StreamingDevice);
    AddNumber(media, "track", data->TrackNumber, Snapshot::UnknownWord);
    AddNumber(media, "total", data->TrackCount, Snapshot::UnknownWord);
    AddNumber(media, "elapsed", data->ElapsedSeconds, Snapshot::UnknownWord);
    AddNumber(media, "duration", data->DurationSeconds, Snapshot::UnknownWord);

    cJSON* radio = cJSON_AddObjectToObject(json, "radio");
    const char* band = BandName(data->TunerBand);
    if (band == nullptr)
    {
        cJSON_AddNullToObject(radio, "band");
    }
    else
    {
        cJSON_AddStringToObject(radio, "band", band);
    }
    AddNumber(radio, "frequencyKhz", data->FrequencyKhz, 0);
    AddNumber(radio, "frequencySteps", data->FrequencySteps, Snapshot::UnknownWord);
    AddNumber(radio, "preset", data->Preset, Snapshot::UnknownByte);
    cJSON_AddStringToObject(radio, "name", data->StationName);
    cJSON_AddStringToObject(radio, "ensemble", data->Ensemble);
    const char* tuner = TunerStateName(data->Tuner);
    if (tuner == nullptr)
    {
        cJSON_AddNullToObject(radio, "tunerState");
    }
    else
    {
        cJSON_AddStringToObject(radio, "tunerState", tuner);
    }
    cJSON_AddStringToObject(radio, "text", data->RadioText);
    cJSON_AddBoolToObject(radio, "rds", data->HasRds);
    cJSON_AddBoolToObject(radio, "rdsAvailable", data->RdsAvailable);
    cJSON_AddBoolToObject(radio, "ta", data->TrafficAnnouncements);
    cJSON_AddBoolToObject(radio, "taAvailable", data->TrafficAvailable);
    cJSON_AddBoolToObject(radio, "taActive", data->TrafficAnnouncementActive);
    cJSON_AddBoolToObject(radio, "af", data->AlternativeFrequencies);
    AddNumber(radio, "pty", data->ProgrammeType, Snapshot::UnknownByte);

    cJSON* phone = cJSON_AddObjectToObject(json, "phone");
    cJSON_AddBoolToObject(phone, "available", data->HasPhone);
    AddFlag(phone, "connected", data->HasPhoneConnection, data->PhoneConnected);
    cJSON_AddStringToObject(phone, "operator", data->PhoneOperator);
    AddNumber(phone, "battery", data->PhoneBattery, Snapshot::UnknownByte);
    AddNumber(phone, "signal", data->PhoneSignal, Snapshot::UnknownByte);
    cJSON_AddStringToObject(phone, "call", CallName(data->CallState));
    cJSON_AddNumberToObject(phone, "calls", data->CallCount);
    cJSON_AddStringToObject(phone, "caller", data->Caller);
    AddNumber(phone, "duration", data->CallDurationSeconds, 0xFFFFFFFF);
    return json;
}
