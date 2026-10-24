#include "DeviceApiEndpoints.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpUtils.hpp"
#include <cstdio>
#include <cstring>

const HttpRoute* DeviceApiEndpoints::GetRoutes(size_t& count) const
{
    static constexpr HttpRoute routes[] =
    {
        { "/api/time", HTTP_GET, &DispatchToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::GetTime> },
        { "/api/reboot", HTTP_GET, &DispatchToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::GetReboot> },
        { "/api/getVin", HTTP_GET, &DispatchToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::GetVin> },
        { "/api/config.json", HTTP_GET, &DispatchToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::GetConfig> },
        { "/api/config", HTTP_POST, &DispatchToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::PostConfig> },
        { "/api/time", HTTP_POST, &DispatchToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::PostTime> }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

esp_err_t DeviceApiEndpoints::GetTime(httpd_req_t *req)
{
    cJSON *json = _deviceApi->GetTime();
    HttpUtils::SendJson(req, json);
    cJSON_Delete(json);

    return ESP_OK;
}

esp_err_t DeviceApiEndpoints::PostTime(httpd_req_t *req)
{
    cJSON* root = HttpUtils::ReceiveJsonBody(req, HttpUtils::MAX_SMALL_JSON_BODY_LENGTH);
    if (root == nullptr)
    {
        return ESP_FAIL;
    }

    _deviceApi->SetTime(root);
    cJSON_Delete(root);

    return HttpUtils::SendOkResponse(req, "Time saved");
}

esp_err_t DeviceApiEndpoints::GetReboot(httpd_req_t *req)
{
    // Send a 200 OK response with no content
    httpd_resp_send(req, NULL, 0);
    HttpUtils::RestartAfterResponse();
    return ESP_OK;
}

esp_err_t DeviceApiEndpoints::GetVin(httpd_req_t *req)
{
    // Send a 200 OK response with no content
    httpd_resp_send(req, NULL, 0);
    _deviceApi->RequestVinRead(req->uri[strlen(req->uri) - 1] - '0');
    return ESP_OK;
}

esp_err_t DeviceApiEndpoints::GetConfig(httpd_req_t *req)
{
    printf("GET /api/config\n");

    auto config = _deviceApi->GetConfig();
    if (config)
    {
        HttpUtils::SendJson(req, config.get());
    }
    else
    {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Failed to read config file");
    }
    return ESP_OK;
}

esp_err_t DeviceApiEndpoints::PostConfig(httpd_req_t *req)
{
    printf("POST /api/config\n");
    printf("Content length: %d\n", req->content_len);

    char* content = HttpUtils::ReceiveRequestBody(req, req->content_len);
    if (content == nullptr)
    {
        return ESP_FAIL;
    }

    //printf("Received config: %s\n", content);
    _deviceApi->SaveConfig(content);

    free(content);
    return HttpUtils::SendOkResponse(req, "Config saved");
}

const ApiCommand* DeviceApiEndpoints::GetCommands(size_t& count) const
{
    static constexpr ApiCommand commands[] =
    {
        { "GET", "config.json", &DispatchCommandToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::CommandGetConfig> },
        { "POST", "config", &DispatchCommandToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::CommandSaveConfig> },
        { "GET", "time", &DispatchCommandToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::CommandGetTime> },
        { "POST", "time", &DispatchCommandToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::CommandSetTime> },
        { "GET", "reboot", &DispatchCommandToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::CommandReboot>, true },
        { "GET", "getVin", &DispatchCommandToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::CommandRequestVinRead> },
        { "POST", "multimediaControl", &DispatchCommandToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::CommandMultimediaControl> },
        { "GET", "multimedia", &DispatchCommandToGroup<DeviceApiEndpoints, &DeviceApiEndpoints::CommandGetMultimedia> }
    };
    count = sizeof(commands) / sizeof(commands[0]);
    return commands;
}

const char* DeviceApiEndpoints::CommandGetConfig(const cJSON*, cJSON* reply)
{
    auto config = _deviceApi->GetConfig();
    if (!config)
        return "Failed to read the configuration.";
    cJSON_AddItemToObject(reply, "data", config.release());
    return nullptr;
}

const char* DeviceApiEndpoints::CommandSaveConfig(const cJSON* data, cJSON*)
{
    char* text = cJSON_IsObject(data) ? cJSON_PrintUnformatted(data) : nullptr;
    if (text == nullptr)
        return "The configuration must be a JSON object.";
    _deviceApi->SaveConfig(text);
    cJSON_free(text);
    return nullptr;
}

const char* DeviceApiEndpoints::CommandGetTime(const cJSON*, cJSON* reply)
{
    cJSON_AddItemToObject(reply, "data", _deviceApi->GetTime());
    return nullptr;
}

const char* DeviceApiEndpoints::CommandSetTime(const cJSON* data, cJSON*)
{
    if (!cJSON_IsObject(data))
        return "The time must be a JSON object.";
    _deviceApi->SetTime(data);
    return nullptr;
}

// The command is marked restartAfterReply; the transport restarts after replying.
const char* DeviceApiEndpoints::CommandReboot(const cJSON*, cJSON*)
{
    return nullptr;
}

const char* DeviceApiEndpoints::CommandRequestVinRead(const cJSON* data, cJSON*)
{
    const cJSON* radioType = cJSON_IsObject(data) ? cJSON_GetObjectItem(data, "radioType") : nullptr;
    const double value = cJSON_IsNumber(radioType) ? cJSON_GetNumberValue(radioType) : -1;
    if (value < 0 || value > 9 || value != (int)value)
        return "radioType must be a number from 0 to 9.";
    _deviceApi->RequestVinRead((int)value);
    return nullptr;
}

const char* DeviceApiEndpoints::CommandMultimediaControl(const cJSON* data, cJSON* reply)
{
    const char* error = _deviceApi->RequestMultimediaControl(data);
    if (error == nullptr)
    {
        cJSON* result = cJSON_AddObjectToObject(reply, "data");
        cJSON_AddBoolToObject(result, "accepted", true);
    }
    return error;
}

const char* DeviceApiEndpoints::CommandGetMultimedia(const cJSON*, cJSON* reply)
{
    cJSON_AddItemToObject(reply, "data", _deviceApi->GetMultimedia());
    return nullptr;
}
