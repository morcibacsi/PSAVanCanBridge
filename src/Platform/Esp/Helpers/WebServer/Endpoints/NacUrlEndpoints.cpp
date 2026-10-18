#include "NacUrlEndpoints.hpp"
#include "Platform/Esp/Helpers/Wifi/WifiManager.hpp"
#include "Protocol/ProtocolType.hpp"
#include "esp_netif.h"
#include <cstdio>
#include <cstring>

namespace
{
    void AddIp(cJSON* object, const char* name, const uint8_t ip[4])
    {
        char text[16];
        snprintf(text, sizeof(text), "%u.%u.%u.%u", ip[0], ip[1], ip[2], ip[3]);
        cJSON_AddStringToObject(object, name, text);
    }

    // The station address when Wi-Fi station mode has one.
    bool GetStationIp(uint8_t ip[4])
    {
        esp_netif_t* netif = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
        esp_netif_ip_info_t info = {};
        if (netif == nullptr || !esp_netif_is_netif_up(netif) ||
            esp_netif_get_ip_info(netif, &info) != ESP_OK || info.ip.addr == 0)
        {
            return false;
        }
        // esp_ip4_addr_t is in network byte order.
        const uint32_t address = info.ip.addr;
        ip[0] = address & 0xFF;
        ip[1] = (address >> 8) & 0xFF;
        ip[2] = (address >> 16) & 0xFF;
        ip[3] = (address >> 24) & 0xFF;
        return true;
    }

    NacUrlJob::Action ParseAction(const char* text)
    {
        if (text == nullptr) return NacUrlJob::Action::None;
        if (strcmp(text, "read") == 0) return NacUrlJob::Action::Read;
        if (strcmp(text, "set") == 0) return NacUrlJob::Action::Set;
        if (strcmp(text, "restore") == 0) return NacUrlJob::Action::Restore;
        if (strcmp(text, "restart") == 0) return NacUrlJob::Action::Restart;
        return NacUrlJob::Action::None;
    }

    const char* StateName(NacUrlJob::State state)
    {
        switch (state)
        {
            case NacUrlJob::State::Running: return "running";
            case NacUrlJob::State::Done: return "done";
            case NacUrlJob::State::Failed: return "failed";
            default: return "idle";
        }
    }
}

const ApiCommand* NacUrlEndpoints::GetCommands(size_t& count) const
{
    static constexpr ApiCommand commands[] =
    {
        { "POST", "nacUrl", &DispatchCommandToGroup<NacUrlEndpoints, &NacUrlEndpoints::CommandStart> },
        { "GET", "nacUrl", &DispatchCommandToGroup<NacUrlEndpoints, &NacUrlEndpoints::CommandStatus> }
    };
    count = sizeof(commands) / sizeof(commands[0]);
    return commands;
}

// data {action: read|set|restore|restart, ip: "a.b.c.d" for set}; replies at
// once, the job runs on the destination task.
const char* NacUrlEndpoints::CommandStart(const cJSON* data, cJSON*)
{
    const NacUrlJob::Action action = ParseAction(cJSON_GetStringValue(cJSON_GetObjectItem(data, "action")));
    if (action == NacUrlJob::Action::None)
        return "Unknown action.";
    uint8_t ip[4] = {};
    if (action == NacUrlJob::Action::Set &&
        !NacUrl::ParseIpv4(cJSON_GetStringValue(cJSON_GetObjectItem(data, "ip")), ip))
        return "Invalid IP address.";
    if (_job == nullptr || _carState->DESTINATION_PROTOCOL != static_cast<uint8_t>(ProtocolType::AEE2010))
        return "The destination protocol must be AEE2010.";
    if (_carState->DiagConnected)
        return "A diagnostic client is connected.";
    if (!_job->Start(action, ip))
        return "Another NAC job is running.";
    return nullptr;
}

const char* NacUrlEndpoints::CommandStatus(const cJSON*, cJSON* reply)
{
    cJSON* data = cJSON_AddObjectToObject(reply, "data");
    if (data == nullptr)
        return "Out of memory.";

    const NacUrlJob::Status status = _job != nullptr ? _job->GetStatus() : NacUrlJob::Status{};
    cJSON_AddStringToObject(data, "state", StateName(status.state));
    if (status.action != NacUrlJob::Action::None)
        cJSON_AddStringToObject(data, "action", NacUrlJob::ActionName(status.action));
    if (status.state == NacUrlJob::State::Running)
    {
        cJSON_AddNumberToObject(data, "step", status.step);
        cJSON_AddNumberToObject(data, "steps", status.steps);
    }
    if (status.state == NacUrlJob::State::Failed)
        cJSON_AddStringToObject(data, "error", status.error);
    if (status.state == NacUrlJob::State::Done)
    {
        cJSON* result = cJSON_AddObjectToObject(data, "result");
        if (result != nullptr && status.action == NacUrlJob::Action::Restart)
        {
            cJSON_AddBoolToObject(result, "restartRequested", status.restartRequested);
        }
        else if (result != nullptr && status.hasUrl)
        {
            cJSON_AddStringToObject(result, "kind", NacUrl::KindName(status.kind));
            if (status.kind == NacUrl::Kind::Bridge)
                AddIp(result, "ip", status.ip);
            cJSON_AddStringToObject(result, "url", status.url);
        }
    }

    cJSON_AddStringToObject(data, "apIp", WifiManager::AP_IP_ADDRESS);
    uint8_t stationIp[4];
    if (GetStationIp(stationIp))
        AddIp(data, "staIp", stationIp);
    return nullptr;
}
