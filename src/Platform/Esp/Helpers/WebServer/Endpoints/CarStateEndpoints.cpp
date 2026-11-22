#include "CarStateEndpoints.hpp"
#include "Helpers/WebServer/CarStateJson.hpp"
#include "Platform/Esp/Helpers/WebServer/HttpUtils.hpp"
#include <cstdio>
#include "esp_timer.h"

const HttpRoute* CarStateEndpoints::GetRoutes(size_t& count) const
{
    static constexpr HttpRoute routes[] =
    {
        { "/api/setmonitor", HTTP_POST, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::PostNetworkMonitor> },
        { "/api/carstate.json", HTTP_GET, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::GetCarState> },
        { "/api/carstate", HTTP_POST, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::PostCarState> },
        { "/api/remotebutton", HTTP_POST, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::PostRemoteButton> },
        { "/api/inject", HTTP_POST, &DispatchToGroup<CarStateEndpoints, &CarStateEndpoints::PostInject> }
    };
    count = sizeof(routes) / sizeof(routes[0]);
    return routes;
}

esp_err_t CarStateEndpoints::GetCarState(httpd_req_t *req)
{
    cJSON* json = CarStateJson::Create(*_carState);
    if (json == nullptr)
    {
        return httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Out of memory");
    }

    // Polled by the car state page, so the connection is kept alive.
    HttpUtils::SendJson(req, json, false);
    cJSON_Delete(json);

    return ESP_OK;
}

esp_err_t CarStateEndpoints::PostCarState(httpd_req_t *req)
{
    printf("POST /api/carstate\n");
    printf("Content length: %d\n", req->content_len);

    cJSON* root = HttpUtils::ReceiveJsonBody(req, req->content_len);
    if (root == nullptr)
    {
        return ESP_FAIL;
    }

    CarStateJson::Apply(*_carState, root);
    cJSON_Delete(root);

    return HttpUtils::SendOkResponse(req, "CarState received");
}

// Emulated steering wheel / FMUX button press from the car state page, see CarStateJson::RequestRemoteButton.
esp_err_t CarStateEndpoints::PostRemoteButton(httpd_req_t *req)
{
    cJSON* root = HttpUtils::ReceiveJsonBody(req, HttpUtils::MAX_SMALL_JSON_BODY_LENGTH);
    if (root == nullptr)
    {
        return ESP_FAIL;
    }

    const char* error = CarStateJson::RequestRemoteButton(*_carState, root);
    cJSON_Delete(root);

    if (error != nullptr)
    {
        return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, error);
    }
    return HttpUtils::SendOkResponse(req, "Button press accepted");
}

// Replays monitor.html capture lines into the source path, see CaptureInjection.
//   {"protocol":2,"speed":1,"restart":true,"lines":"[17:19:05.353] 260 02 03 92 40 00 D0 00 10\n..."}
//   {"clear":true} stops the replay. speed 0 sends as fast as the source task takes the frames.
// The reply says how many lines were consumed; the page sends the rest again once there is room.
esp_err_t CarStateEndpoints::PostInject(httpd_req_t *req)
{
    cJSON* root = HttpUtils::ReceiveJsonBody(req, 12 * 1024);
    if (root == nullptr)
    {
        return ESP_FAIL;
    }

    CaptureInjection& injection = _carState->CaptureInjectionState;
    CaptureInjection::AddResult result{};
    const char* error = nullptr;
    if (cJSON_IsTrue(cJSON_GetObjectItemCaseSensitive(root, "clear")))
    {
        injection.Clear();
    }
    else
    {
        const cJSON* protocol = cJSON_GetObjectItemCaseSensitive(root, "protocol");
        const cJSON* speed = cJSON_GetObjectItemCaseSensitive(root, "speed");
        const char* lines = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(root, "lines"));
        if (!cJSON_IsNumber(protocol) || protocol->valueint != _carState->SOURCE_PROTOCOL)
        {
            error = "The capture protocol does not match the source protocol.";
        }
        else if (lines == nullptr)
        {
            error = "Expected capture lines.";
        }
        else
        {
            const int speedValue = cJSON_IsNumber(speed) ? speed->valueint : 1;
            const bool restart = cJSON_IsTrue(cJSON_GetObjectItemCaseSensitive(root, "restart"));
            result = injection.AddLines(lines, static_cast<uint64_t>(esp_timer_get_time() / 1000ULL),
                                        speedValue < 0 || speedValue > 64 ? 1 : static_cast<uint32_t>(speedValue), restart);
        }
    }
    cJSON_Delete(root);

    if (error != nullptr)
    {
        return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, error);
    }

    cJSON* reply = cJSON_CreateObject();
    cJSON_AddNumberToObject(reply, "consumed", result.consumed);
    cJSON_AddNumberToObject(reply, "queued", result.queued);
    cJSON_AddNumberToObject(reply, "skipped", result.skipped);
    cJSON_AddNumberToObject(reply, "pending", injection.Pending());
    cJSON_AddNumberToObject(reply, "free", injection.Free());
    // Called several times a second during a replay, so the connection is kept alive.
    const esp_err_t sent = HttpUtils::SendJson(req, reply, false);
    cJSON_Delete(reply);
    return sent;
}

esp_err_t CarStateEndpoints::PostNetworkMonitor(httpd_req_t *req)
{
    cJSON* root = HttpUtils::ReceiveJsonBody(req, HttpUtils::MAX_SMALL_JSON_BODY_LENGTH);
    if (root == nullptr)
    {
        return ESP_FAIL;
    }

    cJSON *jsonObj = cJSON_GetObjectItem(root, "network");
    double network = cJSON_GetNumberValue(jsonObj);

    jsonObj = cJSON_GetObjectItem(root, "direction");
    double direction = cJSON_GetNumberValue(jsonObj);

    printf("network: %d\n", (int)network);
    printf("direction: %d\n", (int)direction);

    cJSON_Delete(root);

    _carState->LogNetwork = (int)network;
    _carState->LogDirection = (int)direction;

    return HttpUtils::SendOkResponse(req, "Monitor set");
}

const ApiCommand* CarStateEndpoints::GetCommands(size_t& count) const
{
    static constexpr ApiCommand commands[] =
    {
        { "GET", "carstate.json", &DispatchCommandToGroup<CarStateEndpoints, &CarStateEndpoints::CommandGetCarState> }
    };
    count = sizeof(commands) / sizeof(commands[0]);
    return commands;
}

// Same JSON as GET /api/carstate.json; wide bitfields above 2^53 are strings.
const char* CarStateEndpoints::CommandGetCarState(const cJSON*, cJSON* reply)
{
    cJSON* json = CarStateJson::Create(*_carState);
    if (json == nullptr)
        return "Out of memory.";
    cJSON_AddItemToObject(reply, "data", json);
    return nullptr;
}
