#include "FuelTrackerEndpoints.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpUtils.hpp"
#include <cstdio>
#include <string>

const HttpRoute* FuelTrackerEndpoints::GetRoutes(size_t& count) const
{
    static constexpr HttpRoute routes[] =
    {
        { "/api/fuel_tracker.json", HTTP_GET, &DispatchToGroup<FuelTrackerEndpoints, &FuelTrackerEndpoints::GetData> },
        { "/api/fuel_tracker.json", HTTP_DELETE, &DispatchToGroup<FuelTrackerEndpoints, &FuelTrackerEndpoints::DeleteData> }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

esp_err_t FuelTrackerEndpoints::GetData(httpd_req_t *req)
{
    printf("GET /api/fuel_tracker.json\n");

    if (_fuelRefillTracker == nullptr)
    {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Fuel tracker is not available");
        return ESP_OK;
    }

    std::string data;
    FuelRefillTracker::PersistenceFileResult result = _fuelRefillTracker->GetPersistedData(data);
    if (result == FuelRefillTracker::PersistenceFileResult::NotFound)
    {
        httpd_resp_send_err(req, HTTPD_404_NOT_FOUND, "Fuel tracker data is not available");
        return ESP_OK;
    }
    if (result != FuelRefillTracker::PersistenceFileResult::Success)
    {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Failed to read fuel tracker data");
        return ESP_OK;
    }

    return HttpUtils::SendJsonText(req, data.data(), data.size());
}

esp_err_t FuelTrackerEndpoints::DeleteData(httpd_req_t *req)
{
    printf("DELETE /api/fuel_tracker.json\n");

    if (_fuelRefillTracker == nullptr)
    {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Fuel tracker is not available");
        return ESP_OK;
    }

    FuelRefillTracker::PersistenceFileResult result = _fuelRefillTracker->DeletePersistedData();
    if (result == FuelRefillTracker::PersistenceFileResult::NotFound)
    {
        httpd_resp_send_err(req, HTTPD_404_NOT_FOUND, "Fuel tracker data is not available");
        return ESP_OK;
    }
    if (result != FuelRefillTracker::PersistenceFileResult::Success)
    {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Failed to delete fuel tracker data");
        return ESP_OK;
    }

    static constexpr char deleted[] = "{\"deleted\":true}";
    HttpUtils::SendJsonText(req, deleted, sizeof(deleted) - 1);
    return ESP_OK;
}

const ApiCommand* FuelTrackerEndpoints::GetCommands(size_t& count) const
{
    static constexpr ApiCommand commands[] =
    {
        { "GET", "fuel_tracker.json", &DispatchCommandToGroup<FuelTrackerEndpoints, &FuelTrackerEndpoints::CommandGetData> },
        { "DELETE", "fuel_tracker.json", &DispatchCommandToGroup<FuelTrackerEndpoints, &FuelTrackerEndpoints::CommandDeleteData> }
    };
    count = sizeof(commands) / sizeof(commands[0]);
    return commands;
}

// The persisted history, or data null when none is stored yet (HTTP 404).
const char* FuelTrackerEndpoints::CommandGetData(const cJSON*, cJSON* reply)
{
    if (_fuelRefillTracker == nullptr)
        return "Fuel tracker is not available.";
    std::string text;
    const auto result = _fuelRefillTracker->GetPersistedData(text);
    if (result == FuelRefillTracker::PersistenceFileResult::NotFound)
    {
        cJSON_AddNullToObject(reply, "data");
        return nullptr;
    }
    if (result != FuelRefillTracker::PersistenceFileResult::Success)
        return "Failed to read fuel tracker data.";
    cJSON* json = cJSON_Parse(text.c_str());
    if (json == nullptr)
        return "Stored fuel tracker data is not valid JSON.";
    cJSON_AddItemToObject(reply, "data", json);
    return nullptr;
}

// data.deleted is false when there was nothing to delete (HTTP 404).
const char* FuelTrackerEndpoints::CommandDeleteData(const cJSON*, cJSON* reply)
{
    if (_fuelRefillTracker == nullptr)
        return "Fuel tracker is not available.";
    const auto result = _fuelRefillTracker->DeletePersistedData();
    if (result != FuelRefillTracker::PersistenceFileResult::Success &&
        result != FuelRefillTracker::PersistenceFileResult::NotFound)
        return "Failed to delete fuel tracker data.";
    cJSON* data = cJSON_AddObjectToObject(reply, "data");
    if (data != nullptr)
        cJSON_AddBoolToObject(data, "deleted", result == FuelRefillTracker::PersistenceFileResult::Success);
    return nullptr;
}
